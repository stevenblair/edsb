//go:build windows

package proc

import (
	"unsafe"

	"golang.org/x/sys/windows"
)

const supported = true

func gameRunning() bool {
	snap, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPPROCESS, 0)
	if err != nil {
		return false
	}
	defer windows.CloseHandle(snap)
	var e windows.ProcessEntry32
	e.Size = uint32(unsafe.Sizeof(e))
	for err = windows.Process32First(snap, &e); err == nil; err = windows.Process32Next(snap, &e) {
		if IsGameExe(windows.UTF16ToString(e.ExeFile[:])) {
			return true
		}
	}
	return false
}
