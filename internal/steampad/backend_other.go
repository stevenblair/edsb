//go:build !windows

package steampad

import (
	"errors"
	"time"
)

var errUnsupported = errors.New("reading the Steam Controller directly is only supported on Windows")

// Interface is one vendor-defined collection of a Steam Controller (or of its receiver).
type Interface struct {
	Path     string
	PID      uint16
	InputLen int
}

// Interfaces finds nothing here: only the Windows build reads the controller directly.
func Interfaces() ([]Interface, error) { return nil, errUnsupported }

// ReadRaw is not available here.
func ReadRaw(string, time.Duration, func([]byte)) error { return errUnsupported }

func nativeBackend() backend {
	return backend{
		list: Interfaces,
		open: func(string) (rawSource, error) { return nil, errUnsupported },
	}
}
