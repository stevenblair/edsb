package hidinput

// decoded is what one input report says: the report id, the buttons pressed in it (when the
// report carries buttons) and the raw value fields it carries.
type decoded struct {
	ReportID   byte
	HasButtons bool
	Buttons    []uint16
	Values     []rawValue
}

type rawValue struct {
	Field int // index into Layout.Values
	Raw   uint32
}

func (d *decoded) reset(id byte) {
	d.ReportID = id
	d.HasButtons = false
	d.Buttons = d.Buttons[:0]
	d.Values = d.Values[:0]
}

// reportDecoder turns one raw input report (report-id byte first) into a decoded report.
type reportDecoder interface {
	Decode(report []byte, d *decoded)
}

// collState accumulates the state of one collection across reports. Devices that use several
// report ids only update the fields carried by the report that arrived.
type collState struct {
	layout  Layout
	buttons map[byte][]uint16
	values  []int64
	valid   []bool
}

func newCollState(l Layout) *collState {
	return &collState{
		layout:  l,
		buttons: map[byte][]uint16{},
		values:  make([]int64, len(l.Values)),
		valid:   make([]bool, len(l.Values)),
	}
}

func (c *collState) apply(d *decoded) {
	if d.HasButtons {
		c.buttons[d.ReportID] = append(c.buttons[d.ReportID][:0], d.Buttons...)
	}
	for _, rv := range d.Values {
		if rv.Field < 0 || rv.Field >= len(c.values) {
			continue
		}
		f := c.layout.Values[rv.Field]
		c.values[rv.Field] = SignExtend(rv.Raw, f.BitSize, f.Signed())
		c.valid[rv.Field] = true
	}
}

// buildSnapshot merges the collections' state into one snapshot using the device map.
// colls must be in the same order as the layouts passed to MapDevice; nil entries are
// collections that are currently not open.
func buildSnapshot(id string, colls []*collState, m DeviceMap, t float64) Snapshot {
	s := emptySnapshot(id, t)
	pressed := map[int]bool{}
	for _, c := range colls {
		if c == nil {
			continue
		}
		for _, list := range c.buttons {
			for _, u := range list {
				if u >= 1 {
					pressed[int(u)] = true
				}
			}
		}
	}
	s.Buttons = sortedInts(pressed)
	for key, ref := range m.Axes {
		if ref.coll >= len(colls) || colls[ref.coll] == nil || !colls[ref.coll].valid[ref.field] {
			continue
		}
		c := colls[ref.coll]
		f := c.layout.Values[ref.field]
		s.Axes[key] = NormalizeAxis(c.values[ref.field], f.LogicalMin, f.LogicalMax)
	}
	if m.Hat != nil && m.Hat.coll < len(colls) && colls[m.Hat.coll] != nil && colls[m.Hat.coll].valid[m.Hat.field] {
		c := colls[m.Hat.coll]
		f := c.layout.Values[m.Hat.field]
		s.Pov = HatDirections(c.values[m.Hat.field], f.LogicalMin, f.LogicalMax)
	}
	return s
}
