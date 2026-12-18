package steampad

import (
	"reflect"
	"sync"
	"time"
)

// Event is the Wails event the controller's state is sent as (frontend/src/lib/input/steampad.ts).
const Event = "steampad:state"

// How often connected collections are looked for, how often the state is sent at most, and how
// long a slot may stay silent before its controller counts as gone.
const (
	scanEvery = 2 * time.Second
	sendEvery = 16 * time.Millisecond
	silentFor = time.Second
)

// rawSource is one open collection.
type rawSource interface {
	read(buf []byte, timeout time.Duration) (int, error)
	// cancel makes a pending read return at once, and later reads fail; safe from any
	// goroutine.
	cancel()
	// close releases the collection; called once no read is pending any more.
	close()
}

// backend finds and opens collections (the real one in reader_windows.go; tests use their own).
type backend struct {
	list func() ([]Interface, error)
	open func(path string) (rawSource, error)
}

// slot is one collection being read: a cabled controller, or one of a receiver's controller slots.
type slot struct {
	pid  uint16
	src  rawSource
	mu   sync.Mutex
	st   State
	at   time.Time // last state report
	gone bool      // the receiver said its controller disconnected, or reading failed
	dead bool      // reading stopped for good
}

// Reader reads every Steam Controller (2026) connected while it runs, and sends the state of the
// one in use as Event, whenever it changes.
type Reader struct {
	be   backend
	emit func(event string, payload any)
	now  func() time.Time

	mu   sync.Mutex
	stop chan struct{}
	done chan struct{}
}

// New makes a Reader that sends through emit.
func New(emit func(event string, payload any)) *Reader {
	return newReader(nativeBackend(), emit)
}

func newReader(be backend, emit func(string, any)) *Reader {
	if emit == nil {
		emit = func(string, any) {}
	}
	return &Reader{be: be, emit: emit, now: time.Now}
}

// Start begins reading (it does nothing if already running).
func (r *Reader) Start() {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.stop != nil {
		return
	}
	r.stop = make(chan struct{})
	r.done = make(chan struct{})
	go r.loop(r.stop, r.done)
}

// Stop ends reading and closes every collection. The frontend is told the controller is gone.
func (r *Reader) Stop() {
	r.mu.Lock()
	stop, done := r.stop, r.done
	r.stop, r.done = nil, nil
	r.mu.Unlock()
	if stop == nil {
		return
	}
	close(stop)
	<-done
}

// Running says whether the reader is on.
func (r *Reader) Running() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.stop != nil
}

func (r *Reader) loop(stop <-chan struct{}, done chan<- struct{}) {
	slots := map[string]*slot{}
	var wg sync.WaitGroup
	var last *Pad
	defer func() {
		// Stop the reads first and wait for every reader to return: closing a handle while a
		// read on it is still pending would pull it out from under the kernel's request.
		for _, s := range slots {
			s.src.cancel()
		}
		wg.Wait()
		for _, s := range slots {
			s.src.close()
		}
		if last != nil && last.Connected {
			r.emit(Event, gonePad(last.ID))
		}
		close(done)
	}()

	scan := func() {
		ifs, _ := r.be.list()
		for _, it := range ifs {
			if s, ok := slots[it.Path]; ok && !s.isDead() {
				continue
			}
			src, err := r.be.open(it.Path)
			if err != nil {
				continue
			}
			s := &slot{pid: it.PID, src: src}
			slots[it.Path] = s
			wg.Add(1)
			go func() {
				defer wg.Done()
				r.readSlot(s, stop)
			}()
		}
	}
	scan()
	scanT := time.NewTicker(scanEvery)
	sendT := time.NewTicker(sendEvery)
	defer scanT.Stop()
	defer sendT.Stop()
	for {
		select {
		case <-stop:
			return
		case <-scanT.C:
			for p, s := range slots {
				if s.isDead() {
					s.src.close()
					delete(slots, p)
				}
			}
			scan()
		case <-sendT.C:
			pad := r.current(slots)
			switch {
			case pad != nil && (last == nil || !reflect.DeepEqual(*pad, *last)):
				r.emit(Event, *pad)
				last = pad
			case pad == nil && last != nil && last.Connected:
				g := gonePad(last.ID)
				r.emit(Event, g)
				last = &g
			}
		}
	}
}

// readSlot reads one collection until stopped or it fails.
func (r *Reader) readSlot(s *slot, stop <-chan struct{}) {
	buf := make([]byte, 128)
	for {
		select {
		case <-stop:
			return
		default:
		}
		n, err := s.src.read(buf, 200*time.Millisecond)
		if err != nil {
			s.mu.Lock()
			s.dead, s.gone = true, true
			s.mu.Unlock()
			return
		}
		if n == 0 {
			continue
		}
		d := Decode(buf[:n])
		s.mu.Lock()
		if d.HasState {
			s.st, s.at, s.gone = d.State, r.now(), false
		}
		if d.Wireless != nil {
			s.gone = !*d.Wireless
		}
		s.mu.Unlock()
	}
}

func (s *slot) isDead() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.dead
}

// current is the pad in use: the slot that reported most recently, if any did lately.
func (r *Reader) current(slots map[string]*slot) *Pad {
	var best *slot
	var bestAt time.Time
	var st State
	now := r.now()
	for _, s := range slots {
		s.mu.Lock()
		ok := !s.gone && !s.at.IsZero() && now.Sub(s.at) < silentFor && s.at.After(bestAt)
		if ok {
			best, bestAt, st = s, s.at, s.st
		}
		s.mu.Unlock()
	}
	if best == nil {
		return nil
	}
	p := ToPad(st, Name(best.pid))
	return &p
}

func gonePad(id string) Pad {
	return Pad{ID: id, Mapping: "standard", Connected: false, Buttons: []Button{}, Axes: []float64{}}
}
