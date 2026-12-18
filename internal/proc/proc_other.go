//go:build !windows && !linux

package proc

const supported = false

func gameRunning() bool { return false }
