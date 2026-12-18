// Command hidprobe shows what the supported HOTAS devices accept besides input: their HID
// interfaces with input / output / feature report sizes, and the stick's current LED settings.
// It is read-only: it never sends an output report or sets a feature report.
//
//	go run ./cmd/hidprobe
package main

import (
	"fmt"

	"ed-hotas/internal/devctl"
	"ed-hotas/internal/hidinput"
)

func main() {
	for _, d := range []struct {
		name     string
		vid, pid uint16
	}{
		{"VKB Gladiator EVO", 0x231D, 0x0200},
		{"WinWing Orion 2 + F-15EX", 0x4098, 0xBD64},
	} {
		fmt.Printf("%s (%04X:%04X)  lights can be driven from the app: %v\n", d.name, d.vid, d.pid, devctl.Connected(hidinput.DeviceID(d.vid, d.pid)))
		ifs, err := hidinput.ListControlInterfaces(d.vid, d.pid)
		if err != nil {
			fmt.Println("  error:", err)
			continue
		}
		if len(ifs) == 0 {
			fmt.Println("  not connected")
		}
		for _, i := range ifs {
			fmt.Printf("  usage %04X:%04X  in %3d  out %3d  feature %3d  %q\n", i.UsagePage, i.Usage, i.InputLen, i.OutputLen, i.FeatureLen, i.Product)
			if d.vid == 0x231D && i.FeatureLen > 0 {
				// VKB: feature report 0x59 holds the LED settings last set from outside.
				buf := make([]byte, i.FeatureLen)
				buf[0] = 0x59
				if err := hidinput.GetFeature(i.Path, buf); err != nil {
					fmt.Println("    feature 0x59:", err)
				} else {
					// The LED entries sit in the first 40 bytes; the interface's feature
					// reports may be shorter than that.
					fmt.Printf("    feature 0x59: % X\n", buf[:min(len(buf), 40)])
				}
			}
		}
	}
}
