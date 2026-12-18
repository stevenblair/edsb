import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { buildThrottleModel } from '../throttle'
import { winwingOrion2F15ex } from '../../devices/winwing-orion2-f15ex'
import type { DeviceInputState, DeviceModel } from '../types'
import { RIG } from './rig'
import { SCALE, WELL } from './plan'

const st = (keys: string[] = [], axes: Record<string, number> = {}): DeviceInputState => ({ keys: new Set(keys), axes })

const REST = st(
  ['Joy_4', 'Joy_23', 'Joy_30', 'Joy_31', 'Joy_58', 'Joy_65', 'Joy_67', 'Joy_71', 'Joy_73', 'Joy_75', 'Joy_79', 'Joy_88', 'Joy_91', 'Joy_95'],
  { Joy_RXAxis: 1, Joy_RYAxis: 1, Joy_UAxis: 1, Joy_VAxis: -0.68, Joy_RZAxis: 0.27, Joy_XAxis: 0, Joy_YAxis: 0, Joy_ZAxis: 0 },
)

/** setInput + update(1/60) until settled; fails if it never settles. */
function settle(m: DeviceModel, s: DeviceInputState | null): void {
  m.setInput!(s)
  let i = 0
  while (m.update!(1 / 60)) if (++i > 2000) throw new Error('never settled')
}
const wpos = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())
/** World direction of a moving part's local +Y (bat / cap axis). */
const wdir = (o: THREE.Object3D) => new THREE.Vector3(0, 1, 0).transformDirection(o.matrixWorld)
const part = (m: DeviceModel, id: string, name: string) => {
  const o = m.controls[id].getObjectByName(name)
  if (!o) throw new Error(`${id} has no ${name}`)
  return o
}

describe('throttle rig', () => {
  it('has every control, stays in budget, idles without input', () => {
    const m = buildThrottleModel()
    const ids = winwingOrion2F15ex.controls.map((c) => c.id).sort()
    expect(Object.keys(m.controls).sort()).toEqual(ids)
    expect(ids.length).toBe(39)
    let tris = 0
    m.object.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh) tris += (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3
    })
    expect(tris).toBeLessThan(250_000)
    expect(m.update!(1 / 60)).toBe(false)
  })

  it('swings each lever and its grip about the axle, independently', () => {
    const m = buildThrottleModel()
    settle(m, st([], { Joy_RXAxis: 1, Joy_RYAxis: 1 }))
    const idle = Object.fromEntries(['rh-boat', 'rh-tdc', 'rh-lever', 'lh-mic-hat', 'lh-rotary'].map((id) => [id, wpos(m.controls[id])]))
    settle(m, st([], { Joy_RXAxis: -1, Joy_RYAxis: 1 }))
    // right grip went forward (-z) by a lot, left grip did not move
    for (const id of ['rh-boat', 'rh-tdc']) expect(wpos(m.controls[id]).z).toBeLessThan(idle[id].z - 0.4)
    expect(wpos(m.controls['rh-lever']).z).toBeLessThan(idle['rh-lever'].z - 0.08)
    for (const id of ['lh-mic-hat', 'lh-rotary']) expect(wpos(m.controls[id]).distanceTo(idle[id])).toBeLessThan(1e-9)
    settle(m, st([], { Joy_RXAxis: -1, Joy_RYAxis: -1 }))
    for (const id of ['lh-mic-hat', 'lh-rotary']) expect(wpos(m.controls[id]).z).toBeLessThan(idle[id].z - 0.4)
    // grips stay above the panel (93 mm) at full forward
    for (const id of ['rh-speedbrake', 'rh-coolie', 'lh-toggle', 'rh-top-button']) expect(wpos(m.controls[id]).y).toBeGreaterThan(0.95)
  })

  it('goes OFF > IDLE > MAX in z, OFF only while its key is held, each lever on its own', () => {
    const m = buildThrottleModel()
    m.object.updateMatrixWorld(true)
    const built = wpos(m.controls['rh-boat'])
    const builtL = wpos(m.controls['lh-mic-hat'])
    const z = (keys: string[], rx: number, ry = 1) => {
      settle(m, st(keys, { Joy_RXAxis: rx, Joy_RYAxis: ry }))
      return { r: wpos(m.controls['rh-boat']), l: wpos(m.controls['lh-mic-hat']) }
    }
    const max = z([], -1)
    const idle = z(['Joy_30'], 1)
    const off = z(['Joy_1'], 1)
    expect(off.r.z).toBeGreaterThan(idle.r.z + 0.1)
    expect(idle.r.z).toBeGreaterThan(max.r.z + 0.4)
    // OFF is the built (aft-most) pose; the left lever (no Joy_2) stays at IDLE meanwhile
    expect(off.r.distanceTo(built)).toBeLessThan(1e-6)
    expect(off.l.z).toBeLessThan(builtL.z - 0.1)
    // releasing OFF returns to IDLE
    expect(z([], 1).r.distanceTo(idle.r)).toBeLessThan(1e-6)
    // split: right OFF, left MAX
    const split = z(['Joy_1'], 1, -1)
    expect(split.r.distanceTo(built)).toBeLessThan(1e-6)
    expect(split.l.z).toBeLessThan(builtL.z - 0.5)
    // both OFF ("reverse": Joy_1 + Joy_2)
    const both = z(['Joy_1', 'Joy_2'], 1, 1)
    expect(both.l.distanceTo(builtL)).toBeLessThan(1e-6)
    // a non-finite axis reading is treated as missing (built pose) and still settles
    expect(z([], NaN).r.distanceTo(built)).toBeLessThan(1e-6)
    // missing axis = built pose
    settle(m, st(['Joy_30'], {}))
    expect(wpos(m.controls['rh-boat']).distanceTo(built)).toBeLessThan(1e-6)
  })

  it('puts the lever scale pointer over the printed MAX / IDLE / OFF marks', () => {
    const m = buildThrottleModel()
    m.object.updateMatrixWorld(true)
    const pivot = m.object.getObjectByName('lever-r') as THREE.Object3D
    const mm = (pivot.parent as THREE.Object3D)
    const p0 = new THREE.Vector3(WELL.slotRX, RIG.lever.pointer.y, RIG.lever.pointer.z)
    const local = pivot.worldToLocal(mm.localToWorld(p0.clone()))
    const pointerZ = () => mm.worldToLocal(pivot.localToWorld(local.clone())).z
    const cases: [string[], number, number][] = [
      [[], -1, SCALE.MAX],
      [['Joy_30'], 1, SCALE.IDLE],
      [['Joy_1'], 1, SCALE.OFF],
    ]
    for (const [keys, a, mark] of cases) {
      settle(m, st(keys, { Joy_RXAxis: a }))
      expect(Math.abs(pointerZ() - mark), `mark ${mark}`).toBeLessThan(0.6)
    }
  })

  it('the real resting state shows the levers at IDLE and the photographed switch positions', () => {
    const m = buildThrottleModel()
    m.object.updateMatrixWorld(true)
    settle(m, REST)
    const lv = m.object.getObjectByName('lever-r') as THREE.Object3D
    expect(lv.rotation.x).toBeCloseTo((RIG.lever.idleDeg * Math.PI) / 180, 9)
    expect((m.object.getObjectByName('lever-l') as THREE.Object3D).rotation.x).toBeCloseTo(lv.rotation.x, 12)
    // LDG GEAR UP / HOOK UP / LAUNCH BAR RETRACT / PARK: bat forward; FLAP FULL, MASTER SIM, ROLL STRG SEL: aft
    for (const id of ['ldg-gear', 'hook', 'launch-bar', 'park-brake']) expect(wdir(part(m, id, 'bat')).z).toBeLessThan(-0.2)
    // Joy_91 (PITCH, measured on the real unit) is the aft position, like the other three.
    for (const id of ['flap', 'master-arm', 'roll', 'pitch']) expect(wdir(part(m, id, 'bat')).z).toBeGreaterThan(0.2)
  })

  it('moves each toggle bat to a different orientation per position, towards its legend', () => {
    const m = buildThrottleModel()
    const toggles: [string, string, string[]][] = [
      ['launch-bar', 'bat', ['Joy_65', 'Joy_66']],
      ['hook', 'bat', ['Joy_67', 'Joy_68']],
      ['ldg-gear', 'bat', ['Joy_73', 'Joy_74']],
      ['park-brake', 'bat', ['Joy_75', 'Joy_76']],
      ['flap', 'bat', ['Joy_77', 'Joy_78', 'Joy_79']],
      ['roll', 'bat', ['Joy_86', 'Joy_87', 'Joy_88']],
      ['pitch', 'bat', ['Joy_89', 'Joy_90', 'Joy_91']],
      ['master-arm', 'bat', ['Joy_93', 'Joy_94', 'Joy_95']],
      ['rh-speedbrake', 'cap', ['Joy_3', 'Joy_4', 'Joy_5']],
      ['rh-boat', 'cap', ['Joy_22', 'Joy_23', 'Joy_24']],
      ['lh-toggle', 'bat', ['Joy_57', 'Joy_58', 'Joy_59']],
    ]
    for (const [id, name, keys] of toggles) {
      const dirs = keys.map((k) => {
        settle(m, st([k]))
        return wdir(part(m, id, name))
      })
      for (let i = 0; i < dirs.length; i++)
        for (let j = i + 1; j < dirs.length; j++) expect(dirs[i].angleTo(dirs[j]), `${id} ${keys[i]} vs ${keys[j]}`).toBeGreaterThan(0.1)
      // first key = forward legend (panel, grip Fwd) or Up (left grip toggle)
      if (id === 'lh-toggle') expect(dirs[0].y).toBeGreaterThan(dirs[dirs.length - 1].y)
      else expect(dirs[0].z, id).toBeLessThan(dirs[dirs.length - 1].z)
    }
  })

  it('keeps the right grip and its switches clear of the Slider and Dial in every lever and switch position', () => {
    const m = buildThrottleModel()
    const grip = m.object.getObjectByName('right-grip')!
    /** world-space vertices of every visible mesh under `o` */
    const points = (o: THREE.Object3D) => {
      const out: THREE.Vector3[] = []
      o.updateWorldMatrix(true, true)
      o.traverse((c) => {
        const mesh = c as THREE.Mesh
        if (!mesh.isMesh || !mesh.visible) return
        const pos = mesh.geometry.attributes.position
        for (let i = 0; i < pos.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld))
      })
      return out
    }
    const CELL = 0.02 // 2 mm columns (the model root scales by 0.01)
    const cell = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`
    let least = Infinity
    for (const [keys, rx] of [[['Joy_1'], 1], [[], 1], [[], 0]] as [string[], number][])
      for (const sb of ['Joy_3', 'Joy_4', 'Joy_5'])
        for (const v of [-1, -0.5, 0, 0.5, 1]) {
          settle(m, st([...keys, sb], { Joy_RXAxis: rx, Joy_UAxis: v, Joy_VAxis: v }))
          // lowest point of the grip in each column
          const low = new Map<string, number>()
          for (const q of points(grip)) {
            const k = cell(q.x, q.z)
            if (!(q.y >= (low.get(k) ?? Infinity))) low.set(k, q.y)
          }
          for (const id of ['slider', 'dial'])
            for (const p of points(part(m, id, 'swing'))) {
              // the grip's lowest point in this column and the ones round it
              let y = Infinity
              const cx = Math.floor(p.x / CELL)
              const cz = Math.floor(p.z / CELL)
              for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) y = Math.min(y, low.get(`${cx + i},${cz + j}`) ?? Infinity)
              if (y === Infinity) continue
              least = Math.min(least, y - p.y)
              expect(y - p.y, `${id} under the grip with ${keys} RX ${rx} ${sb} lever ${v}`).toBeGreaterThan(0.01)
            }
        }
    expect(least).toBeLessThan(Infinity)
  })

  it('keeps the speed brake T clear of the rocker above it, whichever way either is pushed', () => {
    const m = buildThrottleModel()
    const tee = part(m, 'rh-speedbrake', 'cap')
    const rocker = part(m, 'rh-coolie', 'cap')
    for (const sb of ['Joy_3', 'Joy_4', 'Joy_5'])
      for (const rk of [[], ['Joy_6'], ['Joy_7'], ['Joy_8'], ['Joy_9'], ['Joy_10']]) {
        settle(m, st([sb, ...rk]))
        const t = new THREE.Box3().setFromObject(tee, true)
        const r = new THREE.Box3().setFromObject(rocker, true)
        expect(t.intersectsBox(r), `${sb} with rocker ${rk}`).toBe(false)
      }
  })

  it('rolls the geared thumbwheel for Up / Down, leans it for Right / Left and clicks it in', () => {
    const m = buildThrottleModel()
    const spin = part(m, 'rh-side-5way', 'spin')
    const cap = part(m, 'rh-side-5way', 'cap')
    /** world position of the wheel's foremost tooth at rest */
    m.object.updateMatrixWorld(true)
    const front = spin.worldToLocal(new THREE.Vector3(0, 0, -1e3).add(wpos(spin))).normalize().multiplyScalar(14)
    const tooth = () => spin.localToWorld(front.clone())
    const rest = tooth()
    settle(m, st(['Joy_43']))
    expect(tooth().y, 'Up: the front teeth go up').toBeGreaterThan(rest.y + 0.02)
    settle(m, st(['Joy_27']))
    expect(tooth().y, 'Down: the front teeth go down').toBeLessThan(rest.y - 0.02)
    settle(m, st(['Joy_25']))
    expect(wdir(cap).z, 'Right leans it forward').toBeLessThan(-0.05)
    settle(m, st(['Joy_44']))
    expect(wdir(cap).z, 'Left leans it aft').toBeGreaterThan(0.05)
    settle(m, null)
    const out = wpos(cap).x
    settle(m, st(['Joy_26']))
    expect(wpos(cap).x, 'Push clicks it in').toBeLessThan(out - 0.005)
  })

  it('turns WING FOLD to each legend and tilts hats, the TDC and the wheels', () => {
    const m = buildThrottleModel()
    const knob = part(m, 'wing-fold', 'knob')
    const ang = ['Joy_69', 'Joy_70', 'Joy_71'].map((k) => {
      settle(m, st([k]))
      return knob.rotation.y
    })
    expect(ang[0]).toBeGreaterThan(ang[1])
    expect(ang[1]).toBeGreaterThan(ang[2])
    for (const [id, up, right] of [['rh-coolie', 'Joy_6', 'Joy_7'], ['lh-mic-hat', 'Joy_51', 'Joy_52'], ['rh-tdc', 'Joy_36', 'Joy_37']]) {
      const cap = part(m, id, 'cap')
      settle(m, st([]))
      const d0 = wdir(cap)
      settle(m, st([up]))
      expect(wdir(cap).y - d0.y, id).toBeGreaterThan(0.1)
      settle(m, st([up, right]))
      expect(wdir(cap).angleTo(d0), id).toBeGreaterThan(0.2)
    }
    const cap = part(m, 'rh-tdc', 'cap')
    settle(m, st([], { Joy_XAxis: 1, Joy_YAxis: 1 }))
    const d = wdir(cap)
    expect(d.x).toBeGreaterThan(0.1) // right
    expect(d.y).toBeLessThan(-0.1) // down
    const spin = part(m, 'lh-rotary', 'spin')
    settle(m, st([], { Joy_RZAxis: 1 }))
    expect(spin.rotation.y).toBeCloseTo((RIG.rotary.sign * RIG.rotary.deg * Math.PI) / 180, 6)
  })

  it('leans the Slider and Dial fins along their slots: forward (INCR) at -1, aft (DECR) at +1', () => {
    const m = buildThrottleModel()
    const panel = 0.93
    for (const [id, axis] of [['slider', 'Joy_UAxis'], ['dial', 'Joy_VAxis']] as const) {
      const swing = part(m, id, 'swing')
      const centre = wpos(m.controls[id])
      /** fin tip: the highest point of the lever, in world units */
      const tip = () => {
        const box = new THREE.Box3()
        let best = new THREE.Vector3(0, -Infinity, 0)
        swing.traverse((o) => {
          const mesh = o as THREE.Mesh
          if (!mesh.isMesh) return
          const p = mesh.geometry.attributes.position
          for (let i = 0; i < p.count; i++) {
            const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld)
            box.expandByPoint(v)
            if (v.y > best.y) best = v
          }
        })
        return { best, box }
      }
      settle(m, st([], { [axis]: 0 }))
      const mid = tip()
      // upright fin, well above the panel, over the slot; the lever stays inside the slot's width
      expect(mid.best.y, id).toBeGreaterThan(panel + 0.25)
      expect(Math.abs(mid.best.z - centre.z), id).toBeLessThan(0.08)
      expect(mid.box.max.x - mid.box.min.x, id).toBeLessThan(0.13)
      settle(m, st([], { [axis]: -1 }))
      const incr = tip()
      settle(m, st([], { [axis]: 1 }))
      const decr = tip()
      expect(incr.best.z, id).toBeLessThan(mid.best.z - 0.2)
      expect(decr.best.z, id).toBeGreaterThan(mid.best.z + 0.2)
      for (const t of [incr, decr]) expect(t.best.y, id).toBeGreaterThan(panel + 0.15)
      expect(swing.rotation.x).toBeCloseTo((RIG[id].sign * RIG[id].deg * Math.PI) / 180, 6)
    }
  })

  it('pushes held buttons into their surface', () => {
    const m = buildThrottleModel()
    m.object.updateMatrixWorld(true)
    const before = Object.fromEntries(['ag', 'panel-button', 'rh-top-button', 'lh-front-button'].map((id) => [id, wpos(m.controls[id])]))
    settle(m, st(['Joy_81', 'Joy_80', 'Joy_11', 'Joy_56']))
    expect(wpos(m.controls.ag).y).toBeLessThan(before.ag.y - 0.015)
    expect(wpos(m.controls['panel-button']).y).toBeLessThan(before['panel-button'].y - 0.01)
    expect(wpos(m.controls['rh-top-button']).x).toBeLessThan(before['rh-top-button'].x - 0.008) // thumb face faces +x
    expect(wpos(m.controls['lh-front-button']).z).toBeGreaterThan(before['lh-front-button'].z + 0.008) // front face faces -z
  })

  it('steps encoders once per rising edge and accumulates', () => {
    const m = buildThrottleModel()
    const knob = part(m, 'hdg', 'knob')
    const det = (18 * Math.PI) / 180
    settle(m, st(['Joy_98']))
    settle(m, st(['Joy_98'])) // still held: no new step
    expect(knob.rotation.y).toBeCloseTo(-det, 9)
    settle(m, st([]))
    settle(m, st(['Joy_98']))
    settle(m, st([]))
    settle(m, st(['Joy_98']))
    expect(knob.rotation.y).toBeCloseTo(-3 * det, 9)
    settle(m, st(['Joy_97']))
    expect(knob.rotation.y).toBeCloseTo(-2 * det, 9)
    settle(m, st(['Joy_97', 'Joy_99']))
    expect(knob.position.y).toBeLessThan(-1)
  })

  it('returns everything to the built pose on setInput(null), without NaN', () => {
    const m = buildThrottleModel()
    m.object.updateMatrixWorld(true)
    const built = Object.fromEntries(Object.entries(m.controls).map(([id, o]) => [id, wpos(o)]))
    const allKeys = winwingOrion2F15ex.controls.flatMap((c) => c.inputs.filter((i) => i.type === 'digital').map((i) => i.key))
    settle(m, st(allKeys, { Joy_RXAxis: -1, Joy_RYAxis: 0.3, Joy_XAxis: 1, Joy_YAxis: -1, Joy_ZAxis: 1, Joy_RZAxis: -1, Joy_UAxis: -1, Joy_VAxis: 1 }))
    m.object.traverse((o) => {
      for (const v of o.matrixWorld.elements) expect(Number.isNaN(v), o.name).toBe(false)
    })
    settle(m, null)
    for (const [id, p] of Object.entries(built)) expect(wpos(m.controls[id]).distanceTo(p), id).toBeLessThan(1e-6)
    expect(m.update!(1 / 60)).toBe(false)
  })
})
