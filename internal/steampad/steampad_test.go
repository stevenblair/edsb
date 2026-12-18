package steampad

import (
	"encoding/binary"
	"errors"
	"sync"
	"testing"
	"time"
)

// report builds a state report as the controller sends it (id, seq, buttons, triggers, sticks, then padding).
func report(id byte, buttons uint32, lt, rt, lx, ly, rx, ry int16) []byte {
	r := make([]byte, 54)
	r[0] = id
	r[1] = 7
	binary.LittleEndian.PutUint32(r[2:], buttons)
	for i, v := range []int16{lt, rt, lx, ly, rx, ry} {
		binary.LittleEndian.PutUint16(r[6+2*i:], uint16(v))
	}
	return r
}

func TestDecodeState(t *testing.T) {
	for _, id := range []byte{idState, idStateBLE, idStateTimestamp} {
		d := Decode(report(id, btnA|btnL, 32767, 0, -32768, 32767, 100, -200))
		if !d.HasState {
			t.Fatalf("report %#x: no state", id)
		}
		want := State{Buttons: btnA | btnL, LTrigger: 32767, LX: -32768, LY: 32767, RX: 100, RY: -200}
		if d.State != want {
			t.Fatalf("report %#x: got %+v, want %+v", id, d.State, want)
		}
	}
	if d := Decode(report(0x43, 0, 0, 0, 0, 0, 0, 0)); d.HasState || d.Wireless != nil {
		t.Fatal("a battery report is not a state")
	}
	if d := Decode([]byte{idState, 1, 2}); d.HasState {
		t.Fatal("a short report decodes to nothing")
	}
}

// A report captured from a cabled controller lying still on a desk, face up.
var lyingStill = []byte{
	0x42, 0x9C, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xF3, 0x00, 0xB5, 0x00, 0x9A, 0xFE,
	0x0B, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xAD, 0x60,
	0x39, 0xBF, 0xB3, 0x00, 0x78, 0xF4, 0xAA, 0x3F, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0xFF, 0x7F,
	0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
}

func TestDecodeMotion(t *testing.T) {
	d := Decode(lyingStill)
	if !d.HasState || !d.State.HasIMU {
		t.Fatalf("no motion in %+v", d)
	}
	m := ToPad(d.State, "x").Motion
	if m == nil {
		t.Fatal("pad has no motion")
	}
	// Gravity straight through the face (+z), a little along y; not turning.
	if m.Accel != [3]float64{0.01, -0.18, 0.99} || m.Gyro != [3]float64{0, 0, 0} {
		t.Fatalf("motion %+v", *m)
	}
	// A sensor that is off sends zeros: no motion at all.
	if p := ToPad(Decode(report(idState, 0, 0, 0, 0, 0, 0, 0)).State, "x"); p.Motion != nil {
		t.Fatalf("motion from zeros: %+v", *p.Motion)
	}
	// Turning fast: 16384 is 1000 degrees a second.
	r := report(idState, 0, 0, 0, 0, 0, 0, 0)
	binary.LittleEndian.PutUint16(r[38:], 16384)
	binary.LittleEndian.PutUint16(r[44:], uint16(0x10000-16384))
	if m := ToPad(Decode(r).State, "x").Motion; m == nil || m.Gyro[2] != -1000 || m.Accel[2] != 1 {
		t.Fatalf("turning: %+v", m)
	}
}

func TestDecodeWireless(t *testing.T) {
	for _, id := range []byte{idWireless, idWirelessX} {
		if d := Decode([]byte{id, wirelessConnect}); d.Wireless == nil || !*d.Wireless {
			t.Fatalf("%#x connect", id)
		}
		if d := Decode([]byte{id, wirelessDisconnect}); d.Wireless == nil || *d.Wireless {
			t.Fatalf("%#x disconnect", id)
		}
	}
}

func TestToPadStandardLayout(t *testing.T) {
	// A, the left bumper, View (SDL's "menu" bit, sent as Back), the Steam button, D-pad up; left
	// trigger fully pulled; left stick pushed up and left, right stick down a little.
	s := State{Buttons: btnA | btnL | btnMenu | btnSteam | btnDPadUp, LTrigger: 32767, LX: -32767, LY: 32767, RY: -16384}
	p := ToPad(s, "x")
	pressed := map[int]bool{}
	for i, b := range p.Buttons {
		if b.Pressed {
			pressed[i] = true
		}
	}
	for _, i := range []int{0, 4, 6, 8, 12, 16} {
		if !pressed[i] {
			t.Errorf("button %d not pressed", i)
		}
	}
	if len(pressed) != 6 {
		t.Errorf("pressed %v", pressed)
	}
	if p.Buttons[6].Value != 1 || p.Buttons[7].Value != 0 {
		t.Errorf("triggers %v %v", p.Buttons[6], p.Buttons[7])
	}
	// The Gamepad API has down as +1 on the Y axes: up on the stick reads -1.
	if p.Axes[0] != -1 || p.Axes[1] != -1 || p.Axes[2] != 0 || p.Axes[3] != 0.5 {
		t.Errorf("axes %v", p.Axes)
	}
	if p.Mapping != "standard" || !p.Connected {
		t.Errorf("pad %+v", p)
	}
}

func TestToPadGripsAfterTheStandardButtons(t *testing.T) {
	p := ToPad(State{Buttons: btnL4 | btnR5}, "x")
	if len(p.Buttons) != 22 {
		t.Fatalf("%d buttons", len(p.Buttons))
	}
	var pressed []int
	for i, b := range p.Buttons {
		if b.Pressed {
			pressed = append(pressed, i)
		}
	}
	if len(pressed) != 2 || pressed[0] != 17 || pressed[1] != 20 {
		t.Errorf("pressed %v, want L4 at 17 and R5 at 20", pressed)
	}
}

// fakeSource plays reports from a channel.
type fakeSource struct {
	ch         chan []byte
	once       sync.Once
	cancelOnce sync.Once
	closed     chan struct{}
	cancelled  chan struct{}
	fail       error

	mu                 sync.Mutex
	reading            int  // reads in progress
	closedWhileReading bool // close ran while a read was still pending
}

func newFake() *fakeSource {
	return &fakeSource{ch: make(chan []byte, 16), closed: make(chan struct{}), cancelled: make(chan struct{})}
}

func (f *fakeSource) read(buf []byte, timeout time.Duration) (int, error) {
	if f.fail != nil {
		return 0, f.fail
	}
	f.mu.Lock()
	f.reading++
	f.mu.Unlock()
	defer func() {
		f.mu.Lock()
		f.reading--
		f.mu.Unlock()
	}()
	select {
	case r := <-f.ch:
		return copy(buf, r), nil
	case <-f.cancelled:
		// Like the real reader: a cancelled read returns, but only after a moment.
		time.Sleep(20 * time.Millisecond)
		return 0, errors.New("cancelled")
	case <-f.closed:
		return 0, errors.New("closed")
	case <-time.After(timeout):
		return 0, nil
	}
}

func (f *fakeSource) cancel() { f.cancelOnce.Do(func() { close(f.cancelled) }) }

func (f *fakeSource) close() {
	f.mu.Lock()
	if f.reading > 0 {
		f.closedWhileReading = true
	}
	f.mu.Unlock()
	f.once.Do(func() { close(f.closed) })
}

type events struct {
	mu   sync.Mutex
	pads []Pad
}

func (e *events) add(name string, p any) {
	if name != Event {
		return
	}
	e.mu.Lock()
	e.pads = append(e.pads, p.(Pad))
	e.mu.Unlock()
}

func (e *events) wait(t *testing.T, ok func(Pad) bool) Pad {
	t.Helper()
	end := time.Now().Add(2 * time.Second)
	for time.Now().Before(end) {
		e.mu.Lock()
		for _, p := range e.pads {
			if ok(p) {
				e.mu.Unlock()
				return p
			}
		}
		e.mu.Unlock()
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("no such event")
	return Pad{}
}

func TestReaderSendsTheSlotInUseAndItsGoing(t *testing.T) {
	quiet, used := newFake(), newFake()
	be := backend{
		list: func() ([]Interface, error) {
			return []Interface{{Path: "slot2", PID: PIDProteus}, {Path: "slot3", PID: PIDProteus}}, nil
		},
		open: func(p string) (rawSource, error) {
			if p == "slot2" {
				return quiet, nil
			}
			return used, nil
		},
	}
	var ev events
	r := newReader(be, ev.add)
	r.Start()
	defer r.Stop()
	used.ch <- report(idState, btnB, 0, 0, 0, 0, 0, 0)
	p := ev.wait(t, func(p Pad) bool { return p.Connected && p.Buttons[1].Pressed })
	if p.ID != Name(PIDProteus) {
		t.Errorf("id %q", p.ID)
	}
	// The receiver says the controller went away: the frontend is told.
	used.ch <- []byte{idWireless, wirelessDisconnect}
	ev.wait(t, func(p Pad) bool { return !p.Connected })
}

func TestReaderStopTellsTheFrontendAndClosesEverything(t *testing.T) {
	src := newFake()
	be := backend{
		list: func() ([]Interface, error) { return []Interface{{Path: "cable", PID: PIDWired}}, nil },
		open: func(string) (rawSource, error) { return src, nil },
	}
	var ev events
	r := newReader(be, ev.add)
	r.Start()
	src.ch <- report(idState, 0, 0, 0, 20000, 0, 0, 0)
	ev.wait(t, func(p Pad) bool { return p.Connected && p.Axes[0] > 0.5 })
	r.Stop()
	ev.wait(t, func(p Pad) bool { return !p.Connected })
	select {
	case <-src.closed:
	default:
		t.Fatal("the collection was not closed")
	}
	src.mu.Lock()
	early := src.closedWhileReading
	src.mu.Unlock()
	if early {
		t.Fatal("the collection was closed while a read on it was still pending")
	}
	if r.Running() {
		t.Fatal("still running")
	}
}
