package hidinput

import (
	"reflect"
	"testing"
)

// throttleLike: report id 1; buttons 1..113 + 7 pad bits; 8-way hat (4 bits, null) + 4 pad;
// X u16; Y u10; Z s12; Rx s8; 2 pad; Dial u8; Slider u8; second Dial u8.
func throttleLike() *descBuilder {
	d := &descBuilder{}
	d.page(1).usage(UsageJoystick).coll(1).id(1)
	d.page(PageButton).umin(1).umax(113).lmin(0).lmax(1).size(1).count(113).input(inData)
	d.size(7).count(1).input(inConst)
	d.page(1).usage(UsageHatSwitch).lmin(0).lmax(7).size(4).count(1).input(inNull)
	d.size(4).count(1).input(inConst)
	d.usage(UsageX).lmin(0).lmax(65535).size(16).count(1).input(inData)
	d.usage(UsageY).lmin(0).lmax(1023).size(10).count(1).input(inData)
	d.usage(UsageZ).lmin(-2048).lmax(2047).size(12).count(1).input(inData)
	d.usage(UsageRx).lmin(-127).lmax(127).size(8).count(1).input(inData)
	d.size(2).count(1).input(inConst)
	d.usage(UsageDial).usage(UsageSlider).usage(UsageDial).lmin(0).lmax(255).size(8).count(3).input(inData)
	d.end()
	return d
}

const (
	offHat = 120
	offX   = 128
	offY   = 144
	offZ   = 154
	offRx  = 166
	offU   = 176
	offV   = 184
	offV2  = 192
	tlLen  = 25
)

func TestDescriptorLayout(t *testing.T) {
	c := parseOne(t, throttleLike())
	l := c.Layout
	if l.UsagePage != 1 || l.Usage != UsageJoystick || l.InputReportLen != tlLen+1 {
		t.Fatalf("collection %+v", l)
	}
	if len(l.Buttons) != 1 || l.Buttons[0].UsageMin != 1 || l.Buttons[0].UsageMax != 113 || l.Buttons[0].ReportID != 1 {
		t.Fatalf("buttons %+v", l.Buttons)
	}
	m := MapDevice([]Layout{l})
	if m.Buttons != 113 || m.Hat == nil {
		t.Fatalf("map %+v", m)
	}
	want := []string{"Joy_XAxis", "Joy_YAxis", "Joy_ZAxis", "Joy_RXAxis", "Joy_UAxis", "Joy_VAxis"}
	if got := m.AxisKeys(); !reflect.DeepEqual(got, want) {
		t.Fatalf("axes %v", got)
	}
	// Slider rule: first of Slider/Dial/Wheel in descriptor order is U (here a Dial), second V.
	if f := m.Field([]Layout{l}, "Joy_UAxis"); f.Usage != UsageDial {
		t.Fatalf("U is %x", f.Usage)
	}
	if f := m.Field([]Layout{l}, "Joy_VAxis"); f.Usage != UsageSlider {
		t.Fatalf("V is %x", f.Usage)
	}
}

func TestDecodeButtonsAbove32(t *testing.T) {
	c := parseOne(t, throttleLike())
	r := newReport(1, tlLen)
	for _, b := range []int{1, 32, 33, 64, 100, 113} {
		r.set(b-1, 1, 1)
	}
	r.set(offHat, 4, 15) // null
	s := decodeSnap(c, r.b)
	if want := []int{1, 32, 33, 64, 100, 113}; !reflect.DeepEqual(s.Buttons, want) {
		t.Fatalf("buttons %v", s.Buttons)
	}
	if len(s.Pov) != 0 {
		t.Fatalf("pov %v", s.Pov)
	}
	// Release everything.
	s = decodeSnap(c, r.b, newReport(1, tlLen).set(offHat, 4, 8).b)
	if len(s.Buttons) != 0 || s.Buttons == nil {
		t.Fatalf("release %v", s.Buttons)
	}
}

func TestDecodeHat(t *testing.T) {
	c := parseOne(t, throttleLike())
	want := [][]string{
		{"Up"}, {"Up", "Right"}, {"Right"}, {"Right", "Down"},
		{"Down"}, {"Down", "Left"}, {"Left"}, {"Up", "Left"},
	}
	for v, w := range want {
		s := decodeSnap(c, newReport(1, tlLen).set(offHat, 4, uint64(v)).b)
		if !reflect.DeepEqual(s.Pov, w) {
			t.Errorf("hat %d: %v want %v", v, s.Pov, w)
		}
	}
	for _, v := range []uint64{8, 15} {
		if s := decodeSnap(c, newReport(1, tlLen).set(offHat, 4, v).b); len(s.Pov) != 0 || s.Pov == nil {
			t.Errorf("hat %d should be centred: %v", v, s.Pov)
		}
	}
}

func TestHatDirectionsRanges(t *testing.T) {
	// Logical min 1..8 (some devices): 1 = Up, 0 = centred.
	if got := HatDirections(1, 1, 8); !reflect.DeepEqual(got, []string{"Up"}) {
		t.Fatal(got)
	}
	if got := HatDirections(0, 1, 8); len(got) != 0 {
		t.Fatal(got)
	}
	// 4-way.
	if got := HatDirections(3, 0, 3); !reflect.DeepEqual(got, []string{"Left"}) {
		t.Fatal(got)
	}
	// Angle 0..359 degrees.
	if got := HatDirections(90, 0, 359); !reflect.DeepEqual(got, []string{"Right"}) {
		t.Fatal(got)
	}
	if got := HatDirections(315, 0, 359); !reflect.DeepEqual(got, []string{"Up", "Left"}) {
		t.Fatal(got)
	}
}

func TestDecodeAxes(t *testing.T) {
	c := parseOne(t, throttleLike())
	r := newReport(1, tlLen).set(offHat, 4, 8)
	r.set(offX, 16, 65535) // max
	r.set(offY, 10, 0)     // min
	r.set(offZ, 12, 0x800) // -2048 (two's complement in 12 bits)
	r.set(offRx, 8, 0x81)  // -127
	r.set(offU, 8, 255)    // Dial max
	r.set(offV, 8, 0)      // Slider min
	r.set(offV2, 8, 128)   // ignored third slider
	s := decodeSnap(c, r.b)
	want := map[string]float64{"Joy_XAxis": 1, "Joy_YAxis": -1, "Joy_ZAxis": -1, "Joy_RXAxis": -1, "Joy_UAxis": 1, "Joy_VAxis": -1}
	if !reflect.DeepEqual(s.Axes, want) {
		t.Fatalf("axes %v", s.Axes)
	}
	r.set(offZ, 12, 0x7FF).set(offRx, 8, 0).set(offY, 10, 1023).set(offX, 16, 32768)
	s = decodeSnap(c, r.b)
	if s.Axes["Joy_ZAxis"] != 1 || s.Axes["Joy_RXAxis"] != 0 || s.Axes["Joy_YAxis"] != 1 {
		t.Fatalf("axes %v", s.Axes)
	}
	if x := s.Axes["Joy_XAxis"]; x < 0 || x > 0.0001 {
		t.Fatalf("X centre %v", x)
	}
	// Signed 12-bit: -1 is 0xFFF, just below centre.
	r.set(offZ, 12, 0xFFF)
	if z := decodeSnap(c, r.b).Axes["Joy_ZAxis"]; z >= 0 || z < -0.001 {
		t.Fatalf("Z -1 => %v", z)
	}
}

func TestSignExtendAndNormalize(t *testing.T) {
	cases := []struct {
		raw    uint32
		bits   int
		signed bool
		want   int64
	}{
		{0xFF, 8, true, -1}, {0x80, 8, true, -128}, {0x7F, 8, true, 127}, {0xFF, 8, false, 255},
		{0x3FF, 10, true, -1}, {0x200, 10, true, -512}, {0x3FF, 10, false, 1023},
		{0xFFF, 12, true, -1}, {0x800, 12, true, -2048},
		{0xFFFF, 16, true, -1}, {0x8000, 16, true, -32768}, {0xFFFF, 16, false, 65535},
		{0xFFFFFFFF, 32, true, -1}, {0xFFFFFFFF, 32, false, 4294967295},
		{0xFFFF1234, 16, false, 0x1234}, // bits above the field are ignored
	}
	for _, c := range cases {
		if got := SignExtend(c.raw, c.bits, c.signed); got != c.want {
			t.Errorf("SignExtend(%#x,%d,%v)=%d want %d", c.raw, c.bits, c.signed, got, c.want)
		}
	}
	if NormalizeAxis(-32768, -32768, 32767) != -1 || NormalizeAxis(32767, -32768, 32767) != 1 {
		t.Fatal("signed 16 bounds")
	}
	if NormalizeAxis(5000, 0, 4095) != 1 || NormalizeAxis(-5, 0, 4095) != -1 {
		t.Fatal("clamp")
	}
	if NormalizeAxis(3, 3, 3) != 0 {
		t.Fatal("degenerate range")
	}
}

func TestLogicalMaxQuirk(t *testing.T) {
	// Logical Maximum 0xFFFF written in a 2-byte (signed) item reads as -1; it must be
	// treated as 65535.
	d := &descBuilder{}
	d.page(1).usage(UsageJoystick).coll(1)
	d.usage(UsageX).lmin(0).item(1, 0x2, 0xFFFF, 2).size(16).count(1).input(inData)
	d.end()
	c := parseOne(t, d)
	if v := c.Layout.Values[0]; v.LogicalMin != 0 || v.LogicalMax != 65535 || v.Signed() {
		t.Fatalf("range %+v", v)
	}
	s := decodeSnap(c, newReport(0, 2).set(0, 16, 65535).b)
	if s.Axes["Joy_XAxis"] != 1 {
		t.Fatal(s.Axes)
	}
	if mn, mx := FixLogicalRange(0, -1, 8); mn != 0 || mx != 255 {
		t.Fatal(mn, mx)
	}
	if mn, mx := FixLogicalRange(-127, 127, 8); mn != -127 || mx != 127 {
		t.Fatal(mn, mx)
	}
}

func TestMultipleReportIDs(t *testing.T) {
	d := &descBuilder{}
	d.page(1).usage(UsageJoystick).coll(1)
	d.id(1).page(PageButton).umin(1).umax(16).lmin(0).lmax(1).size(1).count(16).input(inData)
	d.id(2).page(1).usage(UsageX).lmin(0).lmax(255).size(8).count(1).input(inData)
	d.end()
	c := parseOne(t, d)
	if c.Layout.InputReportLen != 3 {
		t.Fatalf("len %d", c.Layout.InputReportLen)
	}
	r1 := newReport(1, 2).set(4, 1, 1).b // button 5
	r2 := newReport(2, 2).set(0, 8, 255).b
	s := decodeSnap(c, r1, r2)
	if !reflect.DeepEqual(s.Buttons, []int{5}) || s.Axes["Joy_XAxis"] != 1 {
		t.Fatalf("report 2 must not clear report 1's buttons: %+v", s)
	}
	s = decodeSnap(c, r1, r2, newReport(1, 2).b)
	if len(s.Buttons) != 0 || s.Axes["Joy_XAxis"] != 1 {
		t.Fatalf("%+v", s)
	}
}

func TestButtonArray(t *testing.T) {
	d := &descBuilder{}
	d.page(1).usage(UsageGamePad).coll(1)
	d.page(PageButton).umin(1).umax(200).lmin(1).lmax(200).size(8).count(3).input(inArray)
	d.end()
	c := parseOne(t, d)
	s := decodeSnap(c, newReport(0, 3).set(0, 8, 150).set(8, 8, 0).set(16, 8, 2).b)
	if !reflect.DeepEqual(s.Buttons, []int{2, 150}) {
		t.Fatalf("%v", s.Buttons)
	}
	if m := MapDevice([]Layout{c.Layout}); m.Buttons != 200 {
		t.Fatalf("count %d", m.Buttons)
	}
}

func TestMergeCollections(t *testing.T) {
	d := &descBuilder{}
	d.page(1).usage(UsageJoystick).coll(1).id(1)
	d.page(PageButton).umin(1).umax(8).lmin(0).lmax(1).size(1).count(8).input(inData)
	d.page(1).usage(UsageX).usage(UsageSlider).lmin(0).lmax(255).size(8).count(2).input(inData)
	d.end()
	d.page(1).usage(UsageJoystick).coll(1).id(2)
	d.page(PageButton).umin(9).umax(16).lmin(0).lmax(1).size(1).count(8).input(inData)
	d.page(1).usage(UsageX).usage(UsageWheel).usage(UsageHatSwitch).lmin(0).lmax(7).size(8).count(3).input(inData)
	d.end()
	cs, err := ParseDescriptor(d.b)
	if err != nil || len(cs) != 2 {
		t.Fatal(err, len(cs))
	}
	layouts := []Layout{cs[0].Layout, cs[1].Layout}
	m := MapDevice(layouts)
	if m.Buttons != 16 || m.Hat == nil || m.Hat.coll != 1 {
		t.Fatalf("%+v", m)
	}
	if m.Axes["Joy_XAxis"].coll != 0 || m.Axes["Joy_UAxis"].coll != 0 || m.Axes["Joy_VAxis"].coll != 1 {
		t.Fatalf("%+v", m.Axes)
	}
	st := []*collState{newCollState(layouts[0]), newCollState(layouts[1])}
	var dec decoded
	for i, r := range [][]byte{newReport(1, 3).set(0, 1, 1).b, newReport(2, 4).set(7, 1, 1).set(24, 8, 2).b} {
		dec.reset(r[0])
		cs[i].Decoder.Decode(r, &dec)
		st[i].apply(&dec)
	}
	s := buildSnapshot("X", st, m, 0)
	if !reflect.DeepEqual(s.Buttons, []int{1, 16}) || !reflect.DeepEqual(s.Pov, []string{"Right"}) {
		t.Fatalf("%+v", s)
	}
}

// TestRecordedWinWingReport cross-checks the pure decoder against the HidP_* decode of a real
// report recorded from the WinWing Orion 2 (4098BD64), using a descriptor reconstructed to
// produce exactly the layout HidP_GetCaps reported for it.
func TestRecordedWinWingReport(t *testing.T) {
	d := &descBuilder{}
	d.page(1).usage(UsageJoystick).coll(1).id(1)
	d.page(PageButton).umin(1).umax(128).lmin(0).lmax(1).size(1).count(128).input(inData)
	d.page(1).usage(UsageX).usage(UsageY).usage(UsageZ).lmin(0).lmax(4095).size(16).count(3).input(inData)
	d.usage(UsageRx).usage(UsageRy).usage(UsageRz).usage(UsageSlider).usage(UsageDial).lmin(0).lmax(65535).size(16).count(5).input(inData)
	d.end()
	c := parseOne(t, d)
	if c.Layout.InputReportLen != 33 {
		t.Fatalf("len %d", c.Layout.InputReportLen)
	}
	rep := []byte{0x01, 0x08, 0x00, 0x40, 0x60, 0x00, 0x00, 0x00, 0x02, 0x45, 0x45, 0x80, 0x44, 0x00, 0x00, 0x00,
		0x00, 0x00, 0x08, 0x00, 0x08, 0x00, 0x08, 0xFF, 0xFF, 0xFF, 0xFF, 0x1B, 0xA3, 0xFF, 0xFF, 0x9F, 0x28}
	s := decodeSnap(c, rep)
	// As decoded by HidP_GetUsages / HidP_GetUsageValue on the real device.
	if want := []int{4, 23, 30, 31, 58, 65, 67, 71, 73, 75, 79, 88, 91, 95}; !reflect.DeepEqual(s.Buttons, want) {
		t.Fatalf("buttons %v", s.Buttons)
	}
	want := map[string]float64{"Joy_XAxis": 0.0002, "Joy_YAxis": 0.0002, "Joy_ZAxis": 0.0002, "Joy_RXAxis": 1, "Joy_RYAxis": 1, "Joy_RZAxis": 0.2743, "Joy_UAxis": 1, "Joy_VAxis": -0.6826}
	if !reflect.DeepEqual(s.Axes, want) {
		t.Fatalf("axes %v", s.Axes)
	}
}
