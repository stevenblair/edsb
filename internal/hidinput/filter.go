package hidinput

import (
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// HID usage pages and Generic Desktop usages used here.
const (
	PageGenericDesktop = 0x01
	PageSimulation     = 0x02
	PageButton         = 0x09

	UsagePointer   = 0x01
	UsageMouse     = 0x02
	UsageJoystick  = 0x04
	UsageGamePad   = 0x05
	UsageKeyboard  = 0x06
	UsageKeypad    = 0x07
	UsageMultiAxis = 0x08
	UsageX         = 0x30
	UsageY         = 0x31
	UsageZ         = 0x32
	UsageRx        = 0x33
	UsageRy        = 0x34
	UsageRz        = 0x35
	UsageSlider    = 0x36
	UsageDial      = 0x37
	UsageWheel     = 0x38
	UsageHatSwitch = 0x39
)

// IsJoystickClass reports whether a top-level collection usage is one this package may open:
// Generic Desktop Joystick, Game Pad or Multi-axis Controller. Everything else (keyboards,
// mice, consumer controls, vendor collections, ...) is refused.
func IsJoystickClass(usagePage, usage uint16) bool {
	if usagePage != PageGenericDesktop {
		return false
	}
	switch usage {
	case UsageJoystick, UsageGamePad, UsageMultiAxis:
		return true
	}
	return false
}

var edIDPattern = regexp.MustCompile(`^[0-9A-Fa-f]{8}$`)

// NormalizeID validates an ED device id (8 hex digits, VID then PID) and returns it upper-cased.
func NormalizeID(id string) (string, error) {
	if !edIDPattern.MatchString(id) {
		return "", fmt.Errorf("invalid device id %q: expected 8 hex digits (VID+PID)", id)
	}
	return strings.ToUpper(id), nil
}

// NormalizeIDs validates and upper-cases ids, removing duplicates; the result is sorted.
func NormalizeIDs(ids []string) ([]string, error) {
	seen := map[string]bool{}
	out := []string{}
	for _, id := range ids {
		n, err := NormalizeID(id)
		if err != nil {
			return nil, err
		}
		if !seen[n] {
			seen[n] = true
			out = append(out, n)
		}
	}
	sort.Strings(out)
	return out, nil
}

// DeviceID formats the ED device id for a VID/PID.
func DeviceID(vid, pid uint16) string { return fmt.Sprintf("%04X%04X", vid, pid) }

// ParseDeviceID splits a valid ED id into VID and PID.
func ParseDeviceID(id string) (vid, pid uint16, err error) {
	n, err := NormalizeID(id)
	if err != nil {
		return 0, 0, err
	}
	v, _ := strconv.ParseUint(n[:4], 16, 16)
	p, _ := strconv.ParseUint(n[4:], 16, 16)
	return uint16(v), uint16(p), nil
}

// InterfaceInfo describes a HID interface known only from OS metadata (never opened).
type InterfaceInfo struct {
	Path       string
	VID, PID   uint16
	IDKnown    bool
	UsagePage  uint16
	Usage      uint16
	ClassKnown bool
}

// ListInterfaces lists HID interfaces from OS metadata without opening any (diagnostics).
func ListInterfaces() ([]InterfaceInfo, error) { return listInterfaces() }

var (
	pathUSBID = regexp.MustCompile(`(?i)vid_([0-9a-f]{4})&pid_([0-9a-f]{4})`)
	pathBTID  = regexp.MustCompile(`(?i)vid&[0-9a-f]{0,4}?([0-9a-f]{4})_pid&([0-9a-f]{4})`)
)

// idFromPath extracts VID/PID from a Windows HID device path ("...vid_231d&pid_0200..." for
// USB, "...vid&02045e_pid&0b13..." for Bluetooth).
func idFromPath(path string) (vid, pid uint16, ok bool) {
	m := pathUSBID.FindStringSubmatch(path)
	if m == nil {
		m = pathBTID.FindStringSubmatch(path)
	}
	if m == nil {
		return 0, 0, false
	}
	v, _ := strconv.ParseUint(m[1], 16, 16)
	p, _ := strconv.ParseUint(m[2], 16, 16)
	return uint16(v), uint16(p), true
}

var pnpClassID = regexp.MustCompile(`(?i)UP:([0-9a-f]{4})_U:([0-9a-f]{4})`)

// classFromCompatIDs reads a collection's top-level usage from the PnP ids the Windows HID
// class driver assigns to every collection ("HID\VID_231D&UP:0001_U:0004",
// "HID_DEVICE_UP:0001_U:0004"; hardware ids on current Windows, compatible ids on older
// builds). HID_DEVICE_SYSTEM_KEYBOARD / _MOUSE count as keyboard / mouse. ok is false when
// none is present.
func classFromCompatIDs(ids []string) (page, usage uint16, ok bool) {
	for _, id := range ids {
		if m := pnpClassID.FindStringSubmatch(id); m != nil {
			p, _ := strconv.ParseUint(m[1], 16, 16)
			u, _ := strconv.ParseUint(m[2], 16, 16)
			return uint16(p), uint16(u), true
		}
	}
	for _, id := range ids {
		switch strings.ToUpper(id) {
		case "HID_DEVICE_SYSTEM_KEYBOARD":
			return PageGenericDesktop, UsageKeyboard, true
		case "HID_DEVICE_SYSTEM_MOUSE":
			return PageGenericDesktop, UsageMouse, true
		}
	}
	return 0, 0, false
}

// UsageName names a Generic Desktop / Button usage for diagnostics.
func UsageName(page, usage uint16) string {
	if page == PageButton {
		return fmt.Sprintf("Button %d", usage)
	}
	if page == PageGenericDesktop {
		names := map[uint16]string{
			UsagePointer: "Pointer", UsageMouse: "Mouse", UsageJoystick: "Joystick", UsageGamePad: "Game Pad",
			UsageKeyboard: "Keyboard", UsageKeypad: "Keypad", UsageMultiAxis: "Multi-axis Controller",
			UsageX: "X", UsageY: "Y", UsageZ: "Z", UsageRx: "Rx", UsageRy: "Ry", UsageRz: "Rz",
			UsageSlider: "Slider", UsageDial: "Dial", UsageWheel: "Wheel", UsageHatSwitch: "Hat switch",
		}
		if n, ok := names[usage]; ok {
			return n
		}
	}
	if page >= 0xFF00 {
		return fmt.Sprintf("Vendor %04X:%04X", page, usage)
	}
	return fmt.Sprintf("%02X:%02X", page, usage)
}

// Filter decides which HID collections may be opened. The class rule (IsJoystickClass) is
// always applied; AnyJoystick only lifts the VID/PID rule.
type Filter struct {
	IDs         map[string]bool // upper-case ED ids
	AnyJoystick bool
}

// NewFilter builds a filter for the given (already normalised) ids.
func NewFilter(ids []string, anyJoystick bool) Filter {
	f := Filter{IDs: map[string]bool{}, AnyJoystick: anyJoystick}
	for _, id := range ids {
		f.IDs[strings.ToUpper(id)] = true
	}
	return f
}

// AllowsID reports whether the VID/PID rule passes.
func (f Filter) AllowsID(vid, pid uint16) bool {
	return f.AnyJoystick || f.IDs[DeviceID(vid, pid)]
}

// Allows reports whether a collection may be opened for reading: both rules must pass.
func (f Filter) Allows(vid, pid, usagePage, usage uint16) bool {
	return IsJoystickClass(usagePage, usage) && f.AllowsID(vid, pid)
}
