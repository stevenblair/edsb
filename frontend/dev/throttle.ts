// Stand-alone harness for the WinWing Orion 2 / F-15EX throttle model.
// URL params: az, el (degrees; az 0 = from the pilot's seat, 90 = from the right), dist (units),
// labels=1 (draw each control id at its anchor), hl=<control id> (highlight one control),
// fov (degrees, default 35), roll (degrees), bg=light (pale background for photo comparisons).
// Pose (rig): keys=Joy_73,Joy_65 and axes=Joy_RXAxis:1;Joy_RYAxis:-1 apply a DeviceInputState and settle
// it before the page is marked ready (window.__ready, title "ready"); rest=1 applies the real unit's
// resting state, levers at IDLE (merged with keys/axes if both given); off=1 / off=r / off=l pulls
// both / the right / the left lever over the detent into OFF (OFF key held, axis +1); demo=1 loops a
// scripted demonstration. Lights: backlight=0..255, aa=1, ag=1 (as set in Settings).
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { buildThrottleModel } from '../src/lib/three/throttle'
import { winwingOrion2F15ex } from '../src/lib/devices/winwing-orion2-f15ex'
import type { DeviceInputState } from '../src/lib/three/types'

const q = new URLSearchParams(location.search)
const num = (k: string, d: number) => {
  const v = q.get(k)
  return v === null || v === '' || Number.isNaN(Number(v)) ? d : Number(v)
}

const host = document.getElementById('app') as HTMLDivElement
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.15
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
host.appendChild(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color(q.get('bg') === 'light' ? 0xbfae8a : 0x0b0f14)

// neutral studio lighting
scene.add(new THREE.HemisphereLight(0xdfe8f5, 0x30343a, 1.5))
const key = new THREE.DirectionalLight(0xffffff, 3.0)
// light=room: mostly overhead key, like the author's photos (short shadows, the well stays visible)
key.position.copy(q.get('light') === 'room' ? new THREE.Vector3(1, 8, 1.5) : new THREE.Vector3(3, 6, 4))
key.castShadow = true
key.shadow.mapSize.set(2048, 2048)
key.shadow.camera.left = -3
key.shadow.camera.right = 3
key.shadow.camera.top = 3
key.shadow.camera.bottom = -3
key.shadow.bias = -0.0004
scene.add(key)
const fill = new THREE.DirectionalLight(0xcfdcff, 1.3)
fill.position.set(-5, 3, 2)
scene.add(fill)
const rim = new THREE.DirectionalLight(0xffffff, 1.4)
rim.position.set(-2, 4, -6)
scene.add(rim)

const ground = new THREE.Mesh(
  new THREE.CircleGeometry(8, 64).rotateX(-Math.PI / 2),
  new THREE.ShadowMaterial({ opacity: 0.35 }),
)
ground.receiveShadow = true
scene.add(ground)

const model = buildThrottleModel()
if (q.has('backlight') || q.has('aa') || q.has('ag'))
  model.setLights!({
    stick: { base: { look: 'own', color: '#0000ff' }, rgb: { look: 'own', color: '#ff8a1f' }, hat: { look: 'own', color: '#ff0000' } },
    throttle: { backlight: q.has('backlight') ? num('backlight', 0) : null, aa: q.get('aa') === '1', ag: q.get('ag') === '1' },
  })
scene.add(model.object)

// sanity checks against the DeviceDef
const ids = winwingOrion2F15ex.controls.map((c) => c.id)
const missing = ids.filter((id) => !model.controls[id])
const extra = Object.keys(model.controls).filter((id) => !ids.includes(id))
let tris = 0
model.object.traverse((o) => {
  const m = o as THREE.Mesh
  if (!m.isMesh) return
  const g = m.geometry
  tris += (g.index ? g.index.count : g.attributes.position.count) / 3
})

const hl = q.get('hl')
if (hl && model.controls[hl]) {
  model.controls[hl].traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh) (m.material as THREE.MeshStandardMaterial).emissive.set(0x885500)
  })
}

// camera framing from the built (no-input) pose so every pose is shot from the same place
const box0 = new THREE.Box3().setFromObject(model.object)

// ---------------------------------------------------------------- pose from the URL
/** The author's unit read with nobody touching it. */
const REST: DeviceInputState = {
  keys: new Set(['Joy_4', 'Joy_23', 'Joy_30', 'Joy_31', 'Joy_58', 'Joy_65', 'Joy_67', 'Joy_71', 'Joy_73', 'Joy_75', 'Joy_79', 'Joy_88', 'Joy_91', 'Joy_95']),
  axes: { Joy_RXAxis: 1, Joy_RYAxis: 1, Joy_UAxis: 1, Joy_VAxis: -0.68, Joy_RZAxis: 0.27, Joy_XAxis: 0, Joy_YAxis: 0, Joy_ZAxis: 0 },
}
function urlState(): DeviceInputState | null {
  const rest = q.get('rest') === '1'
  const k = q.get('keys')
  const a = q.get('axes')
  const off = q.get('off')
  if (!rest && !k && !a && !off) return null
  const keys = new Set<string>(rest ? REST.keys : [])
  const axes: Record<string, number> = rest ? { ...REST.axes } : {}
  // keys=... replaces the rest keys of the controls it names only by adding; use rest=0 for a clean set
  for (const s of (k ?? '').split(',').map((x) => x.trim()).filter(Boolean)) keys.add(s)
  // OFF ("reverse"): lever lifted over the IDLE detent and pulled aft = axis +1 with the OFF key held
  if (off === '1' || off === 'r') {
    keys.add('Joy_1')
    axes.Joy_RXAxis = 1
  }
  if (off === '1' || off === 'l') {
    keys.add('Joy_2')
    axes.Joy_RYAxis = 1
  }
  for (const s of (a ?? '').split(';').filter(Boolean)) {
    const [n, v] = s.split(':')
    if (n && v !== undefined && !Number.isNaN(Number(v))) axes[n.trim()] = Number(v)
  }
  return { keys, axes }
}
const st = urlState()
if (st) {
  model.setInput?.(st)
  for (let i = 0; i < 2000 && model.update?.(1 / 60); i++);
}
// encoder clicks: enc=hdg:5 presses + five times (each a rising edge), enc=crs:-3 turns − three times
for (const spec of (q.get('enc') ?? '').split(',').filter(Boolean)) {
  const [id, nStr] = spec.split(':')
  const n = Number(nStr)
  const c = winwingOrion2F15ex.controls.find((x) => x.id === id)
  if (!c || !n) continue
  const key = c.inputs.find((i) => i.label === (n > 0 ? 'Turn +' : 'Turn −'))?.key
  if (!key) continue
  const base = st ?? { keys: new Set<string>(), axes: {} }
  for (let i = 0; i < Math.abs(n); i++) {
    model.setInput?.({ keys: new Set([...base.keys, key]), axes: base.axes })
    model.setInput?.(base)
  }
  for (let i = 0; i < 2000 && model.update?.(1 / 60); i++);
}

// ---------------------------------------------------------------- demo loop
type Step = { t: number; keys?: string[]; axes?: Record<string, number> }
const DEMO: Step[] = [
  { t: 1.2, keys: [...REST.keys], axes: REST.axes },
  { t: 1.2, keys: [...REST.keys, 'Joy_1', 'Joy_2'], axes: REST.axes }, // both levers in OFF ("reverse")
  { t: 1.2, keys: ['Joy_66', 'Joy_68', 'Joy_74', 'Joy_76', 'Joy_77', 'Joy_69'], axes: { Joy_RXAxis: -1, Joy_RYAxis: -1 } },
  { t: 1.2, keys: ['Joy_65', 'Joy_67', 'Joy_73', 'Joy_75', 'Joy_78', 'Joy_70'], axes: { Joy_RXAxis: 0, Joy_RYAxis: 0.3 } },
  { t: 1.2, keys: ['Joy_86', 'Joy_89', 'Joy_93', 'Joy_3', 'Joy_22', 'Joy_57'], axes: { Joy_RXAxis: -1, Joy_RYAxis: 1, Joy_UAxis: -1, Joy_VAxis: 1 } },
  { t: 1.2, keys: ['Joy_87', 'Joy_90', 'Joy_94', 'Joy_5', 'Joy_24', 'Joy_59', 'Joy_6', 'Joy_12', 'Joy_17', 'Joy_43', 'Joy_28', 'Joy_51'], axes: { Joy_RXAxis: 1, Joy_RYAxis: -1, Joy_XAxis: 1, Joy_YAxis: -1, Joy_ZAxis: 1, Joy_RZAxis: -1 } },
  { t: 1.2, keys: ['Joy_81', 'Joy_82', 'Joy_80', 'Joy_92', 'Joy_96', 'Joy_11', 'Joy_50', 'Joy_56', 'Joy_8', 'Joy_9'], axes: { Joy_XAxis: -1, Joy_YAxis: 1, Joy_ZAxis: -1, Joy_RZAxis: 1, Joy_UAxis: 0, Joy_VAxis: 0 } },
]
const demo = q.get('demo') === '1'
let demoT = 0
let demoI = -1
let encTick = 0
function demoStep(dt: number) {
  demoT += dt
  let acc = 0
  const total = DEMO.reduce((s, x) => s + x.t, 0)
  const t = demoT % total
  let i = 0
  for (; i < DEMO.length; i++) {
    acc += DEMO[i].t
    if (t < acc) break
  }
  // encoders: click + every 0.3 s
  const tick = Math.floor(demoT / 0.3)
  const encKey = tick !== encTick && tick % 2 === 0 ? ['Joy_84', 'Joy_98', 'Joy_101', 'Joy_104'] : []
  encTick = tick
  if (i !== demoI || encKey.length || tick % 2 === 1) {
    demoI = i
    const s = DEMO[Math.min(i, DEMO.length - 1)]
    model.setInput?.({ keys: new Set([...(s.keys ?? []), ...encKey]), axes: s.axes ?? {} })
  }
}
;(window as unknown as { __ready: boolean }).__ready = true
document.title = 'ready'

const box = box0
const centre = box.getCenter(new THREE.Vector3())
const size = box.getSize(new THREE.Vector3()).length()

const camera = new THREE.PerspectiveCamera(num('fov', 35), window.innerWidth / window.innerHeight, 0.05, 100)
const az = THREE.MathUtils.degToRad(num('az', 30))
const el = THREE.MathUtils.degToRad(num('el', 25))
const dist = num('dist', size * 1.75)
const tx = num('tx', centre.x)
const ty = num('ty', centre.y)
const tz = num('tz', centre.z)
const target = new THREE.Vector3(tx, ty, tz)
camera.position.set(
  target.x + dist * Math.cos(el) * Math.sin(az),
  target.y + dist * Math.sin(el),
  target.z + dist * Math.cos(el) * Math.cos(az),
)
const controls = new OrbitControls(camera, renderer.domElement)
controls.target.copy(target)
controls.update()
// roll (degrees) tilts the camera about its view axis to match hand-held photos (disables orbiting)
const roll = THREE.MathUtils.degToRad(num('roll', 0))
if (roll) {
  controls.enabled = false
  camera.lookAt(target)
  camera.rotateZ(roll)
}

const info = document.getElementById('info') as HTMLDivElement
info.textContent =
  `triangles: ${Math.round(tris)}  controls: ${Object.keys(model.controls).length}/${ids.length}` +
  (missing.length ? `\nMISSING: ${missing.join(', ')}` : '') +
  (extra.length ? `\nEXTRA: ${extra.join(', ')}` : '')
console.log(info.textContent)
if (q.get('info') === '0') info.style.display = 'none'

// labels
const labelHost = document.getElementById('labels') as HTMLDivElement
const showLabels = q.get('labels') === '1'
const labelEls: { el: HTMLDivElement; dot: HTMLDivElement; obj: THREE.Object3D }[] = []
if (showLabels) {
  for (const [id, obj] of Object.entries(model.controls)) {
    const el = document.createElement('div')
    el.className = 'lbl'
    el.textContent = id
    const dot = document.createElement('div')
    dot.className = 'dot'
    labelHost.append(dot, el)
    labelEls.push({ el, dot, obj })
  }
}
const tmp = new THREE.Vector3()

let last = performance.now()
function frame() {
  const now = performance.now()
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (demo) demoStep(dt)
  model.update?.(dt)
  if (controls.enabled) controls.update()
  renderer.render(scene, camera)
  if (showLabels) {
    const w = window.innerWidth
    const h = window.innerHeight
    for (const { el, dot, obj } of labelEls) {
      obj.getWorldPosition(tmp).project(camera)
      const x = (tmp.x * 0.5 + 0.5) * w
      const y = (-tmp.y * 0.5 + 0.5) * h
      el.style.left = `${x}px`
      el.style.top = `${y - 4}px`
      dot.style.left = `${x}px`
      dot.style.top = `${y}px`
    }
  }
  requestAnimationFrame(frame)
}
frame()

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})
