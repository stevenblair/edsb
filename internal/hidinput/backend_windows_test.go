//go:build windows

package hidinput

import (
	"testing"
	"time"
)

// TestWindowsLive exercises enumeration, layout parsing and report reading against whatever
// joystick-class devices are attached (read-only). It skips when none is present.
func TestWindowsLive(t *testing.T) {
	ifs, err := listInterfaces()
	if err != nil {
		t.Fatalf("listInterfaces: %v", err)
	}
	unknown, joy := 0, 0
	for _, it := range ifs {
		if !it.ClassKnown {
			unknown++
			t.Logf("class unknown from PnP (would be checked with a zero-access handle): %s", it.Path)
		} else if IsJoystickClass(it.UsagePage, it.Usage) {
			joy++
		}
	}
	t.Logf("%d HID collections: %d joystick-class, %d class unknown", len(ifs), joy, unknown)
	be := winBackend{}
	cands, err := be.enumerate()
	if err != nil {
		t.Fatalf("enumerate: %v", err)
	}
	if len(cands) == 0 {
		t.Skip("no joystick-class HID device attached")
	}
	for _, c := range cands {
		if !IsJoystickClass(c.Layout.UsagePage, c.Layout.Usage) {
			t.Fatalf("enumerate returned a non-joystick collection: %+v", c)
		}
		src, err := be.open(c)
		if err != nil {
			t.Logf("%s %q: open: %v", c.ID(), c.Name, err)
			continue
		}
		got := make(chan error, 8)
		go func() {
			buf := make([]byte, src.ReportLen())
			for {
				n, err := src.ReadReport(buf)
				if err != nil {
					got <- err
					return
				}
				if n != src.ReportLen() {
					t.Errorf("%s: short report %d", c.ID(), n)
				}
			}
		}()
		time.Sleep(300 * time.Millisecond)
		src.Cancel()
		select {
		case err := <-got:
			t.Logf("%s: reader stopped: %v", c.ID(), err)
		case <-time.After(2 * time.Second):
			t.Fatalf("%s: Cancel did not unblock ReadReport", c.ID())
		}
		src.Close()
	}
}
