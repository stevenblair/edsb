package hidinput

import (
	"math"
	"sort"
)

// Layout is the input side of one HID top-level collection, independent of how it was
// obtained (Windows HidP caps or a parsed report descriptor).
type Layout struct {
	UsagePage      uint16
	Usage          uint16
	InputReportLen int // bytes including the leading report-id byte (0 when ids are unused)
	Buttons        []ButtonCap
	Values         []ValueCap // in report-descriptor order
}

// ButtonCap is a run of buttons (Button page only).
type ButtonCap struct {
	ReportID       byte
	UsageMin       uint16
	UsageMax       uint16
	LinkCollection uint16
}

// ValueCap is one value field (one usage).
type ValueCap struct {
	ReportID       byte
	UsagePage      uint16
	Usage          uint16
	LinkCollection uint16
	BitSize        int
	LogicalMin     int64
	LogicalMax     int64
	HasNull        bool
}

// Signed reports whether raw values must be sign-extended.
func (v ValueCap) Signed() bool { return v.LogicalMin < 0 }

// FixLogicalRange repairs a Logical Maximum below the Logical Minimum, the common descriptor
// bug where an unsigned maximum (e.g. 0xFFFF in a 2-byte item) reads back as negative: the
// maximum is reinterpreted as unsigned within bitSize bits, as Windows' HID parser does.
func FixLogicalRange(min, max int64, bitSize int) (int64, int64) {
	if max >= min || bitSize <= 0 || bitSize > 32 {
		return min, max
	}
	mask := int64(1)<<uint(bitSize) - 1
	if um := max & mask; um >= min {
		return min, um
	}
	return min, max
}

// SignExtend converts a raw unsigned field of bitSize bits to its value: sign-extended when
// signed is true, zero-extended otherwise.
func SignExtend(raw uint32, bitSize int, signed bool) int64 {
	if bitSize <= 0 || bitSize > 32 {
		bitSize = 32
	}
	if bitSize < 32 {
		raw &= uint32(1)<<uint(bitSize) - 1
	}
	if !signed {
		return int64(raw)
	}
	shift := uint(64 - bitSize)
	return int64(uint64(raw)<<shift) >> shift
}

// NormalizeAxis maps v from [min,max] to -1..1, clamped.
func NormalizeAxis(v, min, max int64) float64 {
	if max <= min {
		return 0
	}
	f := -1 + 2*float64(v-min)/float64(max-min)
	if f < -1 {
		f = -1
	} else if f > 1 {
		f = 1
	}
	return math.Round(f*10000) / 10000
}

var hat8 = [8][]string{
	{PovUp}, {PovUp, PovRight}, {PovRight}, {PovRight, PovDown},
	{PovDown}, {PovDown, PovLeft}, {PovLeft}, {PovUp, PovLeft},
}

// HatDirections decodes a hat value. Positions are counted from Logical Minimum: an 8-position
// hat is 0=Up, 1=Up+Right, 2=Right, ... 7=Left+Up; a 4-position hat 0=Up, 1=Right, 2=Down,
// 3=Left; a wider range is an angle split into eight sectors. Anything outside the logical
// range (the null state) is centred. The result is ordered Up, Right, Down, Left.
func HatDirections(v, min, max int64) []string {
	n := max - min + 1
	p := v - min
	if n < 4 || p < 0 || p >= n {
		return []string{}
	}
	var dirs []string
	switch n {
	case 8:
		dirs = hat8[p]
	case 4:
		dirs = hat8[p*2]
	default:
		// Angle: sector centred on each of the 8 directions.
		sector := int((float64(p)*8/float64(n) + 0.5)) % 8
		dirs = hat8[sector]
	}
	out := make([]string, 0, 2)
	for _, d := range []string{PovUp, PovRight, PovDown, PovLeft} {
		for _, e := range dirs {
			if d == e {
				out = append(out, d)
			}
		}
	}
	return out
}

// ED axis keys in display order.
var axisOrder = []string{"Joy_XAxis", "Joy_YAxis", "Joy_ZAxis", "Joy_RXAxis", "Joy_RYAxis", "Joy_RZAxis", "Joy_UAxis", "Joy_VAxis"}

var fixedAxes = map[uint16]string{
	UsageX: "Joy_XAxis", UsageY: "Joy_YAxis", UsageZ: "Joy_ZAxis",
	UsageRx: "Joy_RXAxis", UsageRy: "Joy_RYAxis", UsageRz: "Joy_RZAxis",
}

// fieldRef addresses one value field of a merged device: collection index and Values index.
type fieldRef struct {
	coll, field int
}

// DeviceMap is how a merged device's collections map to ED inputs.
type DeviceMap struct {
	Axes    map[string]fieldRef
	Hat     *fieldRef
	Buttons int // highest button usage declared
}

// MapDevice assigns ED axis keys, the hat and the button count for the joystick-class
// collections of one device, in collection order (see the package doc for the rules).
func MapDevice(layouts []Layout) DeviceMap {
	m := DeviceMap{Axes: map[string]fieldRef{}}
	sliders := []string{"Joy_UAxis", "Joy_VAxis"}
	for ci, l := range layouts {
		for _, b := range l.Buttons {
			if int(b.UsageMax) > m.Buttons {
				m.Buttons = int(b.UsageMax)
			}
		}
		for fi, v := range l.Values {
			if v.UsagePage != PageGenericDesktop {
				continue
			}
			ref := fieldRef{ci, fi}
			switch {
			case fixedAxes[v.Usage] != "":
				if _, taken := m.Axes[fixedAxes[v.Usage]]; !taken {
					m.Axes[fixedAxes[v.Usage]] = ref
				}
			case v.Usage == UsageSlider || v.Usage == UsageDial || v.Usage == UsageWheel:
				if len(sliders) > 0 {
					m.Axes[sliders[0]] = ref
					sliders = sliders[1:]
				}
			case v.Usage == UsageHatSwitch:
				if m.Hat == nil {
					r := ref
					m.Hat = &r
				}
			}
		}
	}
	return m
}

// Field returns the value field an ED axis key (or "POV1") is mapped to, given the layouts
// MapDevice was called with.
func (m DeviceMap) Field(layouts []Layout, key string) ValueCap {
	ref, ok := m.Axes[key]
	if key == "POV1" && m.Hat != nil {
		ref, ok = *m.Hat, true
	}
	if !ok || ref.coll >= len(layouts) || ref.field >= len(layouts[ref.coll].Values) {
		return ValueCap{}
	}
	return layouts[ref.coll].Values[ref.field]
}

// AxisKeys returns the mapped ED axis keys in display order.
func (m DeviceMap) AxisKeys() []string {
	out := []string{}
	for _, k := range axisOrder {
		if _, ok := m.Axes[k]; ok {
			out = append(out, k)
		}
	}
	return out
}

func sortedInts(set map[int]bool) []int {
	out := make([]int, 0, len(set))
	for k, on := range set {
		if on {
			out = append(out, k)
		}
	}
	sort.Ints(out)
	return out
}
