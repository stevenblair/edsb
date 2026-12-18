// Command steamdump lists the Steam Controller (2026) collections the app reads and prints what
// they report, decoded, for a few seconds. Read-only: it never writes to the controller.
//
//	go run ./cmd/steamdump              # 5 seconds
//	go run ./cmd/steamdump -for 20s -raw
package main

import (
	"flag"
	"fmt"
	"os"
	"sync"
	"time"

	"ed-hotas/internal/steampad"
)

func main() {
	dur := flag.Duration("for", 5*time.Second, "how long to read")
	raw := flag.Bool("raw", false, "print the first bytes of every report")
	flag.Parse()
	ifs, err := steampad.Interfaces()
	if err != nil {
		fmt.Fprintln(os.Stderr, "listing:", err)
	}
	if len(ifs) == 0 {
		fmt.Println("no Steam Controller (2026) or receiver connected")
		return
	}
	var wg sync.WaitGroup
	var mu sync.Mutex
	for i, it := range ifs {
		fmt.Printf("[%d] %04X input %d bytes  %s\n", i, it.PID, it.InputLen, it.Path)
		wg.Add(1)
		go func(i int, it steampad.Interface) {
			defer wg.Done()
			counts := map[byte]int{}
			var last steampad.State
			err := steampad.ReadRaw(it.Path, *dur, func(r []byte) {
				counts[r[0]]++
				d := steampad.Decode(r)
				mu.Lock()
				defer mu.Unlock()
				if *raw {
					n := len(r)
					if n > 64 {
						n = 64
					}
					fmt.Printf("[%d] % X\n", i, r[:n])
				}
				if d.Wireless != nil {
					fmt.Printf("[%d] wireless: connected=%v\n", i, *d.Wireless)
				}
				if d.HasState && d.State != last {
					last = d.State
					s := d.State
					fmt.Printf("[%d] buttons %08X  LT %6d RT %6d  L %6d,%6d  R %6d,%6d", i, s.Buttons, s.LTrigger, s.RTrigger, s.LX, s.LY, s.RX, s.RY)
					if s.HasIMU {
						m := steampad.MotionOf(s)
						fmt.Printf("  accel %v g  gyro %v deg/s", m.Accel, m.Gyro)
					}
					fmt.Println()
				}
			})
			mu.Lock()
			fmt.Printf("[%d] done: reports by id %v err=%v\n", i, counts, err)
			mu.Unlock()
		}(i, it)
	}
	wg.Wait()
}
