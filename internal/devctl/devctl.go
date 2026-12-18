// Package devctl is the gate between the app and the reports it may send TO the HOTAS: lights
// and vibration. The reports themselves are built in the frontend (shared with the website);
// this package checks every one of them against what is known to be safe before it goes out, so
// a bug elsewhere can never send a device something else (firmware and configuration commands
// travel over the same pipes).
//
// What is allowed, and where it comes from:
//
//	VKB Gladiator EVO (231D:0200): feature report 0x59, 129 bytes, starting 59 A5 0A: the "set
//	  LEDs" command VKBDevCfg itself uses (documented by the pyvkb project). It only changes what
//	  the LEDs show until the stick is next powered; nothing is stored on the stick. Every field
//	  is checked: the checksum, the LED ids, the modes, and the filler entry the command ends
//	  with (frontend/src/lib/devctl/vkb.ts builds it).
//	WinWing Orion 2 + F-15EX (4098:BD64): output report 0x02, 14 bytes, 02 <a> <b> 00 00 03 49
//	  <n> <value> 00..: lights (60 BE: n = 0 backlight, 1 A/A, 2 A/G) and the two handle motors
//	  (01 BF left, 02 BF right, n = 0). These are the reports the Linux kernel's hid-winwing
//	  driver sends, with one difference found on the author's unit: that driver addresses the
//	  right handle as 03 BF, which the F-15EX right handle ignores; it answers to 02 BF.
package devctl

import (
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"sync"

	"ed-hotas/internal/hidinput"
)

const (
	VKBStick        = "231D0200"
	WinWingThrottle = "4098BD64"

	vkbLEDReportID  = 0x59
	vkbLEDReportLen = 129
	// Most LED entries one command may carry: the stick's three LEDs and the filler entry the
	// command needs at the end.
	vkbMaxLEDs = 4
	// The entry the command ends with, for an LED that does not exist (its mode is not taken).
	vkbFillerLED = 99
	// Highest colour mode and LED mode the stick knows (vkb.ts VkbColorMode, VkbLedMode).
	vkbMaxMode = 4

	winwingReportLen = 14
)

// Kinds of report.
const (
	KindFeature = "feature"
	KindOutput  = "output"
)

// Check reports whether `data` (report id first) is a report this app may send to `device`.
func Check(device, kind string, data []byte) error {
	switch strings.ToUpper(device) {
	case VKBStick:
		if kind != KindFeature {
			return errors.New("the stick only takes its LED feature report")
		}
		if len(data) != vkbLEDReportLen {
			return fmt.Errorf("stick LED report must be %d bytes, got %d", vkbLEDReportLen, len(data))
		}
		return checkVKBLEDs(data)
	case WinWingThrottle:
		if kind != KindOutput {
			return errors.New("the throttle only takes its light and vibration output reports")
		}
		if len(data) != winwingReportLen {
			return fmt.Errorf("throttle report must be %d bytes, got %d", winwingReportLen, len(data))
		}
		if data[0] != 0x02 || data[3] != 0 || data[4] != 0 || data[5] != 0x03 || data[6] != 0x49 {
			return errors.New("not a throttle light or vibration report")
		}
		for _, b := range data[9:] {
			if b != 0 {
				return errors.New("throttle report has unexpected trailing data")
			}
		}
		switch {
		case data[1] == 0x60 && data[2] == 0xBE: // lights
			if data[7] > 2 {
				return fmt.Errorf("unknown throttle light %d", data[7])
			}
			if data[7] != 0 && data[8] > 1 {
				return errors.New("the A/A and A/G lights are on or off only")
			}
		case (data[1] == 0x01 || data[1] == 0x02) && data[2] == 0xBF: // handle motors: left, right
			if data[7] != 0 {
				return errors.New("not a throttle vibration report")
			}
		default:
			return errors.New("not a throttle light or vibration report")
		}
		return nil
	}
	return fmt.Errorf("device %s is not one this app controls", device)
}

// vkbLEDs are the stick's LEDs a command may set: base, grip head (RGB), and by the A1 hat.
var vkbLEDs = map[byte]bool{0: true, 10: true, 11: true}

// checkVKBLEDs checks a 129-byte stick LED report: 59 A5 0A, the checksum (low byte first),
// two nonce bytes, the number of entries, then four bytes per entry (id, then 24 bits: colour
// mode, LED mode and the two colours, low byte first), the last entry being the filler, then
// zeros. The checksum covers the nonce, the count and three bytes per entry.
func checkVKBLEDs(data []byte) error {
	if data[0] != vkbLEDReportID || data[1] != 0xA5 || data[2] != 0x0A {
		return errors.New("not the stick's set-LEDs command")
	}
	n := int(data[7])
	if n < 1 || n > vkbMaxLEDs {
		return fmt.Errorf("stick LED report has %d entries, 1 to %d allowed", n, vkbMaxLEDs)
	}
	for _, b := range data[8+4*n:] {
		if b != 0 {
			return errors.New("stick LED report has data after its LED entries")
		}
	}
	seen := map[byte]bool{}
	for k := 0; k < n; k++ {
		e := data[8+4*k : 12+4*k]
		if k == n-1 {
			if e[0] != vkbFillerLED || e[1] != 0 || e[2] != 0 || e[3] != 0 {
				return errors.New("stick LED report does not end with the filler entry")
			}
			break
		}
		if !vkbLEDs[e[0]] {
			return fmt.Errorf("stick LED report names unknown LED %d", e[0])
		}
		if seen[e[0]] {
			return fmt.Errorf("stick LED report names LED %d twice", e[0])
		}
		seen[e[0]] = true
		v := uint32(e[1]) | uint32(e[2])<<8 | uint32(e[3])<<16
		if colorMode, ledMode := v>>21&7, v>>18&7; colorMode > vkbMaxMode || ledMode > vkbMaxMode {
			return fmt.Errorf("stick LED %d has an unknown mode", e[0])
		}
	}
	crc := vkbCRC16(data[5 : 5+3*(n+1)])
	if data[3] != byte(crc) || data[4] != byte(crc>>8) {
		return errors.New("stick LED report has a wrong checksum")
	}
	return nil
}

// vkbCRC16 is the checksum the stick expects: CRC-16 with the reflected polynomial 0xA001,
// starting at 0xFFFF (CRC-16/MODBUS), as vkb.ts crc16.
func vkbCRC16(b []byte) uint16 {
	crc := uint16(0xFFFF)
	for _, x := range b {
		crc ^= uint16(x)
		for k := 0; k < 8; k++ {
			if crc&1 != 0 {
				crc = crc>>1 ^ 0xA001
			} else {
				crc >>= 1
			}
		}
	}
	return crc
}

// ErrNotConnected means the device (or the interface that takes these reports) was not found.
var ErrNotConnected = errors.New("device not connected")

// path finds the HID interface of `device` that takes its control reports.
func path(device string) (string, error) {
	vid, pid, err := hidinput.ParseDeviceID(device)
	if err != nil {
		return "", err
	}
	ifs, err := hidinput.ListControlInterfaces(vid, pid)
	if err != nil {
		return "", err
	}
	for _, i := range ifs {
		switch strings.ToUpper(device) {
		case VKBStick:
			if i.FeatureLen == vkbLEDReportLen {
				return i.Path, nil
			}
		case WinWingThrottle:
			if i.OutputLen == winwingReportLen {
				return i.Path, nil
			}
		}
	}
	return "", ErrNotConnected
}

// Connected reports whether the device is present with the interface its controls need.
func Connected(device string) bool {
	_, err := path(device)
	return err == nil
}

// ioMu puts the reports to the devices in one line. The app's calls run concurrently, so without
// it two light settings, or a motor start and its stop, could reach a device interleaved or in
// the wrong order.
var ioMu sync.Mutex

// motorsUsed is set once a handle motor has been told to run, so StopMotors knows whether there
// is anything to stop. Guarded by ioMu.
var motorsUsed bool

// Send checks a report (hex, report id first) and sends it.
func Send(device, kind, hexData string) error {
	data, err := hex.DecodeString(hexData)
	if err != nil {
		return fmt.Errorf("bad report data: %w", err)
	}
	if err := Check(device, kind, data); err != nil {
		return err
	}
	ioMu.Lock()
	defer ioMu.Unlock()
	return send(device, kind, data)
}

// send sends a report that has passed Check. The caller holds ioMu.
func send(device, kind string, data []byte) error {
	p, err := path(device)
	if err != nil {
		return err
	}
	if kind == KindFeature {
		return hidinput.SetFeature(p, data)
	}
	if isMotorReport(data) && data[8] != 0 {
		motorsUsed = true
	}
	return hidinput.WriteOutput(p, data)
}

// isMotorReport reports whether a checked throttle report is a handle motor one.
func isMotorReport(data []byte) bool {
	return len(data) == winwingReportLen && data[0] == 0x02 && data[2] == 0xBF
}

// MotorOffReports are the reports that stop the throttle's left and right handle motors (as
// winwing.ts motorReport builds them with strength 0).
func MotorOffReports() [][]byte {
	return [][]byte{
		{0x02, 0x01, 0xBF, 0, 0, 0x03, 0x49, 0, 0, 0, 0, 0, 0, 0},
		{0x02, 0x02, 0xBF, 0, 0, 0x03, 0x49, 0, 0, 0, 0, 0, 0, 0},
	}
}

// StopMotors stops both handle motors of the throttle, if one was told to run since the app
// started (a vibration test cut short by closing the window would otherwise keep buzzing). It
// does nothing, and looks for no device, when no motor was ever started.
func StopMotors() error {
	ioMu.Lock()
	defer ioMu.Unlock()
	if !motorsUsed {
		return nil
	}
	var first error
	for _, r := range MotorOffReports() {
		if err := Check(WinWingThrottle, KindOutput, r); err != nil {
			return err
		}
		if err := send(WinWingThrottle, KindOutput, r); err != nil && first == nil {
			first = err
		}
	}
	if first == nil {
		motorsUsed = false
	}
	return first
}

// ReadLEDs returns the stick's LED feature report as hex (what was last set from outside; all
// zero after the report id when nothing has been).
func ReadLEDs(device string) (string, error) {
	if strings.ToUpper(device) != VKBStick {
		return "", fmt.Errorf("device %s has no LED report to read", device)
	}
	ioMu.Lock()
	defer ioMu.Unlock()
	p, err := path(device)
	if err != nil {
		return "", err
	}
	buf := make([]byte, vkbLEDReportLen)
	buf[0] = vkbLEDReportID
	if err := hidinput.GetFeature(p, buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}
