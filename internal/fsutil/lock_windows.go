//go:build windows

package fsutil

import (
	"errors"
	"syscall"
)

const (
	errorAccessDenied     syscall.Errno = 5
	errorSharingViolation syscall.Errno = 32
	errorLockViolation    syscall.Errno = 33
)

// isLockError reports whether err may mean another program holds the file, so that trying again
// shortly may work. Access denied is included: Windows gives it when replacing a file another
// program has open. A read-only file gives it too; callers check for that separately.
func isLockError(err error) bool {
	return isAccessDenied(err) || errors.Is(err, errorSharingViolation) || errors.Is(err, errorLockViolation)
}

func isAccessDenied(err error) bool { return errors.Is(err, errorAccessDenied) }

func syncDir(string) {}
