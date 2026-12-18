//go:build windows

package steampad

import (
	"sync"
	"time"

	"golang.org/x/sys/windows"

	"ed-hotas/internal/hidinput"
)

// Interface is one vendor-defined collection of a Steam Controller (or of its receiver).
type Interface struct {
	Path     string
	PID      uint16
	InputLen int
}

// Interfaces lists the vendor-defined collections of every Steam Controller (2026) and receiver
// connected. It opens nothing for reading (hidinput.ListControlInterfaces asks the HID parser
// through zero-access handles).
func Interfaces() ([]Interface, error) {
	var out []Interface
	var firstErr error
	for _, pid := range ProductIDs {
		ifs, err := hidinput.ListControlInterfaces(VendorValve, pid)
		if err != nil && firstErr == nil {
			firstErr = err
		}
		for _, c := range ifs {
			// The state report is 46 bytes with its id; a collection with shorter input reports
			// cannot carry it.
			if isVendorPage(c.UsagePage) && c.InputLen >= 18 {
				out = append(out, Interface{Path: c.Path, PID: pid, InputLen: c.InputLen})
			}
		}
	}
	return out, firstErr
}

// rawReader reads input reports from one collection, read-only. One goroutine reads; cancel
// and close may be called from others.
type rawReader struct {
	mu        sync.Mutex
	h         windows.Handle
	ev        windows.Handle
	closed    bool
	cancelled bool
	// ov and buf are the OVERLAPPED and the buffer of the pending read. The kernel writes to
	// both until the read completes, so they live on the heap: a goroutine's stack can be
	// moved while it waits.
	ov  *windows.Overlapped
	buf []byte
}

// openRaw opens a collection for reading only, shared with everything else that has it open
// (Steam, if it is running).
func openRaw(path string) (*rawReader, error) {
	p, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return nil, err
	}
	h, err := windows.CreateFile(p, windows.GENERIC_READ, windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE, nil, windows.OPEN_EXISTING, windows.FILE_FLAG_OVERLAPPED, 0)
	if err != nil {
		return nil, err
	}
	ev, err := windows.CreateEvent(nil, 1, 0, nil)
	if err != nil {
		windows.CloseHandle(h)
		return nil, err
	}
	return &rawReader{h: h, ev: ev, ov: new(windows.Overlapped)}, nil
}

// read waits for the next report (up to timeout); 0 bytes and no error on timeout.
func (r *rawReader) read(buf []byte, timeout time.Duration) (int, error) {
	r.mu.Lock()
	if r.closed || r.cancelled {
		r.mu.Unlock()
		return 0, windows.ERROR_OPERATION_ABORTED
	}
	h, ev, ov := r.h, r.ev, r.ov
	r.mu.Unlock()
	if len(r.buf) < len(buf) {
		r.buf = make([]byte, len(buf))
	}
	rbuf := r.buf[:len(buf)]
	*ov = windows.Overlapped{HEvent: ev}
	windows.ResetEvent(ev)
	var n uint32
	err := windows.ReadFile(h, rbuf, &n, ov)
	if err == windows.ERROR_IO_PENDING {
		// If cancel ran between the check above and ReadFile, cancel our own request.
		r.mu.Lock()
		if r.cancelled {
			windows.CancelIoEx(h, ov)
		}
		r.mu.Unlock()
		w, werr := windows.WaitForSingleObject(ev, uint32(timeout/time.Millisecond))
		if werr != nil {
			windows.CancelIoEx(h, ov)
			windows.GetOverlappedResult(h, ov, &n, true)
			return 0, werr
		}
		if w == uint32(windows.WAIT_TIMEOUT) {
			windows.CancelIoEx(h, ov)
			// Collect the cancelled request before the buffer is reused.
			windows.GetOverlappedResult(h, ov, &n, true)
			return 0, nil
		}
		err = windows.GetOverlappedResult(h, ov, &n, true)
	}
	if err != nil {
		return 0, err
	}
	return copy(buf, rbuf[:n]), nil
}

// cancel makes the pending read (and every later one) return at once. The handle stays open
// until close, which the caller runs once the reading goroutine has returned.
func (r *rawReader) cancel() {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.cancelled = true
	if !r.closed {
		windows.CancelIoEx(r.h, nil)
	}
}

func (r *rawReader) close() {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.closed {
		return
	}
	r.closed = true
	windows.CancelIoEx(r.h, nil)
	windows.CloseHandle(r.h)
	windows.CloseHandle(r.ev)
}

// ReadRaw reads one collection for `d`, calling `f` with every report (for the steamdump tool).
func ReadRaw(path string, d time.Duration, f func([]byte)) error {
	r, err := openRaw(path)
	if err != nil {
		return err
	}
	defer r.close()
	buf := make([]byte, 128)
	end := time.Now().Add(d)
	for time.Now().Before(end) {
		n, err := r.read(buf, 200*time.Millisecond)
		if err != nil {
			return err
		}
		if n > 0 {
			f(append([]byte(nil), buf[:n]...))
		}
	}
	return nil
}
