package hidinput

import (
	"errors"
	"fmt"
)

// Pure-Go HID report descriptor parser and input report decoder. Windows production code
// uses the HidP_* functions instead; this exists so decoding can be tested on any OS from
// synthetic descriptors, and to cross-check the HidP path on recorded reports.
//
// Reports use the Windows convention: byte 0 is the report id (0 when the descriptor
// declares none), data starts at byte 1.

// DescCollection is one top-level collection parsed from a report descriptor.
type DescCollection struct {
	Layout  Layout
	Decoder *DescDecoder
}

// DescDecoder decodes input reports by bit position.
type DescDecoder struct {
	fields     []descField
	hasButtons map[byte]bool
}

type descField struct {
	reportID  byte
	bitOffset int // from the start of the data (after the report-id byte)
	bitSize   int
	kind      int // fieldValue, fieldButton, fieldButtonArray
	value     int // Layout.Values index (fieldValue)
	usage     uint16
	usageMin  uint16 // fieldButtonArray
	usageMax  uint16
	logMin    int64
}

const (
	fieldValue = iota
	fieldButton
	fieldButtonArray
)

type descGlobals struct {
	usagePage   uint16
	logMin      int64
	logMax      int64
	logMaxBytes int
	reportSize  int
	reportID    byte
	reportCount int
}

type descUsage struct{ page, id uint16 }

// ParseDescriptor parses a report descriptor into its top-level collections (input side only).
func ParseDescriptor(desc []byte) ([]DescCollection, error) {
	var (
		g        descGlobals
		stack    []descGlobals
		usages   []descUsage
		umin     *descUsage
		depth    int
		out      []DescCollection
		cur      *DescCollection
		offsets  = map[byte]int{}
		usedIDs  bool
		linkNext uint16
		links    []uint16
	)
	usageOf := func(data uint32, size int) descUsage {
		if size == 4 {
			return descUsage{uint16(data >> 16), uint16(data)}
		}
		return descUsage{g.usagePage, uint16(data)}
	}
	for i := 0; i < len(desc); {
		b := desc[i]
		if b == 0xFE { // long item
			if i+2 >= len(desc) {
				return nil, errors.New("truncated long item")
			}
			i += 3 + int(desc[i+1])
			continue
		}
		size := int(b & 3)
		if size == 3 {
			size = 4
		}
		typ := (b >> 2) & 3
		tag := b >> 4
		if i+1+size > len(desc) {
			return nil, fmt.Errorf("truncated item at %d", i)
		}
		var u uint32
		for k := 0; k < size; k++ {
			u |= uint32(desc[i+1+k]) << (8 * k)
		}
		s := int64(u)
		switch size { // signed interpretation
		case 1:
			s = int64(int8(u))
		case 2:
			s = int64(int16(u))
		case 4:
			s = int64(int32(u))
		}
		i += 1 + size

		switch typ {
		case 0: // main
			switch tag {
			case 0xA: // Collection
				if depth == 0 {
					var tu descUsage
					if len(usages) > 0 {
						tu = usages[0]
					}
					out = append(out, DescCollection{Layout: Layout{UsagePage: tu.page, Usage: tu.id}, Decoder: &DescDecoder{hasButtons: map[byte]bool{}}})
					cur = &out[len(out)-1]
					linkNext = 1
					links = []uint16{0}
				} else {
					links = append(links, linkNext)
					linkNext++
				}
				depth++
			case 0xC: // End Collection
				if depth > 0 {
					depth--
					if len(links) > 0 {
						links = links[:len(links)-1]
					}
				}
			case 0x8: // Input
				if g.reportID != 0 {
					usedIDs = true
				}
				if cur != nil {
					link := uint16(0)
					if len(links) > 0 {
						link = links[len(links)-1]
					}
					addInput(cur, &g, u, usages, umin, offsets, link)
				} else {
					offsets[g.reportID] += g.reportSize * g.reportCount
				}
			}
			usages, umin = nil, nil
		case 1: // global
			switch tag {
			case 0x0:
				g.usagePage = uint16(u)
			case 0x1:
				g.logMin = s
			case 0x2:
				g.logMax = s
				g.logMaxBytes = size
			case 0x7:
				g.reportSize = int(u)
			case 0x8:
				g.reportID = byte(u)
			case 0x9:
				g.reportCount = int(u)
			case 0xA:
				stack = append(stack, g)
			case 0xB:
				if len(stack) > 0 {
					g = stack[len(stack)-1]
					stack = stack[:len(stack)-1]
				}
			}
		case 2: // local
			switch tag {
			case 0x0:
				usages = append(usages, usageOf(u, size))
			case 0x1:
				m := usageOf(u, size)
				umin = &m
			case 0x2:
				if umin != nil {
					mx := usageOf(u, size)
					for v := uint32(umin.id); v <= uint32(mx.id) && v-uint32(umin.id) < 4096; v++ {
						usages = append(usages, descUsage{umin.page, uint16(v)})
					}
				}
			}
		}
	}
	for i := range out {
		n := 0
		for id, bits := range offsets {
			if id == 0 && usedIDs {
				continue
			}
			if l := (bits + 7) / 8; l > n {
				n = l
			}
		}
		out[i].Layout.InputReportLen = n + 1
	}
	return out, nil
}

func addInput(c *DescCollection, g *descGlobals, flags uint32, usages []descUsage, umin *descUsage, offsets map[byte]int, link uint16) {
	constant := flags&1 != 0
	variable := flags&2 != 0
	hasNull := flags&0x40 != 0
	off := offsets[g.reportID]
	offsets[g.reportID] = off + g.reportSize*g.reportCount
	if constant || len(usages) == 0 || g.reportSize <= 0 || g.reportSize > 32 {
		return
	}
	lmin, lmax := g.logMin, g.logMax
	if lmax < lmin {
		lmin, lmax = FixLogicalRange(lmin, lmax, 8*g.logMaxBytes)
	}
	l := &c.Layout
	d := c.Decoder
	if !variable {
		if usages[0].page != PageButton {
			return
		}
		mn, mx := usages[0].id, usages[len(usages)-1].id
		l.Buttons = append(l.Buttons, ButtonCap{ReportID: g.reportID, UsageMin: mn, UsageMax: mx, LinkCollection: link})
		d.hasButtons[g.reportID] = true
		for k := 0; k < g.reportCount; k++ {
			d.fields = append(d.fields, descField{reportID: g.reportID, bitOffset: off + k*g.reportSize, bitSize: g.reportSize, kind: fieldButtonArray, usageMin: mn, usageMax: mx, logMin: lmin})
		}
		return
	}
	var bmin, bmax uint16
	nb := 0
	for k := 0; k < g.reportCount; k++ {
		us := usages[len(usages)-1]
		if k < len(usages) {
			us = usages[k]
		}
		f := descField{reportID: g.reportID, bitOffset: off + k*g.reportSize, bitSize: g.reportSize, usage: us.id}
		if us.page == PageButton {
			f.kind = fieldButton
			if nb == 0 || us.id < bmin {
				bmin = us.id
			}
			if us.id > bmax {
				bmax = us.id
			}
			nb++
		} else {
			f.kind = fieldValue
			f.value = len(l.Values)
			l.Values = append(l.Values, ValueCap{
				ReportID: g.reportID, UsagePage: us.page, Usage: us.id, LinkCollection: link,
				BitSize: g.reportSize, LogicalMin: lmin, LogicalMax: lmax, HasNull: hasNull,
			})
		}
		d.fields = append(d.fields, f)
	}
	if nb > 0 {
		l.Buttons = append(l.Buttons, ButtonCap{ReportID: g.reportID, UsageMin: bmin, UsageMax: bmax, LinkCollection: link})
		d.hasButtons[g.reportID] = true
	}
}

func extractBits(data []byte, off, size int) (uint32, bool) {
	if off < 0 || size <= 0 || (off+size+7)/8 > len(data) {
		return 0, false
	}
	var v uint64
	for k := 0; k < size; k++ {
		bit := off + k
		if data[bit/8]>>(uint(bit)%8)&1 != 0 {
			v |= 1 << uint(k)
		}
	}
	return uint32(v), true
}

// Decode implements reportDecoder.
func (dd *DescDecoder) Decode(report []byte, d *decoded) {
	if len(report) == 0 {
		return
	}
	id := report[0]
	data := report[1:]
	d.HasButtons = dd.hasButtons[id]
	for _, f := range dd.fields {
		if f.reportID != id {
			continue
		}
		v, ok := extractBits(data, f.bitOffset, f.bitSize)
		if !ok {
			continue
		}
		switch f.kind {
		case fieldValue:
			d.Values = append(d.Values, rawValue{Field: f.value, Raw: v})
		case fieldButton:
			if v != 0 {
				d.Buttons = append(d.Buttons, f.usage)
			}
		case fieldButtonArray:
			idx := SignExtend(v, f.bitSize, f.logMin < 0) - f.logMin
			u := int64(f.usageMin) + idx
			if idx >= 0 && u <= int64(f.usageMax) && u > 0 {
				d.Buttons = append(d.Buttons, uint16(u))
			}
		}
	}
}
