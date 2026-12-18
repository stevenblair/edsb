//go:build windows

package hidinput

import (
	"errors"
	"fmt"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Device control: the reports that go TO a device (LEDs, vibration), as opposed to the input
// reports the rest of this package reads. Only interfaces of an explicitly named VID/PID are ever
// opened, and nothing here is called until the user changes a device setting in the app.

var (
	procHidDGetFeature      = modHid.NewProc("HidD_GetFeature")
	procHidDSetFeature      = modHid.NewProc("HidD_SetFeature")
	procHidDSetOutputReport = modHid.NewProc("HidD_SetOutputReport")
)

func listControlInterfaces(vid, pid uint16) ([]ControlInterface, error) {
	entries, err := listHIDInterfaces()
	if err != nil {
		return nil, err
	}
	var out []ControlInterface
	for _, e := range entries {
		v, p, ok := idFromPath(e.path)
		if !ok || v != vid || p != pid {
			continue
		}
		// Access 0: enough to read the interface's capabilities, and it never takes the device
		// away from the game or from the input capture.
		h, err := openHID(e.path, 0, 0)
		if err != nil {
			continue
		}
		ci := ControlInterface{Path: e.path, VID: v, PID: p, Product: productString(h)}
		if pp, err := preparsed(h); err == nil {
			if caps, err := getCaps(pp); err == nil {
				ci.UsagePage, ci.Usage = caps.UsagePage, caps.Usage
				ci.InputLen = int(caps.InputReportByteLength)
				ci.OutputLen = int(caps.OutputReportByteLength)
				ci.FeatureLen = int(caps.FeatureReportByteLength)
			}
			freePreparsed(pp)
		}
		windows.CloseHandle(h)
		out = append(out, ci)
	}
	return out, nil
}

func getFeature(path string, buf []byte) error {
	if len(buf) == 0 {
		return fmt.Errorf("empty feature buffer")
	}
	h, err := openHID(path, 0, 0)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(h)
	r, _, e := procHidDGetFeature.Call(uintptr(h), uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if r == 0 {
		return fmt.Errorf("HidD_GetFeature: %w", e)
	}
	return nil
}

func setFeature(path string, buf []byte) error {
	if len(buf) == 0 {
		return fmt.Errorf("empty feature buffer")
	}
	h, err := openHID(path, 0, 0)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(h)
	r, _, e := procHidDSetFeature.Call(uintptr(h), uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if r == 0 {
		return fmt.Errorf("HidD_SetFeature: %w", e)
	}
	return nil
}

// writeOutput sends an output report. It goes out on the interrupt pipe when the handle can be
// opened for writing, which is how the device's own software sends it; otherwise as a control
// request.
func writeOutput(path string, buf []byte) error {
	if len(buf) == 0 {
		return fmt.Errorf("empty output buffer")
	}
	if h, err := openHID(path, windows.GENERIC_WRITE, windows.FILE_FLAG_OVERLAPPED); err == nil {
		defer windows.CloseHandle(h)
		if err := writeWithTimeout(h, buf, writeTimeout); err == nil {
			return nil
		}
	}
	h, err := openHID(path, 0, 0)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(h)
	r, _, e := procHidDSetOutputReport.Call(uintptr(h), uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if r == 0 {
		return fmt.Errorf("HidD_SetOutputReport: %w", e)
	}
	return nil
}

// writeTimeout bounds one output report write. A device that stops taking reports must not hold
// the app's call (and every later one, which waits for it) forever.
const writeTimeout = time.Second

var errWriteTimeout = errors.New("the device did not take the report in time")

// pendingWrite holds what the kernel uses while an overlapped write is in progress. It must not
// be on a goroutine stack, which can move while the write is pending: newPendingWrite returns it
// from a function that is never inlined, so it is always on the heap.
type pendingWrite struct {
	ov  windows.Overlapped
	buf []byte
}

//go:noinline
func newPendingWrite(data []byte) *pendingWrite {
	return &pendingWrite{buf: append(make([]byte, 0, len(data)), data...)}
}

// writeWithTimeout writes data to a handle opened with FILE_FLAG_OVERLAPPED, waiting at most
// timeout. On timeout the write is cancelled, and this returns only once the kernel is done
// with it.
func writeWithTimeout(h windows.Handle, data []byte, timeout time.Duration) error {
	ev, err := windows.CreateEvent(nil, 1, 0, nil)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(ev)
	p := newPendingWrite(data)
	p.ov.HEvent = ev
	var n uint32
	err = windows.WriteFile(h, p.buf, &n, &p.ov)
	if err == windows.ERROR_IO_PENDING {
		w, werr := windows.WaitForSingleObject(ev, uint32(timeout/time.Millisecond))
		if werr != nil || w != windows.WAIT_OBJECT_0 {
			windows.CancelIoEx(h, &p.ov)
			// Wait for the cancelled write to finish before its memory can be reused.
			windows.GetOverlappedResult(h, &p.ov, &n, true)
			if werr != nil {
				return werr
			}
			return errWriteTimeout
		}
		err = windows.GetOverlappedResult(h, &p.ov, &n, false)
	}
	if err != nil {
		return err
	}
	if int(n) != len(p.buf) {
		return fmt.Errorf("short write: %d of %d bytes", n, len(p.buf))
	}
	return nil
}
