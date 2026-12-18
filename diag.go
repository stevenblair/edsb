package main

import (
	"fmt"
	"os"
	"sync"
	"sync/atomic"
	"time"
)

// Diagnostics: when the EDHOTAS_DIAG_LOG environment variable names a file, the app appends a
// plain-text trace of live-input activity to it (what the frontend asked for, what the devices
// sent). Nothing is written unless that variable is set. Used to verify packaged builds.

var (
	diagMu      sync.Mutex
	diagEvents  atomic.Int64
	diagLastLog atomic.Int64
)

func diagPath() string { return os.Getenv("EDHOTAS_DIAG_LOG") }

func diagf(format string, args ...any) {
	path := diagPath()
	if path == "" {
		return
	}
	diagMu.Lock()
	defer diagMu.Unlock()
	f, err := os.OpenFile(path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return
	}
	defer f.Close()
	fmt.Fprintf(f, "%s %s\n", time.Now().Format("15:04:05.000"), fmt.Sprintf(format, args...))
}

// diagEvent counts emitted input events and logs a summary at most once a second.
func diagEvent(event string) {
	if diagPath() == "" {
		return
	}
	n := diagEvents.Add(1)
	now := time.Now().UnixMilli()
	last := diagLastLog.Load()
	if now-last >= 1000 && diagLastLog.CompareAndSwap(last, now) {
		diagf("go: emitted %d input events so far (latest %s)", n, event)
	}
}

// DevParams hands the frontend its development switches, written like a URL query
// ("rig=kbm&simkbm=1"), from the EDHOTAS_DEV_PARAMS environment variable. A packaged build has no
// address bar to put them in; this is how such a build is put into a state for verification.
// Empty (the normal case) changes nothing.
func (a *App) DevParams() string { return os.Getenv("EDHOTAS_DEV_PARAMS") }

// DiagEnabled tells the frontend whether to send its own trace lines.
func (a *App) DiagEnabled() bool { return diagPath() != "" }

// DiagLog appends one line from the frontend to the diagnostics file (when enabled).
func (a *App) DiagLog(line string) {
	if len(line) > 600 {
		line = line[:600]
	}
	diagf("ui: %s", line)
}
