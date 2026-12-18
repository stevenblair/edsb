// Package fsutil contains the low-level safe file operations used by the other packages.
package fsutil

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

// ErrInUse is returned when a target file cannot be replaced because another process holds it.
var ErrInUse = errors.New("file is in use")

// ErrNotWritable is returned when a target file is read-only, or the folder does not allow
// writing: retrying would not help, and the game is not to blame.
var ErrNotWritable = errors.New("file is read-only or not writable")

// TempPrefix marks temp files created by AtomicWriteFile; other code skips them.
const TempPrefix = ".edhotas-"

// IsTempName reports whether name is one of our temp files.
func IsTempName(name string) bool {
	return strings.HasPrefix(name, TempPrefix) && strings.HasSuffix(name, ".tmp")
}

// AtomicWriteFile writes data to a temp file next to path, fsyncs it and renames it over path.
// The bytes are written exactly as given. If path already exists its permissions are kept. A
// read-only file is not replaced (ErrNotWritable): making a file read-only is how players keep
// the game from changing their bindings, so it is respected on every system.
func AtomicWriteFile(path string, data []byte, perm fs.FileMode) error {
	dir := filepath.Dir(path)
	if fi, err := os.Lstat(path); err == nil {
		if !fi.Mode().IsRegular() {
			return fmt.Errorf("%s is not a regular file", path)
		}
		if readOnly(fi) {
			return notWritable(path)
		}
		perm = fi.Mode().Perm()
	} else if !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	f, err := os.CreateTemp(dir, TempPrefix+"*.tmp")
	if err != nil {
		if errors.Is(err, fs.ErrPermission) {
			return fmt.Errorf("%w: cannot write in the folder %s: %v", ErrNotWritable, dir, err)
		}
		return err
	}
	tmp := f.Name()
	fail := func(e error) error {
		_ = f.Close()
		_ = os.Remove(tmp)
		return e
	}
	if _, err := f.Write(data); err != nil {
		return fail(err)
	}
	if err := f.Sync(); err != nil {
		return fail(err)
	}
	if err := f.Close(); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	if runtime.GOOS != "windows" {
		_ = os.Chmod(tmp, perm)
	}
	if err := renameReplace(tmp, path); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	syncDir(dir)
	return nil
}

// readOnly reports whether a file lacks the user write bit, 0o200 (on Windows: has the
// read-only attribute).
func readOnly(fi fs.FileInfo) bool { return fi.Mode().Perm()&0o200 == 0 }

func notWritable(path string) error {
	return fmt.Errorf("%w: %s is read-only; clear its read-only attribute to let ED Sidebinder change it", ErrNotWritable, filepath.Base(path))
}

func renameReplace(src, dst string) error {
	var err error
	for i := 0; i < 8; i++ {
		if err = os.Rename(src, dst); err == nil {
			return nil
		}
		if !isLockError(err) {
			return fmt.Errorf("could not replace %s: %w", filepath.Base(dst), err)
		}
		// The file may have been made read-only since it was checked: no use retrying then.
		if fi, serr := os.Stat(dst); serr == nil && readOnly(fi) {
			return notWritable(dst)
		}
		time.Sleep(time.Duration(25*(i+1)) * time.Millisecond)
	}
	if isAccessDenied(err) {
		// Windows answers "access denied" both for a file another program holds open and for
		// one this user may not change, and the two cannot be told apart from here.
		return fmt.Errorf("%w: could not replace %s: access denied. Another program (possibly Elite Dangerous) may have it open, or the folder does not allow changes; the original is unchanged", ErrInUse, filepath.Base(dst))
	}
	return fmt.Errorf("%w: could not replace %s because another program (possibly Elite Dangerous) has it open; the original is unchanged", ErrInUse, filepath.Base(dst))
}

// CheckWritable reports, without changing anything, whether AtomicWriteFile could replace path
// now: nil when it could (or path does not exist), ErrNotWritable when the file is read-only,
// ErrInUse when another program holds it open so that it cannot be written. It is a check at one
// moment, used to find trouble before a series of writes begins; the writes still check.
func CheckWritable(path string) error {
	fi, err := os.Lstat(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if !fi.Mode().IsRegular() {
		return fmt.Errorf("%s is not a regular file", path)
	}
	if readOnly(fi) {
		return notWritable(path)
	}
	f, err := os.OpenFile(path, os.O_WRONLY, 0)
	if err != nil {
		if isLockError(err) && !isAccessDenied(err) {
			return fmt.Errorf("%w: %s is open in another program (possibly Elite Dangerous)", ErrInUse, filepath.Base(path))
		}
		if errors.Is(err, fs.ErrPermission) {
			return fmt.Errorf("%w: %s: %v", ErrNotWritable, filepath.Base(path), err)
		}
		return err
	}
	return f.Close()
}

// CopyFileExclusive copies src to a NEW file dst (fails if dst exists), fsyncs it, keeps the
// modification time, and returns the size and sha256 of the bytes copied.
func CopyFileExclusive(src, dst string) (int64, string, error) {
	in, err := os.Open(src)
	if err != nil {
		return 0, "", err
	}
	defer in.Close()
	fi, err := in.Stat()
	if err != nil {
		return 0, "", err
	}
	out, err := os.OpenFile(dst, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return 0, "", err
	}
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(out, h), in)
	if err == nil {
		err = out.Sync()
	}
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return 0, "", err
	}
	_ = os.Chtimes(dst, fi.ModTime(), fi.ModTime())
	return n, hex.EncodeToString(h.Sum(nil)), nil
}

// HashFile returns the size and sha256 of a file.
func HashFile(path string) (int64, string, error) {
	f, err := os.Open(path)
	if err != nil {
		return 0, "", err
	}
	defer f.Close()
	h := sha256.New()
	n, err := io.Copy(h, f)
	if err != nil {
		return 0, "", err
	}
	return n, hex.EncodeToString(h.Sum(nil)), nil
}

// Within reports whether target is base or lies inside base. Both must be absolute.
// Comparison is case-insensitive on Windows and macOS (their default file systems are).
func Within(base, target string) bool {
	base = filepath.Clean(base)
	target = filepath.Clean(target)
	if runtime.GOOS == "windows" || runtime.GOOS == "darwin" {
		base = strings.ToLower(base)
		target = strings.ToLower(target)
	}
	rel, err := filepath.Rel(base, target)
	if err != nil {
		return false
	}
	return rel == "." || (rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) && !filepath.IsAbs(rel))
}
