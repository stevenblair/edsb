package hidinput

import (
	"errors"
	"reflect"
	"sync"
	"testing"
	"time"
)

func TestNormalizeIDs(t *testing.T) {
	got, err := NormalizeIDs([]string{"4098bd64", "231D0200", "4098BD64"})
	if err != nil || !reflect.DeepEqual(got, []string{"231D0200", "4098BD64"}) {
		t.Fatal(got, err)
	}
	for _, bad := range []string{"", "231D020", "231D02000", "231D020G", " 231D0200", "231D0200\n", "0x231D02", "../../x"} {
		if _, err := NormalizeIDs([]string{bad}); err == nil {
			t.Errorf("%q accepted", bad)
		}
	}
	v, p, err := ParseDeviceID("4098bd64")
	if err != nil || v != 0x4098 || p != 0xBD64 || DeviceID(v, p) != "4098BD64" {
		t.Fatal(v, p, err)
	}
	if v, p, ok := idFromPath(`\\?\hid#vid_231d&pid_0200#a&16110b9a&1&0000#{4d1e55b2-f16f-11cf-88cb-001111000030}`); !ok || v != 0x231D || p != 0x0200 {
		t.Fatal(v, p, ok)
	}
	if v, p, ok := idFromPath(`\\?\hid#{00001124-0000-1000-8000-00805f9b34fb}_vid&0002045e_pid&0b13&col01#9&1`); !ok || v != 0x045E || p != 0x0B13 {
		t.Fatal(v, p, ok)
	}
}

func TestClassFilter(t *testing.T) {
	for _, u := range []uint16{UsageJoystick, UsageGamePad, UsageMultiAxis} {
		if !IsJoystickClass(PageGenericDesktop, u) {
			t.Errorf("usage %x refused", u)
		}
	}
	for _, c := range [][2]uint16{{1, UsageKeyboard}, {1, UsageKeypad}, {1, UsageMouse}, {1, UsagePointer}, {0x0C, 0x01}, {0xFF00, 0x04}, {0x0D, 0x04}, {2, 0x04}} {
		if IsJoystickClass(c[0], c[1]) {
			t.Errorf("%x:%x accepted", c[0], c[1])
		}
	}
	f := NewFilter([]string{"231D0200"}, false)
	if !f.Allows(0x231D, 0x0200, 1, UsageJoystick) || f.Allows(0x231D, 0x0201, 1, UsageJoystick) {
		t.Fatal("id rule")
	}
	if f.Allows(0x231D, 0x0200, 1, UsageKeyboard) {
		t.Fatal("keyboard with an allowed VID/PID must be refused")
	}
	pnp := []struct {
		ids  []string
		page uint16
		u    uint16
		ok   bool
	}{
		{[]string{`HID\VID_231D&PID_0200&REV_2189`, `HID\VID_231D&PID_0200`, `HID\VID_231D&UP:0001_U:0004`, "HID_DEVICE_SYSTEM_GAME"}, 1, 4, true},
		{[]string{`HID\VID_046D&PID_C52B&MI_00`, `HID\VID_046D&UP:0001_U:0006`, "HID_DEVICE_SYSTEM_KEYBOARD"}, 1, 6, true},
		{[]string{"HID_DEVICE_SYSTEM_MOUSE", "HID_DEVICE"}, 1, 2, true},
		{[]string{"HID_DEVICE_UP:FF00_U:0001", "HID_DEVICE"}, 0xFF00, 1, true},
		{[]string{"HID_DEVICE"}, 0, 0, false},
	}
	for _, c := range pnp {
		p, u, ok := classFromCompatIDs(c.ids)
		if p != c.page || u != c.u || ok != c.ok {
			t.Errorf("%v => %x:%x %v", c.ids, p, u, ok)
		}
	}
	any := NewFilter(nil, true)
	if !any.Allows(1, 2, 1, UsageGamePad) || any.Allows(1, 2, 1, UsageKeyboard) || any.Allows(1, 2, 1, UsageMouse) {
		t.Fatal("AllJoysticks must keep the class rule")
	}
}

// ---- fake backend -----------------------------------------------------------------------

type fakeSource struct {
	c      Candidate
	dec    *DescDecoder
	ch     chan []byte
	once   sync.Once
	cancel chan struct{}
	closed bool
}

func (s *fakeSource) Decode(r []byte, d *decoded) { s.dec.Decode(r, d) }
func (s *fakeSource) Layout() Layout              { return s.c.Layout }
func (s *fakeSource) ReportLen() int              { return s.c.Layout.InputReportLen }
func (s *fakeSource) ReadReport(buf []byte) (int, error) {
	select {
	case r, ok := <-s.ch:
		if !ok {
			return 0, errors.New("device gone")
		}
		return copy(buf, r), nil
	case <-s.cancel:
		return 0, errors.New("cancelled")
	}
}
func (s *fakeSource) Cancel() { s.once.Do(func() { close(s.cancel) }) }
func (s *fakeSource) Close()  { s.closed = true }

type fakeBackend struct {
	mu     sync.Mutex
	cands  []Candidate
	decs   map[string]*DescDecoder
	opened []string
	srcs   map[string]*fakeSource
}

func (b *fakeBackend) supported() (bool, string) { return true, "" }
func (b *fakeBackend) enumerate() ([]Candidate, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return append([]Candidate(nil), b.cands...), nil
}
func (b *fakeBackend) open(c Candidate) (source, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.opened = append(b.opened, c.Path)
	s := &fakeSource{c: c, dec: b.decs[c.Path], ch: make(chan []byte, 64), cancel: make(chan struct{})}
	b.srcs[c.Path] = s
	return s, nil
}
func (b *fakeBackend) send(path string, r []byte) {
	b.mu.Lock()
	s := b.srcs[path]
	b.mu.Unlock()
	s.ch <- r
}
func (b *fakeBackend) setPresent(cands ...Candidate) {
	b.mu.Lock()
	b.cands = cands
	b.mu.Unlock()
}

type recorder struct {
	mu     sync.Mutex
	states []Snapshot
	status []Status
}

func (r *recorder) emit(ev string, p any) {
	r.mu.Lock()
	defer r.mu.Unlock()
	switch ev {
	case EventState:
		r.states = append(r.states, p.(Snapshot))
	case EventStatus:
		r.status = append(r.status, p.(Status))
	}
}

func (r *recorder) lastState(dev string) (Snapshot, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i := len(r.states) - 1; i >= 0; i-- {
		if r.states[i].Device == dev {
			return r.states[i], true
		}
	}
	return Snapshot{}, false
}

func (r *recorder) count(dev string) int {
	r.mu.Lock()
	defer r.mu.Unlock()
	n := 0
	for _, s := range r.states {
		if s.Device == dev {
			n++
		}
	}
	return n
}

func waitFor(t *testing.T, what string, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for !cond() {
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for %s", what)
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func simpleStick() DescCollection {
	d := &descBuilder{}
	d.page(1).usage(UsageJoystick).coll(1)
	d.page(PageButton).umin(1).umax(16).lmin(0).lmax(1).size(1).count(16).input(inData)
	d.page(1).usage(UsageX).lmin(0).lmax(255).size(8).count(1).input(inData)
	d.end()
	cs, _ := ParseDescriptor(d.b)
	return cs[0]
}

func keyboard() DescCollection {
	d := &descBuilder{}
	d.page(1).usage(UsageKeyboard).coll(1)
	d.item(1, 0x0, 0x07, 1).umin(0xE0).umax(0xE7).lmin(0).lmax(1).size(1).count(8).input(inData)
	d.end()
	cs, _ := ParseDescriptor(d.b)
	return cs[0]
}

func newFake(colls map[string]DescCollection, cands ...Candidate) *fakeBackend {
	b := &fakeBackend{decs: map[string]*DescDecoder{}, srcs: map[string]*fakeSource{}}
	for p, c := range colls {
		b.decs[p] = c.Decoder
	}
	b.cands = cands
	return b
}

func TestManagerRefusesKeyboard(t *testing.T) {
	kb, st := keyboard(), simpleStick()
	kbCand := Candidate{Path: "kb", VID: 0x231D, PID: 0x0200, Name: "Keyboard", Layout: kb.Layout}
	stCand := Candidate{Path: "stick", VID: 0x231D, PID: 0x0200, Name: "Stick", Layout: st.Layout}
	// A misbehaving backend that returns a keyboard collection with an allowed VID/PID.
	be := newFake(map[string]DescCollection{"kb": kb, "stick": st}, kbCand, stCand)
	rec := &recorder{}
	m := newManager(be, rec.emit, Options{AllJoysticks: true})
	status, err := m.Start([]string{"231d0200"})
	if err != nil {
		t.Fatal(err)
	}
	defer m.Stop()
	be.mu.Lock()
	opened := append([]string(nil), be.opened...)
	be.mu.Unlock()
	if !reflect.DeepEqual(opened, []string{"stick"}) {
		t.Fatalf("opened %v", opened)
	}
	if len(status.Devices) != 1 || status.Devices[0].Name != "Stick" || status.Devices[0].Buttons != 16 {
		t.Fatalf("status %+v", status)
	}
}

func TestManagerLifecycle(t *testing.T) {
	st := simpleStick()
	cand := Candidate{Path: "p1", VID: 0x231D, PID: 0x0200, Name: "Stick", Layout: st.Layout}
	other := Candidate{Path: "p2", VID: 0x4098, PID: 0xBD64, Name: "Throttle", Layout: st.Layout}
	be := newFake(map[string]DescCollection{"p1": st, "p2": st}, cand, other)
	rec := &recorder{}
	m := newManager(be, rec.emit, Options{Interval: 20 * time.Millisecond})

	s0 := m.Status()
	if s0.Running || s0.Kind != "desktop" || !s0.Supported || len(s0.Devices) != 2 {
		t.Fatalf("idle status %+v", s0)
	}
	if _, err := m.Start([]string{"231D0200", "bad"}); err == nil {
		t.Fatal("invalid id accepted")
	}
	st1, err := m.Start([]string{"231D0200"})
	if err != nil || !st1.Running {
		t.Fatal(st1, err)
	}
	// Only the requested device is opened.
	if be.srcs["p2"] != nil {
		t.Fatal("unrequested device opened")
	}
	// Initial snapshot arrives even with no report.
	waitFor(t, "initial snapshot", func() bool { return rec.count("231D0200") >= 1 })

	// Press button 3 and move X; then release: the final release must arrive.
	be.send("p1", newReport(0, 3).set(2, 1, 1).set(16, 8, 255).b)
	for i := 0; i < 50; i++ { // a burst, faster than the interval
		be.send("p1", newReport(0, 3).set(2, 1, 1).set(16, 8, uint64(i)).b)
	}
	be.send("p1", newReport(0, 3).set(16, 8, 0).b)
	waitFor(t, "final release", func() bool {
		s, ok := rec.lastState("231D0200")
		return ok && len(s.Buttons) == 0 && s.Axes["Joy_XAxis"] == -1
	})
	if n := rec.count("231D0200"); n > 10 {
		t.Fatalf("not coalesced: %d snapshots", n)
	}

	// Idempotent start, then reconfigure to both devices.
	if _, err := m.Start([]string{"231D0200"}); err != nil {
		t.Fatal(err)
	}
	if _, err := m.Start([]string{"231D0200", "4098BD64"}); err != nil {
		t.Fatal(err)
	}
	if be.srcs["p2"] == nil {
		t.Fatal("reconfigure did not open the throttle")
	}
	be.mu.Lock()
	reopened := len(be.opened)
	be.mu.Unlock()
	if reopened != 2 {
		t.Fatalf("stick was reopened needlessly: %v", be.opened)
	}

	// Unplug the stick while button 1 is held: a release snapshot and a disconnected status.
	be.send("p1", newReport(0, 3).set(0, 1, 1).b)
	waitFor(t, "press", func() bool { s, _ := rec.lastState("231D0200"); return reflect.DeepEqual(s.Buttons, []int{1}) })
	be.setPresent(other)
	close(be.srcs["p1"].ch)
	waitFor(t, "disconnect", func() bool {
		st := m.Status()
		for _, d := range st.Devices {
			if d.Device == "231D0200" {
				return !d.Connected
			}
		}
		return false
	})
	waitFor(t, "release on unplug", func() bool { s, _ := rec.lastState("231D0200"); return len(s.Buttons) == 0 })

	// Plug it back in: reopened automatically.
	be.mu.Lock()
	delete(be.srcs, "p1")
	be.mu.Unlock()
	be.setPresent(cand, other)
	waitFor(t, "reopen", func() bool {
		be.mu.Lock()
		defer be.mu.Unlock()
		return be.srcs["p1"] != nil
	})
	be.send("p1", newReport(0, 3).set(1, 1, 1).b)
	waitFor(t, "input after replug", func() bool { s, _ := rec.lastState("231D0200"); return reflect.DeepEqual(s.Buttons, []int{2}) })

	m.Stop()
	if s := m.Status(); s.Running {
		t.Fatal("still running")
	}
	if s, _ := rec.lastState("231D0200"); len(s.Buttons) != 0 {
		t.Fatal("stop must release held buttons")
	}
	be.mu.Lock()
	for p, s := range be.srcs {
		if !s.closed {
			t.Errorf("%s not closed", p)
		}
	}
	be.mu.Unlock()
	rec.mu.Lock()
	last := rec.status[len(rec.status)-1]
	rec.mu.Unlock()
	if last.Running {
		t.Fatal("no stopped status event")
	}
	m.Stop() // idempotent
}

func TestCoalescer(t *testing.T) {
	var mu sync.Mutex
	var got []Snapshot
	c := newCoalescer(30*time.Millisecond, func(s Snapshot) {
		mu.Lock()
		got = append(got, s)
		mu.Unlock()
	})
	for i := 0; i < 1000; i++ {
		s := emptySnapshot("A", float64(i))
		s.Buttons = []int{i}
		c.push(s)
	}
	time.Sleep(80 * time.Millisecond)
	mu.Lock()
	n := len(got)
	last := got[n-1]
	mu.Unlock()
	if n < 2 || n > 4 {
		t.Fatalf("%d emits", n)
	}
	if last.Buttons[0] != 999 {
		t.Fatalf("latest state lost: %v", last.Buttons)
	}
	// Pending state is delivered on close.
	s := emptySnapshot("A", 0)
	c.push(s)
	c.push(emptySnapshot("A", 1))
	c.close()
	mu.Lock()
	if got[len(got)-1].T != 1 {
		t.Fatal("close dropped the pending state")
	}
	before := len(got)
	mu.Unlock()
	c.push(s)
	time.Sleep(40 * time.Millisecond)
	mu.Lock()
	defer mu.Unlock()
	if len(got) != before {
		t.Fatal("emitted after close")
	}
}

// A Start that arrives while a Stop is under way waits for it, then starts afresh: it must not
// report "running" for a capture that the Stop then tears down.
func TestManagerStartDuringStop(t *testing.T) {
	st := simpleStick()
	cand := Candidate{Path: "stick", VID: 0x231D, PID: 0x0200, Name: "Stick", Layout: st.Layout}
	be := newFake(map[string]DescCollection{"stick": st}, cand)
	m := newManager(be, (&recorder{}).emit, Options{})
	if _, err := m.Start([]string{"231D0200"}); err != nil {
		t.Fatal(err)
	}
	type result struct {
		st  Status
		err error
	}
	started := make(chan result, 1)
	m.stopWaiting = func() {
		go func() {
			s, err := m.Start([]string{"231D0200"})
			started <- result{s, err}
		}()
		// Give that Start every chance to run inside the Stop.
		select {
		case r := <-started:
			t.Error("Start returned while Stop was still tearing down")
			started <- r
		case <-time.After(50 * time.Millisecond):
		}
	}
	m.Stop()
	m.stopWaiting = nil
	defer m.Stop()
	r := <-started
	if r.err != nil || !r.st.Running {
		t.Fatalf("Start after Stop: running=%v err=%v", r.st.Running, r.err)
	}
	if !m.Status().Running {
		t.Fatal("Start reported running, but capture is off")
	}
}
