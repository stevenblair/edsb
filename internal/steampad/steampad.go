// Package steampad reads Valve's Steam Controller (2026) directly, so the app sees it without
// Steam running. Outside a game started from Steam, Windows shows the controller (and its wireless
// receiver) only as a mouse, a keyboard and a vendor-defined HID collection: no game controller.
// The controller's state arrives on that vendor collection, in the format SDL's driver reads
// (SDL: src/joystick/hidapi/SDL_hidapi_steam_triton.c and steam/controller_structs.h, zlib
// licence, Valve Corporation).
//
// Safety rules enforced here:
//   - Only Valve's vendor id (28DE) with the Steam Controller (2026) product ids is considered,
//     and of those only vendor-defined collections (usage page FF00 and up): the controller's
//     keyboard and mouse collections are never opened.
//   - Collections are opened read-only with shared access. Nothing is ever written to the
//     controller (its "lizard mode", the mouse and keyboard it emulates, is left as it is), and
//     input is never logged.
//
// The state is handed to the frontend as a standard-layout gamepad (the Gamepad API's order),
// so the same reader that serves an Xbox pad serves this one (frontend/src/lib/input/pad.ts).
package steampad

import (
	"encoding/binary"
	"fmt"
)

// Valve's USB vendor id and the Steam Controller (2026) product ids (SDL usb_ids.h).
const (
	VendorValve  = 0x28DE
	PIDWired     = 0x1302 // USB cable
	PIDBLE       = 0x1303 // Bluetooth
	PIDProteus   = 0x1304 // wireless receiver ("puck")
	PIDNereid    = 0x1305 // wireless receiver, another model
	vendorPageLo = 0xFF00
)

// ProductIDs are the product ids read.
var ProductIDs = []uint16{PIDWired, PIDBLE, PIDProteus, PIDNereid}

// Input report ids (SDL controller_structs.h ETritonReportIDTypes).
const (
	idState          = 0x42
	idStateBLE       = 0x45
	idWirelessX      = 0x46
	idStateTimestamp = 0x47
	idWireless       = 0x79
)

// Wireless status values (ETritonWirelessState).
const (
	wirelessDisconnect = 1
	wirelessConnect    = 2
)

// Button bits of the state report (SDL TritonButtons).
const (
	btnA         = 0x00000001
	btnB         = 0x00000002
	btnX         = 0x00000004
	btnY         = 0x00000008
	btnQAM       = 0x00000010
	btnR3        = 0x00000020
	btnView      = 0x00000040 // SDL sends this as Start: the right-hand ("menu") button
	btnR4        = 0x00000080
	btnR5        = 0x00000100
	btnR         = 0x00000200
	btnDPadDown  = 0x00000400
	btnDPadRight = 0x00000800
	btnDPadLeft  = 0x00001000
	btnDPadUp    = 0x00002000
	btnMenu      = 0x00004000 // SDL sends this as Back: the left-hand ("view") button
	btnL3        = 0x00008000
	btnSteam     = 0x00010000
	btnL4        = 0x00020000
	btnL5        = 0x00040000
	btnL         = 0x00080000
)

// StandardButtons is the Gamepad API's standard layout, by index, as bits of the state report,
// then the grip buttons (17 to 20: L4, L5, R4, R5) and the Quick Access button (21, which only
// the 3D model shows); the frontend names them (input/pad.ts).
// Indexes 6 and 7 (the triggers) carry their analogue values instead.
var StandardButtons = [22]uint32{
	0:  btnA,
	1:  btnB,
	2:  btnX,
	3:  btnY,
	4:  btnL,
	5:  btnR,
	8:  btnMenu, // Back (View)
	9:  btnView, // Start (Menu)
	10: btnL3,
	11: btnR3,
	12: btnDPadUp,
	13: btnDPadDown,
	14: btnDPadLeft,
	15: btnDPadRight,
	16: btnSteam,
	17: btnL4,
	18: btnL5,
	19: btnR4,
	20: btnR5,
	21: btnQAM,
}

// Button is one entry of Pad.Buttons.
type Button struct {
	Pressed bool    `json:"pressed"`
	Value   float64 `json:"value"`
}

// Pad is the controller's state as the Gamepad API would give it ("standard" mapping): stick Y
// axes have down as +1, triggers are buttons 6 and 7 with values 0..1. It mirrors the PadLike
// interface in frontend/src/lib/input/pad.ts.
type Pad struct {
	ID        string    `json:"id"`
	Mapping   string    `json:"mapping"`
	Connected bool      `json:"connected"`
	Buttons   []Button  `json:"buttons"`
	Axes      []float64 `json:"axes"`
	// Motion: the controller's motion sensor, when it reports one (it does on its own, unasked).
	Motion *Motion `json:"motion,omitempty"`
}

// Motion is one reading of the controller's motion sensor, in the controller's own frame: x to
// the right, y forward (away from the player, towards the triggers), z up out of its face. Accel
// is in g (lying still and flat it reads 0, 0, +1); Gyro is the turn rate in degrees per second,
// positive anticlockwise about each axis (right-hand rule). The frontend turns it into a tilt
// (frontend/src/lib/input/tilt.ts).
type Motion struct {
	Accel [3]float64 `json:"accel"`
	Gyro  [3]float64 `json:"gyro"`
}

// State is one decoded state report.
type State struct {
	Buttons            uint32
	LTrigger, RTrigger int16
	LX, LY, RX, RY     int16
	// HasIMU: the report carried motion readings (raw: accel 16384 = 1 g, gyro 32768 = 2000 deg/s).
	HasIMU                 bool
	AccelX, AccelY, AccelZ int16
	GyroX, GyroY, GyroZ    int16
}

// Decoded is what one input report says.
type Decoded struct {
	// HasState: a state report (State is filled in).
	HasState bool
	State    State
	// Wireless: a wireless receiver's report that the controller connected (true) or went away (false).
	Wireless *bool
}

// Decode reads one input report (report id first). Unknown or short reports decode to nothing.
func Decode(r []byte) Decoded {
	if len(r) < 2 {
		return Decoded{}
	}
	switch r[0] {
	case idState, idStateBLE, idStateTimestamp:
		// seq (1), buttons (u32), triggers (2 x i16), sticks (4 x i16), little-endian, packed;
		// then the trackpads and the motion sensor (SDL TritonMTUNoQuat_t; the timestamped report
		// moves the pads by two bytes and shortens the sensor's timestamp by two, so its readings
		// land at the same place): accel x, y, z at 34, gyro x, y, z at 40.
		if len(r) < 18 {
			return Decoded{}
		}
		i16 := func(o int) int16 { return int16(binary.LittleEndian.Uint16(r[o:])) }
		st := State{
			Buttons:  binary.LittleEndian.Uint32(r[2:]),
			LTrigger: i16(6),
			RTrigger: i16(8),
			LX:       i16(10),
			LY:       i16(12),
			RX:       i16(14),
			RY:       i16(16),
		}
		if len(r) >= 46 {
			st.AccelX, st.AccelY, st.AccelZ = i16(34), i16(36), i16(38)
			st.GyroX, st.GyroY, st.GyroZ = i16(40), i16(42), i16(44)
			// All zero: the sensor is off (a still controller always feels gravity).
			st.HasIMU = st.AccelX != 0 || st.AccelY != 0 || st.AccelZ != 0
		}
		return Decoded{HasState: true, State: st}
	case idWireless, idWirelessX:
		switch r[1] {
		case wirelessConnect:
			on := true
			return Decoded{Wireless: &on}
		case wirelessDisconnect:
			off := false
			return Decoded{Wireless: &off}
		}
	}
	return Decoded{}
}

func clamp(v, lo, hi float64) float64 {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

// round3 keeps values to three places, so tiny jitter does not read as change.
func round3(v float64) float64 {
	if v < 0 {
		return -float64(int64(-v*1000+0.5)) / 1000
	}
	return float64(int64(v*1000+0.5)) / 1000
}

// ToPad gives a state in the Gamepad API's standard layout. The controller reports a stick pushed
// up as positive Y (SDL turns it over for its own convention, down positive, as the Gamepad API
// has it too); triggers run 0..32767.
func ToPad(s State, name string) Pad {
	axis := func(v int16) float64 { return round3(clamp(float64(v)/32767, -1, 1)) }
	trig := func(v int16) float64 { return round3(clamp(float64(v)/32767, 0, 1)) }
	p := Pad{ID: name, Mapping: "standard", Connected: true, Buttons: make([]Button, len(StandardButtons))}
	for i, bit := range StandardButtons {
		if bit != 0 && s.Buttons&bit != 0 {
			p.Buttons[i] = Button{Pressed: true, Value: 1}
		}
	}
	lt, rt := trig(s.LTrigger), trig(s.RTrigger)
	p.Buttons[6] = Button{Pressed: lt > 0.1, Value: lt}
	p.Buttons[7] = Button{Pressed: rt > 0.1, Value: rt}
	p.Axes = []float64{axis(s.LX), -axis(s.LY), axis(s.RX), -axis(s.RY)}
	if s.HasIMU {
		p.Motion = MotionOf(s)
	}
	return p
}

// MotionOf gives a state's motion readings in g and degrees per second, rounded so that a
// controller lying still does not read as a change (accel to 0.01 g, gyro to 1 degree a second).
func MotionOf(s State) *Motion {
	g := func(v int16) float64 { return float64(int64(float64(v)/16384*100+sign(v)*0.5)) / 100 }
	dps := func(v int16) float64 { return float64(int64(float64(v)/32768*2000 + sign(v)*0.5)) }
	return &Motion{
		Accel: [3]float64{g(s.AccelX), g(s.AccelY), g(s.AccelZ)},
		Gyro:  [3]float64{dps(s.GyroX), dps(s.GyroY), dps(s.GyroZ)},
	}
}

func sign(v int16) float64 {
	if v < 0 {
		return -1
	}
	return 1
}

// Name is how the controller is named to the frontend.
func Name(pid uint16) string {
	return fmt.Sprintf("Steam Controller (Valve %04X:%04X)", VendorValve, pid)
}

// isVendorPage: a vendor-defined usage page, where the controller's state reports are.
func isVendorPage(page uint16) bool { return page >= vendorPageLo }
