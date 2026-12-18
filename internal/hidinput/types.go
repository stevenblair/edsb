// Package hidinput captures live input from joystick-class HID devices (HOTAS sticks and
// throttles) so the UI can show which physical controls the user is operating.
//
// The DTOs in this file mirror frontend/src/lib/input/types.ts exactly; keep the two in sync.
//
// Safety rules enforced here, whatever the caller passes in:
//   - Only HID top-level collections whose usage is Generic Desktop Joystick (0x01/0x04),
//     Game Pad (0x01/0x05) or Multi-axis Controller (0x01/0x08) are ever opened for reading,
//     and only when their VID/PID was asked for (see Filter). Keyboards, mice and every other
//     device class are refused.
//   - Devices are opened read-only with shared access; nothing is ever written to them and no
//     feature or output reports are used. Input is never logged.
//
// Mapping rules (what the UI sees, matching how DirectInput presents the device to the game):
//   - Buttons: Button page (0x09) usage N pressed => button N ("Joy_N").
//   - Axes: Generic Desktop X/Y/Z/Rx/Ry/Rz (0x30..0x35) => Joy_XAxis .. Joy_RZAxis. The first
//     occurrence of each wins; later duplicates are ignored.
//   - Sliders: Slider (0x36), Dial (0x37) and Wheel (0x38) are all "sliders" to DirectInput,
//     which fills its two slider slots in the order the controls appear in the report
//     descriptor. So the first of them (in descriptor order, across merged collections in
//     collection order) => Joy_UAxis, the second => Joy_VAxis, any further ones are ignored.
//   - Axis values are normalised to -1..1 across the logical range (signed ranges are
//     sign-extended from the field's bit size; a Logical Maximum that is below the minimum
//     because the descriptor encoded an unsigned value in a signed item is reinterpreted as
//     unsigned, as Windows does).
//   - Hat: the first Hat switch (0x39) is POV 1. Its value relative to Logical Minimum is
//     0=Up, 1=Up+Right, 2=Right, ... 7=Left+Up for an 8-position hat (0=Up..3=Left for a
//     4-position hat; wider ranges are treated as angles). Out-of-range (null) = centred.
//   - A device exposing several joystick-class collections is merged into one snapshot.
package hidinput

// Wails event names (frontend/src/lib/input/types.ts INPUT_EVENT_STATE / INPUT_EVENT_STATUS).
const (
	EventState  = "input:state"
	EventStatus = "input:status"
)

// Hat directions as ED names them.
const (
	PovUp    = "Up"
	PovRight = "Right"
	PovDown  = "Down"
	PovLeft  = "Left"
)

// Snapshot is the complete current state of one device (InputSnapshot).
type Snapshot struct {
	// ED device id: upper-case VID+PID hex, e.g. "231D0200".
	Device string `json:"device"`
	// Pressed buttons as 1-based DirectInput numbers, ascending. Never nil.
	Buttons []int `json:"buttons"`
	// Axis positions keyed by ED axis key, normalised to -1..1. Axes appear once the device
	// has reported them. Never nil.
	Axes map[string]float64 `json:"axes"`
	// Pressed directions of POV hat 1. Never nil.
	Pov []string `json:"pov"`
	// Milliseconds, monotonic within this backend.
	T float64 `json:"t"`
}

// DeviceInfo describes one device (InputDeviceInfo).
type DeviceInfo struct {
	Device    string   `json:"device"`
	Name      string   `json:"name"`
	Connected bool     `json:"connected"`
	Buttons   int      `json:"buttons"`
	Axes      []string `json:"axes"`
	HasPov    bool     `json:"hasPov"`
}

// Status is the capture status (InputStatus).
type Status struct {
	Kind      string       `json:"kind"`
	Supported bool         `json:"supported"`
	Running   bool         `json:"running"`
	Devices   []DeviceInfo `json:"devices"`
	Note      string       `json:"note"`
}

// EmitFunc delivers a Wails event (EventState with a Snapshot, EventStatus with a Status).
type EmitFunc func(event string, payload any)

// sameState reports whether two snapshots hold the same input state (T is ignored).
func sameState(a, b *Snapshot) bool {
	if a == nil || b == nil {
		return a == b
	}
	if a.Device != b.Device || len(a.Buttons) != len(b.Buttons) || len(a.Pov) != len(b.Pov) || len(a.Axes) != len(b.Axes) {
		return false
	}
	for i := range a.Buttons {
		if a.Buttons[i] != b.Buttons[i] {
			return false
		}
	}
	for i := range a.Pov {
		if a.Pov[i] != b.Pov[i] {
			return false
		}
	}
	for k, v := range a.Axes {
		if w, ok := b.Axes[k]; !ok || w != v {
			return false
		}
	}
	return true
}

func emptySnapshot(id string, t float64) Snapshot {
	return Snapshot{Device: id, Buttons: []int{}, Axes: map[string]float64{}, Pov: []string{}, T: t}
}
