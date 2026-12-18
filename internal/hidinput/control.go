package hidinput

// ControlInterface is one HID interface of a device, with the sizes of the reports it takes.
// A device usually has several: the joystick itself and vendor interfaces for configuration.
type ControlInterface struct {
	Path       string
	VID, PID   uint16
	UsagePage  uint16
	Usage      uint16
	InputLen   int
	OutputLen  int
	FeatureLen int
	Product    string
}

// ListControlInterfaces lists the HID interfaces of one device (by USB vendor and product id)
// with their report sizes. Read-only: it opens them without read or write access.
func ListControlInterfaces(vid, pid uint16) ([]ControlInterface, error) {
	return listControlInterfaces(vid, pid)
}

// GetFeature reads a feature report. buf[0] must hold the report id; buf is filled in place.
func GetFeature(path string, buf []byte) error { return getFeature(path, buf) }

// SetFeature sends a feature report. buf[0] is the report id.
func SetFeature(path string, buf []byte) error { return setFeature(path, buf) }

// WriteOutput sends an output report. buf[0] is the report id.
func WriteOutput(path string, buf []byte) error { return writeOutput(path, buf) }
