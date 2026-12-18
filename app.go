package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"ed-hotas/internal/api"
	"ed-hotas/internal/devctl"
	"ed-hotas/internal/hidinput"
	"ed-hotas/internal/service"
	"ed-hotas/internal/steampad"
)

// AppVersion is recorded in backup manifests. Release builds set it with
// -ldflags "-X main.AppVersion=1.2.3".
var AppVersion = "0.1.0"

// App is the Wails-bound facade. Each method mirrors frontend/src/lib/backend/types.ts
// (Backend) one-to-one; the work happens in internal/service.
type App struct {
	ctx     context.Context
	svc     *service.Service
	initErr error
	dirty   atomic.Bool
	// discardOnClose is set once the pilot chose to close and lose unsaved edits.
	discardOnClose atomic.Bool
	input          *hidinput.Manager
	steam          *steampad.Reader
}

// NewApp creates the App.
func NewApp() *App {
	svc, err := service.New(service.Config{AppVersion: AppVersion})
	return &App{svc: svc, initErr: err}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	a.input = hidinput.New(func(event string, payload any) {
		diagEvent(event)
		runtime.EventsEmit(ctx, event, payload)
	}, hidinput.Options{})
	a.steam = steampad.New(func(event string, payload any) {
		if p, ok := payload.(steampad.Pad); ok && !p.Connected {
			diagf("go: steam controller gone")
		}
		runtime.EventsEmit(ctx, event, payload)
	})
	diagf("go: app started, diagnostics on")
	if a.svc != nil && a.svc.LoadError() != nil {
		runtime.LogWarningf(ctx, "ignoring unreadable settings file (it is set aside as settings.json.bad-<time> before new settings are saved): %v", a.svc.LoadError())
	}
}

func (a *App) ready() error { return a.initErr }

// shutdown stops live input capture and releases the device handles. A throttle handle motor
// that a vibration test started is stopped too: the frontend's own stop would never come once
// the window is gone.
func (a *App) shutdown(context.Context) {
	if err := devctl.StopMotors(); err != nil {
		diagf("go: shutdown: stopping the throttle motors: %v", err)
	}
	if a.input != nil {
		a.input.Stop()
	}
	if a.steam != nil {
		a.steam.Stop()
	}
}

var errInputNotReady = errors.New("live input is not initialised yet")

// InputStatus reports live-input support and the joystick-class devices connected
// (frontend/src/lib/input/types.ts InputStatus).
func (a *App) InputStatus() (hidinput.Status, error) {
	if a.input == nil {
		return hidinput.Status{Kind: "desktop", Devices: []hidinput.DeviceInfo{}}, errInputNotReady
	}
	return a.input.Status(), nil
}

// StartInput begins capturing the given ED device ids ("231D0200"); only joystick-class HID
// collections are opened. Calling it again with another set reconfigures. Snapshots arrive as
// "input:state" events, connection changes as "input:status".
func (a *App) StartInput(devices []string) (hidinput.Status, error) {
	if a.input == nil {
		return hidinput.Status{Kind: "desktop", Devices: []hidinput.DeviceInfo{}}, errInputNotReady
	}
	st, err := a.input.Start(devices)
	diagf("go: StartInput(%v) -> running=%v devices=%d note=%q err=%v", devices, st.Running, len(st.Devices), st.Note, err)
	return st, err
}

// StopInput stops capture and releases all device handles.
func (a *App) StopInput() error {
	if a.input != nil {
		a.input.Stop()
	}
	diagf("go: StopInput")
	return nil
}

// StartSteamPad starts reading Steam Controllers (2026) directly, without Steam: their state
// arrives as "steampad:state" events, as a standard-layout gamepad. The frontend calls it while it
// reads game controllers (live input on). Read-only; see internal/steampad.
func (a *App) StartSteamPad() {
	if a.steam == nil {
		return
	}
	if !a.steam.Running() {
		ifs, _ := steampad.Interfaces()
		diagf("go: StartSteamPad: %d controller collection(s)", len(ifs))
	}
	a.steam.Start()
}

// StopSteamPad stops reading Steam Controllers and closes their collections.
func (a *App) StopSteamPad() {
	if a.steam != nil && a.steam.Running() {
		a.steam.Stop()
		diagf("go: StopSteamPad")
	}
}

// DeviceControlStatus says, per ED device id, whether the device is connected with the interface
// its lights and vibration are driven through. It sends nothing to the devices.
func (a *App) DeviceControlStatus() map[string]bool {
	return map[string]bool{
		devctl.VKBStick:        devctl.Connected(devctl.VKBStick),
		devctl.WinWingThrottle: devctl.Connected(devctl.WinWingThrottle),
	}
}

// DeviceSend sends one light or vibration report (hex, report id first; kind "feature" or
// "output") to a device. internal/devctl refuses anything but the reports known to be safe.
func (a *App) DeviceSend(device, kind, hexData string) error {
	err := devctl.Send(device, kind, hexData)
	diagf("go: DeviceSend(%s, %s, %d bytes) -> err=%v", device, kind, len(hexData)/2, err)
	return err
}

// DeviceReadLEDs returns the stick's LED report as hex: what was last set from outside.
func (a *App) DeviceReadLEDs(device string) (string, error) {
	data, err := devctl.ReadLEDs(device)
	diagf("go: DeviceReadLEDs(%s) -> %d bytes err=%v", device, len(data)/2, err)
	return data, err
}

// State returns folders, game status and capabilities.
func (a *App) State() (api.BackendState, error) {
	if err := a.ready(); err != nil {
		return api.BackendState{}, err
	}
	return a.svc.State()
}

func existingDir(p string) string {
	if p == "" {
		return ""
	}
	if fi, err := os.Stat(p); err == nil && fi.IsDir() {
		return p
	}
	return ""
}

// ChooseBindingsDir shows a folder picker; cancelling leaves the state unchanged. While
// EDHOTAS_BINDINGS_DIR is set it fails without showing one: a choice would have no effect.
func (a *App) ChooseBindingsDir() (api.BackendState, error) {
	if err := a.ready(); err != nil {
		return api.BackendState{}, err
	}
	if err := a.svc.BindingsDirFixed(); err != nil {
		return api.BackendState{}, err
	}
	dir, err := runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title:            "Select the Elite Dangerous Bindings folder",
		DefaultDirectory: existingDir(a.svc.BindingsDir()),
	})
	if err != nil {
		return api.BackendState{}, err
	}
	if dir != "" {
		if err := a.svc.SetBindingsDir(dir); err != nil {
			return api.BackendState{}, err
		}
	}
	return a.svc.State()
}

// ChooseBackupDir shows a folder picker; cancelling leaves the state unchanged. While
// EDHOTAS_BACKUP_DIR is set it fails without showing one: a choice would have no effect.
func (a *App) ChooseBackupDir() (api.BackendState, error) {
	if err := a.ready(); err != nil {
		return api.BackendState{}, err
	}
	if err := a.svc.BackupDirFixed(); err != nil {
		return api.BackendState{}, err
	}
	dir, err := runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title:                "Select a folder for ED Sidebinder backups",
		DefaultDirectory:     existingDir(a.svc.BackupDir()),
		CanCreateDirectories: true,
	})
	if err != nil {
		return api.BackendState{}, err
	}
	if dir != "" {
		if err := a.svc.SetBackupDir(dir); err != nil {
			return api.BackendState{}, err
		}
	}
	return a.svc.State()
}

// List lists .binds files, StartPreset lines and the active file.
func (a *App) List() (api.BindsListing, error) {
	if err := a.ready(); err != nil {
		return api.BindsListing{Files: []api.BindsFileInfo{}, StartPreset: []string{}}, err
	}
	return a.svc.List()
}

// Read returns a .binds file's content.
func (a *App) Read(name string) (string, error) {
	if err := a.ready(); err != nil {
		return "", err
	}
	return a.svc.Read(name)
}

// Write atomically replaces a .binds file (automatic backup first).
func (a *App) Write(name, content string) error {
	if err := a.ready(); err != nil {
		return err
	}
	return a.svc.Write(name, content)
}

// ReadButtonMap returns DeviceButtonMaps/<deviceID>.buttonMap, or "" when absent.
func (a *App) ReadButtonMap(deviceID string) (string, error) {
	if err := a.ready(); err != nil {
		return "", err
	}
	return a.svc.ReadButtonMap(deviceID)
}

// WriteButtonMap atomically writes DeviceButtonMaps/<deviceID>.buttonMap (automatic backup first).
func (a *App) WriteButtonMap(deviceID, content string) error {
	if err := a.ready(); err != nil {
		return err
	}
	return a.svc.WriteButtonMap(deviceID, content)
}

// CreateBackup copies the full config into a new backup folder.
func (a *App) CreateBackup(label, reason string) (api.BackupInfo, error) {
	if err := a.ready(); err != nil {
		return api.BackupInfo{}, err
	}
	return a.svc.CreateBackup(label, reason)
}

// ListBackups lists backups, newest first.
func (a *App) ListBackups() ([]api.BackupInfo, error) {
	if err := a.ready(); err != nil {
		return []api.BackupInfo{}, err
	}
	return a.svc.ListBackups()
}

// RestoreBackup backs up the current state, then restores Bindings from backup id.
func (a *App) RestoreBackup(id string) error {
	if err := a.ready(); err != nil {
		return err
	}
	return a.svc.RestoreBackup(id)
}

// OpenFolder reveals the Bindings folder, the backup folder, or a path inside them.
func (a *App) OpenFolder(path string) error {
	if err := a.ready(); err != nil {
		return err
	}
	return a.svc.OpenFolder(path)
}

// SetDirty records whether the window holds unsaved edits, so closing it can ask first.
func (a *App) SetDirty(dirty bool) {
	a.dirty.Store(dirty)
}

// CloseRequestedEvent tells the frontend the window was asked to close while it holds unsaved
// edits; the frontend asks the pilot in its own dialog and calls CloseNow to go ahead.
const CloseRequestedEvent = "window:close-requested"

// beforeClose keeps the window open while there are unsaved edits and hands the question to the
// frontend. Returning true keeps the window open.
func (a *App) beforeClose(ctx context.Context) bool {
	if !a.dirty.Load() || a.discardOnClose.Load() {
		diagf("go: close (unsaved=%v, discard confirmed=%v)", a.dirty.Load(), a.discardOnClose.Load())
		return false
	}
	diagf("go: close held, unsaved changes: asking in the app")
	runtime.EventsEmit(ctx, CloseRequestedEvent)
	return true
}

// CloseNow closes the window without asking again, throwing away unsaved edits. The
// frontend calls it once the pilot has chosen to discard them.
func (a *App) CloseNow() {
	a.discardOnClose.Store(true)
	diagf("go: CloseNow")
	if a.ctx != nil {
		runtime.Quit(a.ctx)
	}
}

const maxImageBytes = 64 << 20

var pngMagic = []byte{0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a}

// SaveImage shows a save dialog and writes a PNG (base64, no data: prefix) the frontend
// rendered. It returns the chosen path, or "" when the user cancelled.
func (a *App) SaveImage(defaultName, pngBase64 string) (string, error) {
	data, err := base64.StdEncoding.DecodeString(pngBase64)
	if err != nil {
		return "", errors.New("image data is not valid base64")
	}
	if len(data) > maxImageBytes || !bytes.HasPrefix(data, pngMagic) {
		return "", errors.New("image data is not a PNG of a reasonable size")
	}
	name := filepath.Base(strings.TrimSpace(defaultName))
	if name == "." || name == string(filepath.Separator) || name == "" {
		name = "ed-sidebinder.png"
	}
	if !strings.EqualFold(filepath.Ext(name), ".png") {
		name += ".png"
	}
	path, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:           "Save view as image",
		DefaultFilename: name,
		Filters:         []runtime.FileFilter{{DisplayName: "PNG image (*.png)", Pattern: "*.png"}},
	})
	if err != nil || path == "" {
		return "", err
	}
	if !strings.EqualFold(filepath.Ext(path), ".png") {
		path += ".png"
	}
	if err := os.WriteFile(path, data, 0o644); err != nil {
		return "", err
	}
	return path, nil
}
