//go:build !windows

package hidinput

import "errors"

// Native capture is implemented for Windows only. Linux (hidraw/evdev) would need device
// permissions that vary by distribution and could not be verified without hardware.
type stubBackend struct{}

func nativeBackend() backend { return stubBackend{} }

func (stubBackend) supported() (bool, string) { return false, UnsupportedNote }

func (stubBackend) enumerate() ([]Candidate, error) { return nil, nil }

func listInterfaces() ([]InterfaceInfo, error) { return nil, errors.New(UnsupportedNote) }

func (stubBackend) open(Candidate) (source, error) { return nil, errors.New(UnsupportedNote) }
