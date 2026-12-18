//go:build !windows

package fsutil

import (
	"errors"
	"os"
	"syscall"
)

func isLockError(err error) bool {
	return errors.Is(err, syscall.EBUSY) || errors.Is(err, syscall.ETXTBSY)
}

func isAccessDenied(error) bool { return false }

// syncDir fsyncs a directory so a rename is durable (best effort).
func syncDir(dir string) {
	if d, err := os.Open(dir); err == nil {
		_ = d.Sync()
		_ = d.Close()
	}
}
