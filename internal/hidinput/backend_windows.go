//go:build windows

package hidinput

import (
	"errors"
	"fmt"
	"strings"
	"sync"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	modHid      = windows.NewLazySystemDLL("hid.dll")
	modSetupapi = windows.NewLazySystemDLL("setupapi.dll")

	procHidDGetHidGuid           = modHid.NewProc("HidD_GetHidGuid")
	procHidDGetAttributes        = modHid.NewProc("HidD_GetAttributes")
	procHidDGetProductString     = modHid.NewProc("HidD_GetProductString")
	procHidDGetPreparsedData     = modHid.NewProc("HidD_GetPreparsedData")
	procHidDFreePreparsedData    = modHid.NewProc("HidD_FreePreparsedData")
	procHidPGetCaps              = modHid.NewProc("HidP_GetCaps")
	procHidPGetButtonCaps        = modHid.NewProc("HidP_GetButtonCaps")
	procHidPGetValueCaps         = modHid.NewProc("HidP_GetValueCaps")
	procHidPGetUsages            = modHid.NewProc("HidP_GetUsages")
	procHidPGetUsageValue        = modHid.NewProc("HidP_GetUsageValue")
	procHidPMaxUsageListLength   = modHid.NewProc("HidP_MaxUsageListLength")
	procSetupDiGetClassDevsW     = modSetupapi.NewProc("SetupDiGetClassDevsW")
	procSetupDiEnumDeviceIfaces  = modSetupapi.NewProc("SetupDiEnumDeviceInterfaces")
	procSetupDiGetIfaceDetailW   = modSetupapi.NewProc("SetupDiGetDeviceInterfaceDetailW")
	procSetupDiGetDevRegPropW    = modSetupapi.NewProc("SetupDiGetDeviceRegistryPropertyW")
	procSetupDiDestroyDevInfoLst = modSetupapi.NewProc("SetupDiDestroyDeviceInfoList")
)

const (
	digcfPresent         = 0x02
	digcfDeviceInterface = 0x10
	spdrpHardwareID      = 0x01
	spdrpCompatibleIDs   = 0x02

	hidpInput                    = 0
	hidpStatusSuccess            = 0x00110000
	hidpStatusIncompatibleReport = 0xC0110010
)

type spDeviceInterfaceData struct {
	CbSize             uint32
	InterfaceClassGUID windows.GUID
	Flags              uint32
	Reserved           uintptr
}

type spDevinfoData struct {
	CbSize    uint32
	ClassGUID windows.GUID
	DevInst   uint32
	Reserved  uintptr
}

type hiddAttributes struct {
	Size          uint32
	VendorID      uint16
	ProductID     uint16
	VersionNumber uint16
}

type hidpCaps struct {
	Usage                     uint16
	UsagePage                 uint16
	InputReportByteLength     uint16
	OutputReportByteLength    uint16
	FeatureReportByteLength   uint16
	Reserved                  [17]uint16
	NumberLinkCollectionNodes uint16
	NumberInputButtonCaps     uint16
	NumberInputValueCaps      uint16
	NumberInputDataIndices    uint16
	NumberOutputButtonCaps    uint16
	NumberOutputValueCaps     uint16
	NumberOutputDataIndices   uint16
	NumberFeatureButtonCaps   uint16
	NumberFeatureValueCaps    uint16
	NumberFeatureDataIndices  uint16
}

// hidpButtonCaps is HIDP_BUTTON_CAPS (72 bytes).
type hidpButtonCaps struct {
	UsagePage         uint16
	ReportID          uint8
	IsAlias           uint8
	BitField          uint16
	LinkCollection    uint16
	LinkUsage         uint16
	LinkUsagePage     uint16
	IsRange           uint8
	IsStringRange     uint8
	IsDesignatorRange uint8
	IsAbsolute        uint8
	ReportCount       uint16
	Reserved2         uint16
	Reserved          [9]uint32
	// Range: UsageMin, UsageMax, ...; NotRange: Usage, Reserved1, ...
	U [8]uint16
}

// hidpValueCaps is HIDP_VALUE_CAPS (72 bytes).
type hidpValueCaps struct {
	UsagePage         uint16
	ReportID          uint8
	IsAlias           uint8
	BitField          uint16
	LinkCollection    uint16
	LinkUsage         uint16
	LinkUsagePage     uint16
	IsRange           uint8
	IsStringRange     uint8
	IsDesignatorRange uint8
	IsAbsolute        uint8
	HasNull           uint8
	Reserved          uint8
	BitSize           uint16
	ReportCount       uint16
	Reserved2         [5]uint16
	UnitsExp          uint32
	Units             uint32
	LogicalMin        int32
	LogicalMax        int32
	PhysicalMin       int32
	PhysicalMax       int32
	U                 [8]uint16
}

func init() {
	if unsafe.Sizeof(hidpButtonCaps{}) != 72 || unsafe.Sizeof(hidpValueCaps{}) != 72 || unsafe.Sizeof(hidpCaps{}) != 64 {
		panic("hidinput: HIDP struct layout mismatch")
	}
}

type winBackend struct{}

func nativeBackend() backend { return winBackend{} }

func (winBackend) supported() (bool, string) {
	if err := modHid.Load(); err != nil {
		return false, "hid.dll is not available: " + err.Error()
	}
	if err := modSetupapi.Load(); err != nil {
		return false, "setupapi.dll is not available: " + err.Error()
	}
	return true, ""
}

func hidGUID() windows.GUID {
	var g windows.GUID
	procHidDGetHidGuid.Call(uintptr(unsafe.Pointer(&g)))
	return g
}

type ifaceEntry struct {
	path      string
	compatIDs []string
}

func listHIDInterfaces() ([]ifaceEntry, error) {
	g := hidGUID()
	h, _, e := procSetupDiGetClassDevsW.Call(uintptr(unsafe.Pointer(&g)), 0, 0, digcfPresent|digcfDeviceInterface)
	if windows.Handle(h) == windows.InvalidHandle {
		return nil, fmt.Errorf("SetupDiGetClassDevs: %w", e)
	}
	defer procSetupDiDestroyDevInfoLst.Call(h)
	var out []ifaceEntry
	for i := uint32(0); ; i++ {
		var ifd spDeviceInterfaceData
		ifd.CbSize = uint32(unsafe.Sizeof(ifd))
		r, _, e := procSetupDiEnumDeviceIfaces.Call(h, 0, uintptr(unsafe.Pointer(&g)), uintptr(i), uintptr(unsafe.Pointer(&ifd)))
		if r == 0 {
			if errors.Is(e, windows.ERROR_NO_MORE_ITEMS) {
				break
			}
			return out, fmt.Errorf("SetupDiEnumDeviceInterfaces: %w", e)
		}
		var need uint32
		procSetupDiGetIfaceDetailW.Call(h, uintptr(unsafe.Pointer(&ifd)), 0, 0, uintptr(unsafe.Pointer(&need)), 0)
		if need < 8 || need > 1<<16 {
			continue
		}
		// SP_DEVICE_INTERFACE_DETAIL_DATA_W: DWORD cbSize; WCHAR DevicePath[]. Use a uint64
		// backing array for alignment.
		buf := make([]uint64, (need+7)/8)
		p := unsafe.Pointer(&buf[0])
		if unsafe.Sizeof(uintptr(0)) == 8 {
			*(*uint32)(p) = 8
		} else {
			*(*uint32)(p) = 6
		}
		var dev spDevinfoData
		dev.CbSize = uint32(unsafe.Sizeof(dev))
		r, _, _ = procSetupDiGetIfaceDetailW.Call(h, uintptr(unsafe.Pointer(&ifd)), uintptr(p), uintptr(need), 0, uintptr(unsafe.Pointer(&dev)))
		if r == 0 {
			continue
		}
		nchars := (int(need) - 4) / 2
		path := windows.UTF16ToString(unsafe.Slice((*uint16)(unsafe.Add(p, 4)), nchars))
		ids := append(registryStrings(h, &dev, spdrpHardwareID), registryStrings(h, &dev, spdrpCompatibleIDs)...)
		out = append(out, ifaceEntry{path: path, compatIDs: ids})
	}
	return out, nil
}

// registryStrings reads a REG_MULTI_SZ device property (hardware or compatible ids).
func registryStrings(set uintptr, dev *spDevinfoData, prop uintptr) []string {
	var need uint32
	procSetupDiGetDevRegPropW.Call(set, uintptr(unsafe.Pointer(dev)), prop, 0, 0, 0, uintptr(unsafe.Pointer(&need)))
	if need == 0 || need > 1<<16 {
		return nil
	}
	buf := make([]uint16, need/2+1)
	r, _, _ := procSetupDiGetDevRegPropW.Call(set, uintptr(unsafe.Pointer(dev)), prop, 0, uintptr(unsafe.Pointer(&buf[0])), uintptr(need), 0)
	if r == 0 {
		return nil
	}
	var out []string
	start := 0
	for i, c := range buf {
		if c == 0 {
			if i > start {
				out = append(out, windows.UTF16ToString(buf[start:i]))
			}
			start = i + 1
		}
	}
	return out
}

func openHID(path string, access uint32, flags uint32) (windows.Handle, error) {
	p, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return windows.InvalidHandle, err
	}
	h, err := windows.CreateFile(p, access, windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE, nil, windows.OPEN_EXISTING, flags, 0)
	if err != nil {
		if errors.Is(err, windows.ERROR_ACCESS_DENIED) {
			return windows.InvalidHandle, fmt.Errorf("%w (%v)", ErrAccessDenied, err)
		}
		return windows.InvalidHandle, err
	}
	return h, nil
}

func attributes(h windows.Handle) (vid, pid uint16, ok bool) {
	var a hiddAttributes
	a.Size = uint32(unsafe.Sizeof(a))
	r, _, _ := procHidDGetAttributes.Call(uintptr(h), uintptr(unsafe.Pointer(&a)))
	return a.VendorID, a.ProductID, r != 0
}

func productString(h windows.Handle) string {
	buf := make([]uint16, 128)
	r, _, _ := procHidDGetProductString.Call(uintptr(h), uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)*2))
	if r == 0 {
		return ""
	}
	return strings.TrimSpace(windows.UTF16ToString(buf))
}

func preparsed(h windows.Handle) (uintptr, error) {
	var pp uintptr
	r, _, e := procHidDGetPreparsedData.Call(uintptr(h), uintptr(unsafe.Pointer(&pp)))
	if r == 0 {
		return 0, fmt.Errorf("HidD_GetPreparsedData: %w", e)
	}
	return pp, nil
}

func freePreparsed(pp uintptr) {
	if pp != 0 {
		procHidDFreePreparsedData.Call(pp)
	}
}

func getCaps(pp uintptr) (hidpCaps, error) {
	var c hidpCaps
	r, _, _ := procHidPGetCaps.Call(pp, uintptr(unsafe.Pointer(&c)))
	if uint32(r) != hidpStatusSuccess {
		return c, fmt.Errorf("HidP_GetCaps failed: 0x%08X", uint32(r))
	}
	return c, nil
}

// layoutFromPreparsed fills a Layout from HidP caps. Only the Button page (buttons) and
// non-alias value usages are kept; value arrays (ReportCount > 1 on a single usage) are skipped.
func layoutFromPreparsed(pp uintptr, caps hidpCaps) (Layout, error) {
	l := Layout{UsagePage: caps.UsagePage, Usage: caps.Usage, InputReportLen: int(caps.InputReportByteLength)}
	if n := caps.NumberInputButtonCaps; n > 0 {
		bc := make([]hidpButtonCaps, n)
		ln := n
		r, _, _ := procHidPGetButtonCaps.Call(hidpInput, uintptr(unsafe.Pointer(&bc[0])), uintptr(unsafe.Pointer(&ln)), pp)
		if uint32(r) != hidpStatusSuccess {
			return l, fmt.Errorf("HidP_GetButtonCaps failed: 0x%08X", uint32(r))
		}
		for _, b := range bc[:ln] {
			if b.UsagePage != PageButton || b.IsAlias != 0 {
				continue
			}
			mn, mx := b.U[0], b.U[0]
			if b.IsRange != 0 {
				mn, mx = b.U[0], b.U[1]
			}
			l.Buttons = append(l.Buttons, ButtonCap{ReportID: b.ReportID, UsageMin: mn, UsageMax: mx, LinkCollection: b.LinkCollection})
		}
	}
	if n := caps.NumberInputValueCaps; n > 0 {
		vc := make([]hidpValueCaps, n)
		ln := n
		r, _, _ := procHidPGetValueCaps.Call(hidpInput, uintptr(unsafe.Pointer(&vc[0])), uintptr(unsafe.Pointer(&ln)), pp)
		if uint32(r) != hidpStatusSuccess {
			return l, fmt.Errorf("HidP_GetValueCaps failed: 0x%08X", uint32(r))
		}
		for _, v := range vc[:ln] {
			if v.IsAlias != 0 {
				continue
			}
			mn, mx := int64(v.LogicalMin), int64(v.LogicalMax)
			mn, mx = FixLogicalRange(mn, mx, int(v.BitSize))
			add := func(u uint16) {
				l.Values = append(l.Values, ValueCap{
					ReportID: v.ReportID, UsagePage: v.UsagePage, Usage: u, LinkCollection: v.LinkCollection,
					BitSize: int(v.BitSize), LogicalMin: mn, LogicalMax: mx, HasNull: v.HasNull != 0,
				})
			}
			if v.IsRange != 0 {
				for u := uint32(v.U[0]); u <= uint32(v.U[1]) && u-uint32(v.U[0]) < 256; u++ {
					add(uint16(u))
				}
			} else if v.ReportCount <= 1 {
				add(v.U[0])
			}
		}
	}
	return l, nil
}

// listInterfaces lists every HID interface with the class from PnP data, without opening any.
func listInterfaces() ([]InterfaceInfo, error) {
	ifaces, err := listHIDInterfaces()
	out := make([]InterfaceInfo, 0, len(ifaces))
	for _, it := range ifaces {
		info := InterfaceInfo{Path: it.path}
		info.UsagePage, info.Usage, info.ClassKnown = classFromCompatIDs(it.compatIDs)
		info.VID, info.PID, info.IDKnown = idFromPath(it.path)
		out = append(out, info)
	}
	return out, err
}

func (winBackend) enumerate() ([]Candidate, error) {
	ifaces, err := listHIDInterfaces()
	var out []Candidate
	for _, it := range ifaces {
		// Privacy: decide the class from PnP data first, so keyboards, mice and other
		// collections are not even opened. Only when that is unavailable is a zero-access
		// handle (no read or write rights) used to ask the HID parser for the class.
		if page, usage, ok := classFromCompatIDs(it.compatIDs); ok && !IsJoystickClass(page, usage) {
			continue
		}
		c, ok := describe(it.path)
		if ok {
			out = append(out, c)
		}
	}
	return out, err
}

// describe queries one collection with a zero-access handle. It returns ok=false for anything
// that is not joystick-class.
func describe(path string) (Candidate, bool) {
	h, err := openHID(path, 0, 0)
	if err != nil {
		return Candidate{}, false
	}
	defer windows.CloseHandle(h)
	pp, err := preparsed(h)
	if err != nil {
		return Candidate{}, false
	}
	defer freePreparsed(pp)
	caps, err := getCaps(pp)
	if err != nil || !IsJoystickClass(caps.UsagePage, caps.Usage) {
		return Candidate{}, false
	}
	vid, pid, ok := attributes(h)
	if !ok {
		return Candidate{}, false
	}
	l, err := layoutFromPreparsed(pp, caps)
	if err != nil {
		return Candidate{}, false
	}
	return Candidate{Path: path, VID: vid, PID: pid, Name: productString(h), Layout: l}, true
}

func (winBackend) open(c Candidate) (source, error) {
	h, err := openHID(c.Path, windows.GENERIC_READ, windows.FILE_FLAG_OVERLAPPED)
	if err != nil {
		return nil, err
	}
	fail := func(e error) (source, error) {
		windows.CloseHandle(h)
		return nil, e
	}
	pp, err := preparsed(h)
	if err != nil {
		return fail(err)
	}
	caps, err := getCaps(pp)
	vid, pid, aok := attributes(h)
	// Re-check on the handle actually opened: the path could have been reused.
	if err != nil || !aok || !IsJoystickClass(caps.UsagePage, caps.Usage) || vid != c.VID || pid != c.PID {
		freePreparsed(pp)
		if err == nil {
			err = errors.New("device changed class or identity since enumeration")
		}
		return fail(err)
	}
	l, err := layoutFromPreparsed(pp, caps)
	if err != nil {
		freePreparsed(pp)
		return fail(err)
	}
	ev, err := windows.CreateEvent(nil, 1, 0, nil)
	if err != nil {
		freePreparsed(pp)
		return fail(err)
	}
	s := &winSource{h: h, ev: ev, ov: new(windows.Overlapped), pp: pp, layout: l, reportLen: int(caps.InputReportByteLength)}
	s.prepare()
	return s, nil
}

type winSource struct {
	mu        sync.Mutex
	closed    bool
	cancelled bool
	h         windows.Handle
	ev        windows.Handle
	// ov and rbuf are the OVERLAPPED and the buffer of the pending read. The kernel writes to
	// both until the read completes, so they live on the heap (a goroutine's stack can be moved
	// while it waits, and the caller's buffer might be on one). One of each per source is
	// enough: only one read is ever pending.
	ov        *windows.Overlapped
	rbuf      []byte
	pp        uintptr
	layout    Layout
	reportLen int

	// decode plan
	buttonLinks map[byte][]uint16 // report id -> link collections that carry buttons
	usageBuf    []uint16
}

func (s *winSource) prepare() {
	s.buttonLinks = map[byte][]uint16{}
	for _, b := range s.layout.Buttons {
		links := s.buttonLinks[b.ReportID]
		dup := false
		for _, l := range links {
			dup = dup || l == b.LinkCollection
		}
		if !dup {
			s.buttonLinks[b.ReportID] = append(links, b.LinkCollection)
		}
	}
	n, _, _ := procHidPMaxUsageListLength.Call(hidpInput, PageButton, s.pp)
	if n < 1 {
		n = 1
	}
	s.usageBuf = make([]uint16, n)
}

func (s *winSource) ReportLen() int { return s.reportLen }

func (s *winSource) Layout() Layout { return s.layout }

func (s *winSource) ReadReport(buf []byte) (int, error) {
	s.mu.Lock()
	if s.cancelled || s.closed {
		s.mu.Unlock()
		return 0, windows.ERROR_OPERATION_ABORTED
	}
	s.mu.Unlock()
	if len(s.rbuf) < len(buf) {
		s.rbuf = make([]byte, len(buf))
	}
	rbuf := s.rbuf[:len(buf)]
	*s.ov = windows.Overlapped{HEvent: s.ev}
	windows.ResetEvent(s.ev)
	var n uint32
	err := windows.ReadFile(s.h, rbuf, &n, s.ov)
	if err == windows.ERROR_IO_PENDING {
		// If Cancel ran between the check above and ReadFile, cancel our own request.
		s.mu.Lock()
		if s.cancelled {
			windows.CancelIoEx(s.h, s.ov)
		}
		s.mu.Unlock()
		err = windows.GetOverlappedResult(s.h, s.ov, &n, true)
	}
	if err != nil {
		return 0, err
	}
	return copy(buf, rbuf[:n]), nil
}

func (s *winSource) Cancel() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cancelled = true
	if !s.closed {
		windows.CancelIoEx(s.h, nil)
	}
}

func (s *winSource) Close() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return
	}
	s.closed = true
	windows.CancelIoEx(s.h, nil)
	windows.CloseHandle(s.h)
	windows.CloseHandle(s.ev)
	freePreparsed(s.pp)
	s.pp = 0
}

func (s *winSource) Decode(report []byte, d *decoded) {
	if len(report) == 0 || s.pp == 0 {
		return
	}
	id := report[0]
	rp := uintptr(unsafe.Pointer(&report[0]))
	rl := uintptr(len(report))
	if links, ok := s.buttonLinks[id]; ok {
		for _, link := range links {
			n := uint32(len(s.usageBuf))
			r, _, _ := procHidPGetUsages.Call(hidpInput, PageButton, uintptr(link), uintptr(unsafe.Pointer(&s.usageBuf[0])), uintptr(unsafe.Pointer(&n)), s.pp, rp, rl)
			if uint32(r) != hidpStatusSuccess {
				continue
			}
			d.HasButtons = true
			for _, u := range s.usageBuf[:n] {
				dup := false
				for _, e := range d.Buttons {
					dup = dup || e == u
				}
				if !dup {
					d.Buttons = append(d.Buttons, u)
				}
			}
		}
	}
	for i, v := range s.layout.Values {
		if v.ReportID != id {
			continue
		}
		var raw uint32
		r, _, _ := procHidPGetUsageValue.Call(hidpInput, uintptr(v.UsagePage), uintptr(v.LinkCollection), uintptr(v.Usage), uintptr(unsafe.Pointer(&raw)), s.pp, rp, rl)
		if uint32(r) == hidpStatusSuccess {
			d.Values = append(d.Values, rawValue{Field: i, Raw: raw})
		}
	}
}
