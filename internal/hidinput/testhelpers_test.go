package hidinput

import "testing"

// descBuilder writes short HID report descriptor items.
type descBuilder struct{ b []byte }

func (d *descBuilder) item(typ, tag byte, v int64, size int) *descBuilder {
	code := map[int]byte{0: 0, 1: 1, 2: 2, 4: 3}[size]
	d.b = append(d.b, tag<<4|typ<<2|code)
	for k := 0; k < size; k++ {
		d.b = append(d.b, byte(v>>(8*k)))
	}
	return d
}

// fit returns the smallest signed item size that holds v.
func fit(v int64) int {
	switch {
	case v >= -128 && v <= 127:
		return 1
	case v >= -32768 && v <= 32767:
		return 2
	}
	return 4
}

func (d *descBuilder) page(p int64) *descBuilder    { return d.item(1, 0x0, p, fit(p)) }
func (d *descBuilder) usage(u int64) *descBuilder   { return d.item(2, 0x0, u, fit(u)) }
func (d *descBuilder) umin(u int64) *descBuilder    { return d.item(2, 0x1, u, fit(u)) }
func (d *descBuilder) umax(u int64) *descBuilder    { return d.item(2, 0x2, u, fit(u)) }
func (d *descBuilder) lmin(v int64) *descBuilder    { return d.item(1, 0x1, v, fit(v)) }
func (d *descBuilder) lmax(v int64) *descBuilder    { return d.item(1, 0x2, v, fit(v)) }
func (d *descBuilder) size(n int64) *descBuilder    { return d.item(1, 0x7, n, 1) }
func (d *descBuilder) count(n int64) *descBuilder   { return d.item(1, 0x9, n, 1) }
func (d *descBuilder) id(n int64) *descBuilder      { return d.item(1, 0x8, n, 1) }
func (d *descBuilder) input(f int64) *descBuilder   { return d.item(0, 0x8, f, 1) }
func (d *descBuilder) coll(kind int64) *descBuilder { return d.item(0, 0xA, kind, 1) }
func (d *descBuilder) end() *descBuilder            { return d.item(0, 0xC, 0, 0) }

const (
	inData  = 0x02 // Data, Variable, Absolute
	inConst = 0x03 // Constant
	inNull  = 0x42 // Data, Variable, Absolute, Null state
	inArray = 0x00 // Data, Array
)

// reportWriter sets bit fields in a report (report-id byte first).
type reportWriter struct{ b []byte }

func newReport(id byte, dataBytes int) *reportWriter {
	r := &reportWriter{b: make([]byte, dataBytes+1)}
	r.b[0] = id
	return r
}

func (r *reportWriter) set(off, size int, v uint64) *reportWriter {
	for k := 0; k < size; k++ {
		bit := off + k
		mask := byte(1) << uint(bit%8)
		if v>>uint(k)&1 != 0 {
			r.b[1+bit/8] |= mask
		} else {
			r.b[1+bit/8] &^= mask
		}
	}
	return r
}

func parseOne(t *testing.T, d *descBuilder) DescCollection {
	t.Helper()
	cs, err := ParseDescriptor(d.b)
	if err != nil {
		t.Fatal(err)
	}
	if len(cs) != 1 {
		t.Fatalf("got %d collections", len(cs))
	}
	return cs[0]
}

// decodeSnap decodes reports in order with the pure decoder and returns the snapshot.
func decodeSnap(c DescCollection, reports ...[]byte) Snapshot {
	cs := newCollState(c.Layout)
	m := MapDevice([]Layout{c.Layout})
	var d decoded
	for _, r := range reports {
		d.reset(r[0])
		c.Decoder.Decode(r, &d)
		cs.apply(&d)
	}
	return buildSnapshot("TEST0001", []*collState{cs}, m, 0)
}
