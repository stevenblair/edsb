package hidinput

import (
	"errors"
	"fmt"
	"math"
	"reflect"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// ErrAccessDenied is returned (wrapped) when the OS refuses read access to a device.
var ErrAccessDenied = errors.New("access denied")

// UnsupportedNote is the status note where native capture is not implemented.
const UnsupportedNote = "Live input is available in the Windows app and in Chrome/Edge."

// rescanInterval is how often devices are re-enumerated for hot-plug.
const rescanInterval = 2 * time.Second

// Candidate is one joystick-class HID top-level collection found by enumeration.
type Candidate struct {
	Path   string
	VID    uint16
	PID    uint16
	Name   string
	Layout Layout
}

// ID is the candidate's ED device id.
func (c Candidate) ID() string { return DeviceID(c.VID, c.PID) }

// source is one collection opened for reading.
type source interface {
	reportDecoder
	// Layout is the layout Decode's field indices refer to.
	Layout() Layout
	// ReportLen is the input report size in bytes (report-id byte included).
	ReportLen() int
	// ReadReport blocks until the next input report or until Cancel is called.
	ReadReport(buf []byte) (int, error)
	// Cancel unblocks ReadReport; safe from any goroutine, any number of times.
	Cancel()
	// Close releases the handle; called once, after ReadReport has returned for good.
	Close()
}

// backend is the OS layer.
type backend interface {
	// supported reports whether native capture works here; note explains when it does not.
	supported() (bool, string)
	// enumerate returns joystick-class collections only. Implementations must not open
	// keyboards, mice or other classes for reading.
	enumerate() ([]Candidate, error)
	// open opens one collection for reading input reports (shared, read-only).
	open(c Candidate) (source, error)
}

// Options tune a Manager.
type Options struct {
	// AllJoysticks lifts the VID/PID rule (never the joystick-class rule). Diagnostics only.
	AllJoysticks bool
	// Interval is the minimum time between snapshots per device (DefaultInterval when 0).
	Interval time.Duration
	// OnReport, when set, receives a copy of every raw input report (diagnostics only).
	OnReport func(device, path string, report []byte)
}

// Manager runs capture: enumeration, hot-plug, one reader goroutine per open collection, and
// coalesced event delivery.
type Manager struct {
	be    backend
	emit  EmitFunc
	opts  Options
	epoch time.Time

	// life puts Start and Stop in one line. Stop lets go of mu while it waits for the loop to
	// end; without life, a Start in that gap would see capture still running, report so, and
	// then have it torn down under it.
	life sync.Mutex
	// stopWaiting, when set (tests), runs while Stop waits for the loop with mu released.
	stopWaiting func()

	mu         sync.Mutex
	running    bool
	filter     Filter
	wanted     []string
	devs       map[string]*device
	lastScan   []Candidate
	scanErr    error
	problems   map[string]string
	lastStatus *Status
	stopCh     chan struct{}
	poke       chan struct{}
	loopDone   chan struct{}
}

type device struct {
	id    string
	name  string
	paths []string
	m     DeviceMap

	mu      sync.Mutex // guards m, colls, last, first, gen
	colls   []*collState
	last    *Snapshot
	first   bool // the initial snapshot for this open has been sent
	gen     int
	readers []*reader
	co      *coalescer
}

type reader struct {
	src  source
	path string
	done chan struct{}
	dead atomic.Bool
	stop atomic.Bool
}

// New creates a Manager using the native backend for this OS.
func New(emit EmitFunc, opts Options) *Manager { return newManager(nativeBackend(), emit, opts) }

func newManager(be backend, emit EmitFunc, opts Options) *Manager {
	if opts.Interval <= 0 {
		opts.Interval = DefaultInterval
	}
	if emit == nil {
		emit = func(string, any) {}
	}
	return &Manager{be: be, emit: emit, opts: opts, epoch: time.Now(), devs: map[string]*device{}, problems: map[string]string{}}
}

// Enumerate lists joystick-class collections allowed by f (diagnostics).
func Enumerate(f Filter) ([]Candidate, error) {
	be := nativeBackend()
	if ok, note := be.supported(); !ok {
		return nil, errors.New(note)
	}
	all, err := be.enumerate()
	out := []Candidate{}
	for _, c := range all {
		if f.Allows(c.VID, c.PID, c.Layout.UsagePage, c.Layout.Usage) {
			out = append(out, c)
		}
	}
	sortCandidates(out)
	return out, err
}

func (m *Manager) now() float64 {
	return math.Round(float64(time.Since(m.epoch).Microseconds())) / 1000
}

// Status returns the current status. When not running it enumerates afresh.
func (m *Manager) Status() Status {
	m.mu.Lock()
	defer m.mu.Unlock()
	if ok, _ := m.be.supported(); ok && !m.running {
		m.scanLocked()
	}
	return m.statusLocked()
}

// Start captures the given ED ids (validated, upper-cased). Calling it again with another set
// reconfigures; with the same set it is a no-op apart from returning the status.
func (m *Manager) Start(ids []string) (Status, error) {
	norm, err := NormalizeIDs(ids)
	if err != nil {
		return m.Status(), err
	}
	m.life.Lock()
	defer m.life.Unlock()
	m.mu.Lock()
	defer m.mu.Unlock()
	if ok, _ := m.be.supported(); !ok {
		return m.statusLocked(), nil
	}
	m.filter = NewFilter(norm, m.opts.AllJoysticks)
	m.wanted = norm
	if !m.running {
		m.running = true
		m.stopCh = make(chan struct{})
		m.poke = make(chan struct{}, 1)
		m.loopDone = make(chan struct{})
		go m.loop(m.stopCh, m.poke, m.loopDone)
	}
	m.rescanLocked()
	m.emitStatusLocked(true)
	return m.statusLocked(), nil
}

// Stop stops capture and releases every handle. Pending final states are delivered first.
func (m *Manager) Stop() {
	m.life.Lock()
	defer m.life.Unlock()
	m.mu.Lock()
	if !m.running {
		m.mu.Unlock()
		return
	}
	close(m.stopCh)
	done := m.loopDone
	m.mu.Unlock()
	if m.stopWaiting != nil {
		m.stopWaiting()
	}
	<-done

	m.mu.Lock()
	defer m.mu.Unlock()
	for id, d := range m.devs {
		d.closeReaders()
		d.mu.Lock()
		sent := d.first
		d.gen++ // invalidates a pending initial-snapshot timer
		d.mu.Unlock()
		if sent {
			// Release everything in the UI: capture is over.
			d.co.pushNow(emptySnapshot(id, m.now()))
		}
		d.co.close()
		delete(m.devs, id)
	}
	m.running = false
	m.wanted = nil
	m.problems = map[string]string{}
	m.emitStatusLocked(true)
}

func (m *Manager) loop(stop <-chan struct{}, poke <-chan struct{}, done chan<- struct{}) {
	defer close(done)
	t := time.NewTicker(rescanInterval)
	defer t.Stop()
	for {
		select {
		case <-stop:
			return
		case <-t.C:
		case <-poke:
			// A reader failed: give PnP a moment to remove the device before re-enumerating.
			select {
			case <-stop:
				return
			case <-time.After(250 * time.Millisecond):
			}
		}
		m.mu.Lock()
		if m.running {
			m.rescanLocked()
			m.emitStatusLocked(false)
		}
		m.mu.Unlock()
	}
}

func (m *Manager) scanLocked() {
	all, err := m.be.enumerate()
	m.scanErr = err
	m.lastScan = m.lastScan[:0]
	for _, c := range all {
		// The backend promises joystick-class only; enforce it here regardless.
		if IsJoystickClass(c.Layout.UsagePage, c.Layout.Usage) {
			m.lastScan = append(m.lastScan, c)
		}
	}
	sortCandidates(m.lastScan)
}

func sortCandidates(cs []Candidate) {
	sort.SliceStable(cs, func(i, j int) bool {
		if cs[i].ID() != cs[j].ID() {
			return cs[i].ID() < cs[j].ID()
		}
		return cs[i].Path < cs[j].Path
	})
}

func groupByID(cs []Candidate) (map[string][]Candidate, []string) {
	g := map[string][]Candidate{}
	var order []string
	for _, c := range cs {
		id := c.ID()
		if _, ok := g[id]; !ok {
			order = append(order, id)
		}
		g[id] = append(g[id], c)
	}
	return g, order
}

// rescanLocked re-enumerates and opens, reopens or closes devices so that every wanted
// device that is present is being read.
func (m *Manager) rescanLocked() {
	m.scanLocked()
	allowed := []Candidate{}
	for _, c := range m.lastScan {
		if m.filter.Allows(c.VID, c.PID, c.Layout.UsagePage, c.Layout.Usage) {
			allowed = append(allowed, c)
		}
	}
	groups, order := groupByID(allowed)
	targets := map[string]bool{}
	for _, id := range m.wanted {
		targets[id] = true
	}
	if m.opts.AllJoysticks {
		for _, id := range order {
			targets[id] = true
		}
	}
	for id, d := range m.devs {
		if !targets[id] {
			d.closeReaders()
			d.co.close()
			delete(m.devs, id)
			delete(m.problems, id)
		}
	}
	ids := make([]string, 0, len(targets))
	for id := range targets {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	for _, id := range ids {
		m.syncDevice(id, groups[id])
	}
}

func (m *Manager) syncDevice(id string, cands []Candidate) {
	d := m.devs[id]
	if d == nil {
		d = &device{id: id}
		d.co = newCoalescer(m.opts.Interval, func(s Snapshot) { m.emit(EventState, s) })
		m.devs[id] = d
	}
	paths := make([]string, len(cands))
	for i, c := range cands {
		paths[i] = c.Path
	}
	if reflect.DeepEqual(paths, d.paths) && d.healthy() {
		return
	}
	wasOpen := len(d.readers) > 0
	d.closeReaders()
	d.paths = nil
	if len(cands) == 0 {
		delete(m.problems, id)
		if wasOpen {
			// Unplugged: release everything so no control stays "held" in the UI.
			d.mu.Lock()
			s := emptySnapshot(id, m.now())
			d.last = &s
			d.colls = nil
			d.gen++
			d.mu.Unlock()
			d.co.push(s)
		}
		return
	}

	layouts := make([]Layout, len(cands))
	for i, c := range cands {
		layouts[i] = c.Layout
	}
	d.name = cands[0].Name
	d.paths = paths
	colls := make([]*collState, len(cands))
	var problems []string
	type opened struct {
		r    *reader
		coll *collState
	}
	var started []opened
	for i, c := range cands {
		// Final gate before any read handle exists: class and VID/PID must both pass.
		if !m.filter.Allows(c.VID, c.PID, c.Layout.UsagePage, c.Layout.Usage) {
			continue
		}
		src, err := m.be.open(c)
		if err != nil {
			if errors.Is(err, ErrAccessDenied) {
				problems = append(problems, fmt.Sprintf("%s (%s) could not be opened for reading: access denied.", displayName(c), id))
			} else {
				problems = append(problems, fmt.Sprintf("%s (%s) could not be opened: %v", displayName(c), id, err))
			}
			continue
		}
		// Decode with the layout of the handle actually opened (same device, so normally
		// identical to the enumerated one).
		layouts[i] = src.Layout()
		cs := newCollState(layouts[i])
		colls[i] = cs
		r := &reader{src: src, path: c.Path, done: make(chan struct{})}
		started = append(started, opened{r, cs})
	}
	if len(problems) > 0 {
		m.problems[id] = strings.Join(problems, " ")
	} else {
		delete(m.problems, id)
	}
	d.mu.Lock()
	d.gen++
	gen := d.gen
	d.m = MapDevice(layouts)
	d.colls = colls
	s := buildSnapshot(id, colls, d.m, m.now())
	d.last = &s
	d.first = false
	d.mu.Unlock()
	for _, o := range started {
		d.readers = append(d.readers, o.r)
		go m.read(d, o.r, o.coll)
	}
	if len(started) == 0 {
		if wasOpen {
			d.co.push(s)
		}
		return
	}
	// The initial snapshot is the first report (devices stream reports or send one on
	// change; the real VKB and WinWing units both reject GET_REPORT, so it cannot be asked
	// for). If nothing arrives quickly, send the empty state so the UI still gets one.
	time.AfterFunc(initialWait, func() {
		d.mu.Lock()
		defer d.mu.Unlock()
		if d.gen == gen && !d.first {
			d.first = true
			d.co.pushNow(*d.last)
		}
	})
}

// initialWait is how long to wait for a device's first report before sending its initial
// snapshot anyway.
const initialWait = 150 * time.Millisecond

func displayName(c Candidate) string {
	if c.Name != "" {
		return c.Name
	}
	return "HID device"
}

func (d *device) healthy() bool {
	if len(d.readers) == 0 || len(d.readers) != len(d.paths) {
		return false
	}
	for _, r := range d.readers {
		if r.dead.Load() {
			return false
		}
	}
	return true
}

func (d *device) connected() bool {
	for _, r := range d.readers {
		if !r.dead.Load() {
			return true
		}
	}
	return false
}

func (d *device) closeReaders() {
	for _, r := range d.readers {
		r.stop.Store(true)
		r.src.Cancel()
	}
	for _, r := range d.readers {
		<-r.done
	}
	d.readers = nil
}

func (m *Manager) read(d *device, r *reader, cs *collState) {
	defer close(r.done)
	defer r.src.Close()
	n := r.src.ReportLen()
	if n < 1 {
		n = 1
	}
	buf := make([]byte, n)
	var dec decoded
	vs := newVendorState(d.id)
	for {
		k, err := r.src.ReadReport(buf)
		if r.stop.Load() {
			return
		}
		if err != nil {
			r.dead.Store(true)
			select {
			case m.poke <- struct{}{}:
			default:
			}
			return
		}
		if k <= 0 {
			continue
		}
		report := buf[:k]
		if m.opts.OnReport != nil {
			m.opts.OnReport(d.id, r.path, append([]byte(nil), report...))
		}
		d.mu.Lock()
		dec.reset(report[0])
		r.src.Decode(report, &dec)
		vs.apply(report, &dec)
		cs.apply(&dec)
		s := buildSnapshot(d.id, d.colls, d.m, m.now())
		if !d.first {
			d.first = true
			d.last = &s
			d.co.pushNow(s)
		} else if !sameState(&s, d.last) {
			d.last = &s
			d.co.push(s)
		}
		d.mu.Unlock()
	}
}

func (m *Manager) statusLocked() Status {
	ok, note := m.be.supported()
	st := Status{Kind: "desktop", Supported: ok, Running: m.running, Devices: []DeviceInfo{}, Note: ""}
	if !ok {
		st.Note = note
		return st
	}
	groups, order := groupByID(m.lastScan)
	listed := map[string]bool{}
	for _, id := range order {
		cs := groups[id]
		layouts := make([]Layout, len(cs))
		for i, c := range cs {
			layouts[i] = c.Layout
		}
		dm := MapDevice(layouts)
		connected := true
		if d := m.devs[id]; d != nil && m.running {
			connected = d.connected()
		}
		st.Devices = append(st.Devices, DeviceInfo{
			Device: id, Name: cs[0].Name, Connected: connected,
			Buttons: dm.Buttons, Axes: dm.AxisKeys(), HasPov: dm.Hat != nil,
		})
		listed[id] = true
	}
	for _, id := range m.wanted {
		if listed[id] {
			continue
		}
		info := DeviceInfo{Device: id, Name: "", Connected: false, Axes: []string{}}
		if d := m.devs[id]; d != nil {
			info.Name = d.name
			info.Buttons = d.m.Buttons
			info.Axes = d.m.AxisKeys()
			info.HasPov = d.m.Hat != nil
		}
		st.Devices = append(st.Devices, info)
	}
	sort.SliceStable(st.Devices, func(i, j int) bool { return st.Devices[i].Device < st.Devices[j].Device })

	var notes []string
	ids := make([]string, 0, len(m.problems))
	for id := range m.problems {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	for _, id := range ids {
		notes = append(notes, m.problems[id])
	}
	if m.scanErr != nil {
		notes = append(notes, "Device enumeration failed: "+m.scanErr.Error())
	}
	if m.running && len(m.wanted) > 0 && len(m.problems) == 0 {
		var missing []string
		for _, id := range m.wanted {
			if d := m.devs[id]; d == nil || !d.connected() {
				missing = append(missing, id)
			}
		}
		if len(missing) > 0 {
			notes = append(notes, "Not connected: "+strings.Join(missing, ", ")+". Plug it in and it will be picked up automatically.")
		}
	}
	st.Note = strings.Join(notes, " ")
	return st
}

func (m *Manager) emitStatusLocked(force bool) {
	st := m.statusLocked()
	if !force && m.lastStatus != nil && reflect.DeepEqual(*m.lastStatus, st) {
		return
	}
	m.lastStatus = &st
	m.emit(EventStatus, st)
}
