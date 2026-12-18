// Vendor bits for the browser (WebHID) capture path: state a device reports in parts of its input
// report that its HID descriptor does not declare, so the descriptor-driven decoder never sees it.
// This mirrors internal/hidinput/vendor.go (the desktop path); keep the two tables in step.
//
// Each bit is surfaced as a pseudo-button above 128. Games (DirectInput) cannot see or bind those
// numbers; the app uses them only to draw the device correctly (see DeviceDef.stateKeys).

export interface VendorBit {
  reportId: number
  /**
   * Byte offset in the report DATA. WebHID hands over the data without the report-id byte, so this
   * is one less than the offset in vendor.go, which counts that byte.
   */
  offset: number
  mask: number
  button: number
  /**
   * The bit is a short pulse (a click). Each rising edge flips a latched state and the button is
   * reported as held while that state is on, so a pulse shorter than one snapshot is not lost. The
   * consumer treats every change of the button as one click.
   */
  toggle: boolean
}

export const VENDOR_BITS: Record<string, VendorBit[]> = {
  // VKB Gladiator EVO (right): pressing the A1 ministick toggles it between 8-way hat and analogue
  // mode. The press is not a declared button; it pulses bit 4 of raw byte 49 for two to four reports.
  '231D0200': [{ reportId: 1, offset: 48, mask: 0x10, button: 261, toggle: true }],
}

/** Tracks the vendor bits of one device across reports. */
export class VendorState {
  private readonly bits: VendorBit[]
  private readonly prev: boolean[]
  private readonly on: boolean[]

  constructor(device: string) {
    this.bits = VENDOR_BITS[device] ?? []
    this.prev = this.bits.map(() => false)
    this.on = this.bits.map(() => false)
  }

  /** Feed one input report. Returns true when a surfaced button changed. */
  apply(reportId: number, data: DataView): boolean {
    let changed = false
    for (let i = 0; i < this.bits.length; i++) {
      const b = this.bits[i]
      if (b.reportId !== reportId || b.offset >= data.byteLength) continue
      const raw = (data.getUint8(b.offset) & b.mask) !== 0
      const before = this.on[i]
      if (b.toggle) {
        if (raw && !this.prev[i]) this.on[i] = !this.on[i]
      } else {
        this.on[i] = raw
      }
      this.prev[i] = raw
      if (this.on[i] !== before) changed = true
    }
    return changed
  }

  /** Buttons currently held, ascending. */
  buttons(): number[] {
    const out: number[] = []
    for (let i = 0; i < this.bits.length; i++) if (this.on[i]) out.push(this.bits[i].button)
    return out.sort((a, b) => a - b)
  }
}
