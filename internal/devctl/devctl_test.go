package devctl

import (
	"encoding/hex"
	"strings"
	"testing"
)

// Reports built by frontend/src/lib/devctl/vkb.ts buildLedReport (the first 24 bytes; the rest
// is zero): LED 10 steady red with nonce 12 34 (the frontend test's example); all three LEDs
// with nonce AB CD; and no LED at all (the filler entry only).
var frontendLEDReports = []string{
	"59a50a232c1234020a070004630000000000000000000000",
	"59a50a7ec8abcd0400f80f8c0bd158530aff010863000000",
	"59a50af1f900000163000000000000000000000000000000",
}

func fromHex(t *testing.T, h string) []byte {
	t.Helper()
	b, err := hex.DecodeString(h)
	if err != nil {
		t.Fatal(err)
	}
	out := make([]byte, 129)
	copy(out, b)
	return out
}

// vkbReport builds a stick LED report as vkb.ts does: n LEDs (ids from 0, 10, 11), steady,
// then the filler entry, with the checksum.
func vkbReport(n int) []byte {
	b := make([]byte, 129)
	copy(b, []byte{0x59, 0xA5, 0x0A})
	b[5], b[6] = 0x42, 0x17
	ids := []byte{0, 10, 11, 12, 13}
	for k := 0; k < n; k++ {
		copy(b[8+4*k:], []byte{ids[k], 0x07, 0x00, 0x04})
	}
	b[7] = byte(n + 1)
	copy(b[8+4*n:], []byte{99, 0, 0, 0})
	return withCRC(b)
}

func withCRC(b []byte) []byte {
	n := int(b[7])
	crc := vkbCRC16(b[5 : 5+3*(n+1)])
	b[3], b[4] = byte(crc), byte(crc>>8)
	return b
}

func TestVKBChecksum(t *testing.T) {
	if got := vkbCRC16([]byte("123456789")); got != 0x4B37 {
		t.Fatalf("CRC-16/MODBUS of 123456789 = %04X, want 4B37", got)
	}
	for _, h := range frontendLEDReports {
		if err := Check(VKBStick, KindFeature, fromHex(t, h)); err != nil {
			t.Errorf("frontend report %s refused: %v", h[:24], err)
		}
	}
}

func winwing(a, b, n, v byte) []byte {
	return []byte{0x02, a, b, 0, 0, 0x03, 0x49, n, v, 0, 0, 0, 0, 0}
}

func TestCheckAllowsOnlyKnownReports(t *testing.T) {
	ok := []struct {
		name, device, kind string
		data               []byte
	}{
		{"stick LEDs", VKBStick, KindFeature, vkbReport(3)},
		{"stick LEDs, none", VKBStick, KindFeature, vkbReport(0)},
		{"stick id in lower case", "231d0200", KindFeature, vkbReport(1)},
		{"backlight", WinWingThrottle, KindOutput, winwing(0x60, 0xBE, 0, 255)},
		{"A/A on", WinWingThrottle, KindOutput, winwing(0x60, 0xBE, 1, 1)},
		{"A/G off", WinWingThrottle, KindOutput, winwing(0x60, 0xBE, 2, 0)},
		{"left motor", WinWingThrottle, KindOutput, winwing(0x01, 0xBF, 0, 200)},
		{"right motor off", WinWingThrottle, KindOutput, winwing(0x02, 0xBF, 0, 0)},
	}
	for _, c := range ok {
		if err := Check(c.device, c.kind, c.data); err != nil {
			t.Errorf("%s: refused: %v", c.name, err)
		}
	}

	mut := func(b []byte, i int, v byte) []byte {
		c := append([]byte(nil), b...)
		c[i] = v
		return c
	}
	bad := []struct {
		name, device, kind string
		data               []byte
	}{
		{"unknown device", "046DC215", KindOutput, winwing(0x60, 0xBE, 0, 1)},
		{"stick: an output report", VKBStick, KindOutput, vkbReport(1)},
		{"stick: wrong length", VKBStick, KindFeature, vkbReport(1)[:64]},
		{"stick: another command under the same report id", VKBStick, KindFeature, mut(vkbReport(1), 2, 0x0B)},
		{"stick: another report id", VKBStick, KindFeature, mut(vkbReport(1), 0, 0x58)},
		{"stick: too many LEDs", VKBStick, KindFeature, vkbReport(4)},
		{"stick: data past the LED entries", VKBStick, KindFeature, mut(vkbReport(1), 100, 1)},
		{"stick: no entries", VKBStick, KindFeature, withCRC(mut(vkbReport(0), 7, 0))},
		{"stick: wrong checksum", VKBStick, KindFeature, mut(vkbReport(1), 3, vkbReport(1)[3]^1)},
		{"stick: checksum's high byte", VKBStick, KindFeature, mut(vkbReport(1), 4, vkbReport(1)[4]^0x80)},
		{"stick: a nonce byte changed after the checksum", VKBStick, KindFeature, mut(vkbReport(1), 5, 0)},
		{"stick: an unknown LED", VKBStick, KindFeature, withCRC(mut(vkbReport(1), 8, 5))},
		{"stick: one LED twice", VKBStick, KindFeature, withCRC(mut(vkbReport(2), 12, 0))},
		{"stick: colour mode 5", VKBStick, KindFeature, withCRC(mut(vkbReport(1), 11, 5<<5))},
		{"stick: LED mode 7", VKBStick, KindFeature, withCRC(mut(vkbReport(1), 11, 7<<2))},
		{"stick: no filler at the end", VKBStick, KindFeature, withCRC(mut(vkbReport(1), 12, 11))},
		{"stick: a filler that carries a mode", VKBStick, KindFeature, withCRC(mut(vkbReport(1), 15, 1))},
		{"throttle: a feature report", WinWingThrottle, KindFeature, winwing(0x60, 0xBE, 0, 1)},
		{"throttle: wrong length", WinWingThrottle, KindOutput, winwing(0x60, 0xBE, 0, 1)[:13]},
		{"throttle: another report id", WinWingThrottle, KindOutput, mut(winwing(0x60, 0xBE, 0, 1), 0, 0x03)},
		{"throttle: another command", WinWingThrottle, KindOutput, mut(winwing(0x60, 0xBE, 0, 1), 6, 0x4A)},
		{"throttle: unknown target", WinWingThrottle, KindOutput, winwing(0x61, 0xBE, 0, 1)},
		{"throttle: unknown light", WinWingThrottle, KindOutput, winwing(0x60, 0xBE, 3, 1)},
		{"throttle: A/A brighter than on", WinWingThrottle, KindOutput, winwing(0x60, 0xBE, 1, 2)},
		{"throttle: a motor's second output", WinWingThrottle, KindOutput, winwing(0x01, 0xBF, 1, 9)},
		{"throttle: a handle address that is not a motor here", WinWingThrottle, KindOutput, winwing(0x03, 0xBF, 0, 9)},
		{"throttle: handle address zero", WinWingThrottle, KindOutput, winwing(0x00, 0xBF, 0, 9)},
		{"throttle: a motor command to the base", WinWingThrottle, KindOutput, winwing(0x60, 0xBF, 0, 9)},
		{"throttle: trailing data", WinWingThrottle, KindOutput, mut(winwing(0x60, 0xBE, 0, 1), 12, 7)},
	}
	for _, c := range bad {
		if err := Check(c.device, c.kind, c.data); err == nil {
			t.Errorf("%s: allowed, should be refused", c.name)
		}
	}
}

func TestSendRefusesBeforeTouchingAnyDevice(t *testing.T) {
	// Not hex, and a report the gate refuses: both fail without a device being looked for.
	if err := Send(WinWingThrottle, KindOutput, "zz"); err == nil || !strings.Contains(err.Error(), "bad report data") {
		t.Errorf("non-hex data: %v", err)
	}
	if err := Send(WinWingThrottle, KindOutput, "02ffff0000034900ff0000000000"); err == nil || strings.Contains(err.Error(), "connected") {
		t.Errorf("refused report reached the device lookup: %v", err)
	}
	if _, err := ReadLEDs(WinWingThrottle); err == nil {
		t.Error("the throttle has no LED report to read")
	}
}

func TestMotorOffReportsPassTheGate(t *testing.T) {
	r := MotorOffReports()
	if len(r) != 2 || r[0][1] != 0x01 || r[1][1] != 0x02 {
		t.Fatalf("want the left (01) and right (02) handles, got %x", r)
	}
	for _, d := range r {
		if err := Check(WinWingThrottle, KindOutput, d); err != nil {
			t.Errorf("%x refused: %v", d, err)
		}
		if !isMotorReport(d) || d[8] != 0 {
			t.Errorf("%x is not a motor-off report", d)
		}
	}
	// With no motor ever started, stopping looks for no device at all.
	if err := StopMotors(); err != nil {
		t.Errorf("StopMotors with no motor started: %v", err)
	}
}
