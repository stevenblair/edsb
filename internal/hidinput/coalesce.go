package hidinput

import (
	"sync"
	"time"
)

// DefaultInterval limits snapshot events to about 60 per second per device.
const DefaultInterval = time.Second / 60

// coalescer rate-limits one device's snapshots. The first change after a quiet period is
// delivered at once; changes inside the interval are held and the latest one is delivered when
// the interval ends, so the final state (e.g. a button release) is never lost.
type coalescer struct {
	mu       sync.Mutex
	interval time.Duration
	emit     func(Snapshot)
	last     time.Time
	pending  *Snapshot
	timer    *time.Timer
	closed   bool
}

func newCoalescer(interval time.Duration, emit func(Snapshot)) *coalescer {
	return &coalescer{interval: interval, emit: emit}
}

// push offers a new state.
func (c *coalescer) push(s Snapshot) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return
	}
	now := time.Now()
	if c.timer == nil && now.Sub(c.last) >= c.interval {
		c.last = now
		c.emit(s)
		return
	}
	c.pending = &s
	if c.timer == nil {
		wait := c.interval - now.Sub(c.last)
		if wait < 0 {
			wait = 0
		}
		c.timer = time.AfterFunc(wait, c.fire)
	}
}

// pushNow delivers s immediately, replacing anything pending.
func (c *coalescer) pushNow(s Snapshot) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return
	}
	c.pending = nil
	c.last = time.Now()
	c.emit(s)
}

func (c *coalescer) fire() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.timer = nil
	if c.closed || c.pending == nil {
		return
	}
	s := *c.pending
	c.pending = nil
	c.last = time.Now()
	c.emit(s)
}

// close delivers anything pending and stops further delivery.
func (c *coalescer) close() {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return
	}
	if c.timer != nil {
		c.timer.Stop()
		c.timer = nil
	}
	if c.pending != nil {
		c.emit(*c.pending)
		c.pending = nil
	}
	c.closed = true
}
