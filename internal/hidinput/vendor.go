package hidinput

// Vendor bits: some devices report state in parts of the input report that their HID descriptor
// does not declare, so the HID parser never sees it. A table entry names one such bit and the
// button number it is surfaced as in snapshots. These numbers sit above 128 on purpose: games
// (DirectInput) cannot see or bind them; the app uses them only to draw the device correctly.
//
// The number follows the bit's position as if the button bitmap continued:
// (byte offset - first button byte) * 8 + bit + 1.
type vendorBit struct {
	ReportID byte
	Offset   int // byte offset in the raw report, report-id byte included
	Mask     byte
	Button   uint16
	// Toggle: the bit is a short pulse (a click). Instead of passing the pulse on, where a
	// press and release inside one coalescing window would vanish, each rising edge flips a
	// latched state, and the button is reported as held while that state is on. The consumer
	// treats every change of the button as one click.
	Toggle bool
}

var vendorBits = map[string][]vendorBit{
	// VKB Gladiator EVO (right): pressing the A1 ministick toggles it between 8-way hat and
	// analogue mode. The press is not a declared button; it pulses bit 4 of byte 49 for two
	// to four reports.
	"231D0200": {{ReportID: 1, Offset: 49, Mask: 0x10, Button: 261, Toggle: true}},
}

// vendorState tracks the vendor bits of one device across reports.
type vendorState struct {
	bits []vendorBit
	prev []bool // raw bit in the previous report that carried it
	on   []bool // latched state of Toggle bits
}

func newVendorState(device string) *vendorState {
	bits := vendorBits[device]
	return &vendorState{bits: bits, prev: make([]bool, len(bits)), on: make([]bool, len(bits))}
}

// apply adds the device's vendor bits found in the raw report to the decoded buttons.
func (v *vendorState) apply(report []byte, d *decoded) {
	if v == nil || len(report) == 0 {
		return
	}
	for i, b := range v.bits {
		if b.ReportID != report[0] || b.Offset >= len(report) {
			continue
		}
		// This report carries the bit, so it defines its state even when no declared button
		// is down: mark the button list as present so a release is seen too.
		d.HasButtons = true
		raw := report[b.Offset]&b.Mask != 0
		held := raw
		if b.Toggle {
			if raw && !v.prev[i] {
				v.on[i] = !v.on[i]
			}
			held = v.on[i]
		}
		v.prev[i] = raw
		if held {
			d.Buttons = append(d.Buttons, b.Button)
		}
	}
}
