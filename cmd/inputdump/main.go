// Command inputdump lists joystick-class HID devices with their layout and prints their input
// state as it changes, for diagnosing live input capture. It only ever reads joystick, game
// pad and multi-axis controller collections; keyboards and mice are never opened.
//
//	go run ./cmd/inputdump                       # the supported sticks and throttles
//	go run ./cmd/inputdump 4098BD64              # one device
//	go run ./cmd/inputdump -all-joysticks        # any game controller (class rule still applies)
//	go run ./cmd/inputdump -raw 4098BD64         # also print every raw input report
//	go run ./cmd/inputdump -for 3s               # stop after 3 seconds instead of Ctrl+C
package main

import (
	"flag"
	"fmt"
	"os"
	"os/signal"
	"sort"
	"strings"
	"sync"
	"time"

	"ed-hotas/internal/hidinput"
)

// The sticks (right, left, right with SEM), the Omni Throttles (left, right), the WinWing throttle,
// and the VKB STECS throttles (Modern, then Space left and right).
var defaultIDs = []string{
	"231D0200", "231D0201", "231D0204", "231D3201", "231D3200", "4098BD64",
	"231D012B", "231D012C", "231D012D", "231D012E",
	"231D0136", "231D0137", "231D0138", "231D0139", "231D013A", "231D013B", "231D013C",
}

func main() {
	all := flag.Bool("all-joysticks", false, "accept any joystick-class device, not just the given VID/PIDs")
	raw := flag.Bool("raw", false, "print raw input report bytes")
	dur := flag.Duration("for", 0, "stop after this long (default: until Ctrl+C)")
	list := flag.Bool("list", false, "list layouts only, do not capture")
	flag.Usage = func() {
		fmt.Fprintf(os.Stderr, "usage: inputdump [-all-joysticks] [-raw] [-list] [-for 5s] [VIDPID ...]\n")
		flag.PrintDefaults()
	}
	flag.Parse()

	ids, err := hidinput.NormalizeIDs(flag.Args())
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(2)
	}
	if len(ids) == 0 && !*all {
		ids = defaultIDs
	}
	filter := hidinput.NewFilter(ids, *all)
	if *all {
		fmt.Println("Filter: any joystick-class HID device")
	} else {
		fmt.Println("Filter: joystick-class HID devices with id", strings.Join(ids, ", "))
	}

	cands, err := hidinput.Enumerate(filter)
	if err != nil {
		fmt.Println("enumeration error:", err)
	}
	if len(cands) == 0 {
		fmt.Println("No matching joystick-class HID device found.")
	}
	printLayouts(cands)
	printOtherInterfaces(cands, filter)
	if *list {
		return
	}

	var mu sync.Mutex
	opts := hidinput.Options{AllJoysticks: *all}
	if *raw {
		opts.OnReport = func(dev, path string, rep []byte) {
			mu.Lock()
			defer mu.Unlock()
			fmt.Printf("raw  %s  % X\n", dev, rep)
		}
	}
	emit := func(event string, payload any) {
		mu.Lock()
		defer mu.Unlock()
		switch p := payload.(type) {
		case hidinput.Snapshot:
			fmt.Println(formatSnapshot(p))
		case hidinput.Status:
			fmt.Printf("status running=%v supported=%v note=%q\n", p.Running, p.Supported, p.Note)
			for _, d := range p.Devices {
				fmt.Printf("       %s %-40q connected=%v buttons=%d axes=%v pov=%v\n", d.Device, d.Name, d.Connected, d.Buttons, d.Axes, d.HasPov)
			}
		}
	}
	m := hidinput.New(emit, opts)
	if _, err := m.Start(ids); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Println("Capturing; press Ctrl+C to stop.")
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, os.Interrupt)
	if *dur > 0 {
		select {
		case <-sig:
		case <-time.After(*dur):
		}
	} else {
		<-sig
	}
	m.Stop()
}

func printLayouts(cands []hidinput.Candidate) {
	byID := map[string][]hidinput.Candidate{}
	var order []string
	for _, c := range cands {
		if _, ok := byID[c.ID()]; !ok {
			order = append(order, c.ID())
		}
		byID[c.ID()] = append(byID[c.ID()], c)
	}
	for _, id := range order {
		cs := byID[id]
		fmt.Printf("\nDevice %s  %q  (%d joystick-class collection(s))\n", id, cs[0].Name, len(cs))
		layouts := make([]hidinput.Layout, len(cs))
		for i, c := range cs {
			l := c.Layout
			layouts[i] = l
			fmt.Printf("  collection %d: %s\n", i+1, c.Path)
			fmt.Printf("    usage %s, input report %d bytes, report ids %v\n", hidinput.UsageName(l.UsagePage, l.Usage), l.InputReportLen, reportIDs(l))
			for _, b := range l.Buttons {
				fmt.Printf("    buttons %d-%d (report %d, link %d)\n", b.UsageMin, b.UsageMax, b.ReportID, b.LinkCollection)
			}
			for _, v := range l.Values {
				null := ""
				if v.HasNull {
					null = ", null state"
				}
				fmt.Printf("    value %-14s report %d, %2d bits, logical %d..%d%s\n", hidinput.UsageName(v.UsagePage, v.Usage), v.ReportID, v.BitSize, v.LogicalMin, v.LogicalMax, null)
			}
		}
		dm := hidinput.MapDevice(layouts)
		fmt.Printf("  => %d buttons", dm.Buttons)
		if dm.Buttons > 128 {
			fmt.Printf(" (more than DirectInput's 128: the game cannot see buttons above 128)")
		}
		fmt.Printf("; POV1: %v\n", dm.Hat != nil)
		for _, k := range dm.AxisKeys() {
			v := dm.Field(layouts, k)
			fmt.Printf("     %-11s <- %s (logical %d..%d)\n", k, hidinput.UsageName(v.UsagePage, v.Usage), v.LogicalMin, v.LogicalMax)
		}
	}
}

// printOtherInterfaces shows the matching devices' other HID collections from OS metadata only;
// they are never opened.
func printOtherInterfaces(cands []hidinput.Candidate, f hidinput.Filter) {
	ifs, err := hidinput.ListInterfaces()
	if err != nil {
		return
	}
	seen := map[string]bool{}
	devs := map[string]bool{}
	for _, c := range cands {
		seen[strings.ToLower(c.Path)] = true
		devs[c.ID()] = true
	}
	var lines []string
	for _, it := range ifs {
		if !it.IDKnown || seen[strings.ToLower(it.Path)] || !f.AllowsID(it.VID, it.PID) || !devs[hidinput.DeviceID(it.VID, it.PID)] {
			continue
		}
		class := "unknown class"
		if it.ClassKnown {
			class = hidinput.UsageName(it.UsagePage, it.Usage)
		}
		lines = append(lines, fmt.Sprintf("  %s  %s  %s", hidinput.DeviceID(it.VID, it.PID), class, it.Path))
	}
	sort.Strings(lines)
	if len(lines) > 0 {
		fmt.Println("\nOther HID collections of these devices (not joystick-class, never opened):")
		for _, l := range lines {
			fmt.Println(l)
		}
	}
	fmt.Println()
}

func reportIDs(l hidinput.Layout) []int {
	set := map[int]bool{}
	for _, b := range l.Buttons {
		set[int(b.ReportID)] = true
	}
	for _, v := range l.Values {
		set[int(v.ReportID)] = true
	}
	out := []int{}
	for k := range set {
		out = append(out, k)
	}
	sort.Ints(out)
	return out
}

var axisShort = []struct{ key, name string }{
	{"Joy_XAxis", "X"}, {"Joy_YAxis", "Y"}, {"Joy_ZAxis", "Z"}, {"Joy_RXAxis", "RX"},
	{"Joy_RYAxis", "RY"}, {"Joy_RZAxis", "RZ"}, {"Joy_UAxis", "U"}, {"Joy_VAxis", "V"},
}

func formatSnapshot(s hidinput.Snapshot) string {
	var b strings.Builder
	fmt.Fprintf(&b, "%10.1fms %s  buttons %v  pov %v  axes", s.T, s.Device, s.Buttons, s.Pov)
	for _, a := range axisShort {
		if v, ok := s.Axes[a.key]; ok {
			fmt.Fprintf(&b, " %s=%+.3f", a.name, v)
		}
	}
	return b.String()
}
