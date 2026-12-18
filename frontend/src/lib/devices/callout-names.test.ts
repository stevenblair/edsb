import { describe, expect, it } from 'vitest'
import { ALL_DEVICES } from './index'

// The 3D view's callouts show DeviceControl.short when a control has one. A squeezed (one-line)
// callout cuts its title at 86 px in a narrow view: about 11 capitals of the callout font. Longer
// names were cut to look-alikes ("FRONT BUTT…" for both front buttons).
const FITS = 11

describe('callout names', () => {
  // A dense device (the keyboard) gets callouts only for the selected, hovered and pressed key.
  for (const d of ALL_DEVICES.filter((x) => !x.dense)) {
    it(`${d.name}: every callout title fits and is told apart`, () => {
      const titles = d.controls.map((c) => c.short ?? c.name)
      expect(titles.filter((t) => t.length > FITS)).toEqual([])
      expect(titles.filter((t, i) => titles.indexOf(t) !== i)).toEqual([])
      // A short name is shorter than the name. (Some names that would fit have one anyway, so that
      // the controls of a device read alike: the mouse's "Left btn" beside "Right btn".)
      expect(d.controls.filter((c) => c.short !== undefined && c.short.length >= c.name.length).map((c) => c.name)).toEqual([])
    })
  }
})
