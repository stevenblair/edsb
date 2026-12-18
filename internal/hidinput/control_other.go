//go:build !windows

package hidinput

import "errors"

func listControlInterfaces(uint16, uint16) ([]ControlInterface, error) {
	return nil, errors.New(UnsupportedNote)
}

func getFeature(string, []byte) error  { return errors.New(UnsupportedNote) }
func setFeature(string, []byte) error  { return errors.New(UnsupportedNote) }
func writeOutput(string, []byte) error { return errors.New(UnsupportedNote) }
