package hidinput

import (
	"bufio"
	"encoding/hex"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

func has(d *decoded, b uint16) bool {
	for _, x := range d.Buttons {
		if x == b {
			return true
		}
	}
	return false
}

func TestVendorToggleLatchesStickA1Click(t *testing.T) {
	v := newVendorState("231D0200")
	report := make([]byte, 64)
	report[0] = 1
	var d decoded

	step := func(bit bool) bool {
		report[49] = 0
		if bit {
			report[49] = 0x10
		}
		d.reset(1)
		v.apply(report, &d)
		if !d.HasButtons {
			t.Fatalf("report with the bit's id must mark buttons present")
		}
		return has(&d, 261)
	}

	if step(false) {
		t.Fatal("starts off")
	}
	// one click = a pulse lasting a few reports: latched on from the first, stays on after
	for i, bit := range []bool{true, true, true, false, false} {
		if !step(bit) {
			t.Fatalf("after first click, report %d: want held", i)
		}
	}
	// second click latches off
	for i, bit := range []bool{true, true, false, false} {
		if step(bit) {
			t.Fatalf("after second click, report %d: want released", i)
		}
	}
}

func TestVendorBitsIgnoreOtherDevicesAndReports(t *testing.T) {
	report := make([]byte, 64)
	report[0] = 1
	report[49] = 0x10

	var d decoded
	d.reset(1)
	newVendorState("4098BD64").apply(report, &d)
	if d.HasButtons || len(d.Buttons) != 0 {
		t.Fatalf("other device: got HasButtons=%v buttons=%v", d.HasButtons, d.Buttons)
	}

	v := newVendorState("231D0200")
	report[0] = 12 // a different report id carries other data at that offset
	d.reset(12)
	v.apply(report, &d)
	if d.HasButtons || len(d.Buttons) != 0 {
		t.Fatalf("other report id: got HasButtons=%v buttons=%v", d.HasButtons, d.Buttons)
	}

	d.reset(1)
	v.apply([]byte{1, 0, 0}, &d) // short report
	if len(d.Buttons) != 0 {
		t.Fatalf("short report: buttons=%v", d.Buttons)
	}
}

// Replays a raw recording of a real stick while A1 was clicked four times
// (testdata/hid/a1-modes.log, the raw reports only).
func TestVendorToggleAgainstRealRecording(t *testing.T) {
	path := filepath.Join("..", "..", "testdata", "hid", "a1-modes.log")
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()

	line := regexp.MustCompile(`^\s*raw\s+231D0200\s+((?:[0-9A-Fa-f]{2} ?)+)`)
	v := newVendorState("231D0200")
	var d decoded
	changes, reports := 0, 0
	last := false
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 1<<20), 1<<20)
	for sc.Scan() {
		m := line.FindStringSubmatch(sc.Text())
		if m == nil {
			continue
		}
		raw, err := hex.DecodeString(strings.ReplaceAll(strings.TrimSpace(m[1]), " ", ""))
		if err != nil || len(raw) == 0 {
			continue
		}
		reports++
		d.reset(raw[0])
		v.apply(raw, &d)
		if now := has(&d, 261); now != last {
			changes++
			last = now
		}
	}
	if reports == 0 {
		t.Fatal("recording has no raw reports")
	}
	if changes != 4 {
		t.Fatalf("recording of four A1 clicks produced %d mode changes over %d reports, want 4", changes, reports)
	}
	if last {
		t.Fatalf("four clicks must end where they started (off)")
	}
}
