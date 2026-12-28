// Stand-alone harness for the stick model.
// URL params: az, el (deg; az 0 = in front of the stick looking back at it, 180 = pilot's view),
// dist, tx/ty/tz (target, units; `target` = ty), fov, roll (deg), labels=1, hl=<controlId>,
// omni=1 (on the Omni Throttle Adapter), hand=left, cam=x,y,z (mm; overrides az/el/dist),
// bg=<hex> (e.g. bg=f2f2f2 for product-photo matching), grid=0, exp.
// Pose: keys=Joy_1,Joy_6  axes=Joy_XAxis:0.8;Joy_YAxis:-1  (applied and settled before __ready),
// clicks=Joy_23,Joy_23 (key pulses, e.g. En1 detents), demo=1 (looping scripted demonstration).
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildStickModel } from '../src/lib/three/stick'
import { vkbGladiatorEvo } from '../src/lib/devices/vkb-gladiator-evo'
import type { DeviceInputState } from '../src/lib/three/types'

const q = new URLSearchParams(location.search)
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d)

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = num('exp', 1.25)
document.body.appendChild(renderer.domElement)

const labelRenderer = new CSS2DRenderer()
labelRenderer.setSize(window.innerWidth, window.innerHeight)
Object.assign(labelRenderer.domElement.style, { position: 'fixed', inset: '0', pointerEvents: 'none' })
document.body.appendChild(labelRenderer.domElement)

const scene = new THREE.Scene()
const bg = q.get('bg')
scene.background = new THREE.Color(bg ? `#${bg}` : '#0b0f14')
const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = num('env', 0.35)

scene.add(new THREE.HemisphereLight(0xc8d4e6, 0x1a1d22, 0.7))
const key = new THREE.DirectionalLight(0xfff4e8, 3.0)
key.position.set(-3, 6, -4)
key.castShadow = true
key.shadow.mapSize.set(2048, 2048)
key.shadow.camera.left = key.shadow.camera.bottom = -3
key.shadow.camera.right = key.shadow.camera.top = 3
key.shadow.camera.near = 1
key.shadow.camera.far = 15
key.shadow.bias = -0.0004
key.shadow.normalBias = 0.02
key.shadow.radius = 4
scene.add(key)
const fill = new THREE.DirectionalLight(0xdfe8ff, 1.3)
fill.position.set(5, 3, 3)
scene.add(fill)
const rim = new THREE.DirectionalLight(0xbfd6ff, 2.0)
rim.position.set(1, 4, 6)
scene.add(rim)

const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.45 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)
if (q.get('grid') !== '0') {
  const grid = new THREE.GridHelper(6, 30, 0x1d2733, 0x141b24)
  grid.position.y = 0.0005
  scene.add(grid)
}

const model = buildStickModel({ leftHand: q.get('hand') === 'left', omni: q.get('omni') === '1' })
scene.add(model.object)

let tris = 0
model.object.traverse((o) => {
  const m = o as THREE.Mesh
  if (!m.isMesh) return
  const g = m.geometry
  tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3
})
const missing = vkbGladiatorEvo.controls.filter((c) => !model.controls[c.id]).map((c) => c.id)
const extra = Object.keys(model.controls).filter((id) => !vkbGladiatorEvo.controls.some((c) => c.id === id))
const info = document.getElementById('info')!
info.textContent =
  `triangles ${Math.round(tris)} | controls ${Object.keys(model.controls).length}` +
  (missing.length ? ` | MISSING ${missing.join(',')}` : '') +
  (extra.length ? ` | EXTRA ${extra.join(',')}` : '')
if (q.get('info') === '0') info.style.display = 'none'

const labels: [THREE.Object3D, THREE.Object3D][] = []
if (q.get('labels') === '1') {
  for (const [id, obj] of Object.entries(model.controls)) {
    const el = document.createElement('div')
    el.style.display = 'flex'
    el.style.alignItems = 'center'
    el.innerHTML = `<div class="dot"></div><div class="lbl">${id}</div>`
    const lbl = new CSS2DObject(el)
    lbl.center.set(0, 0.5)
    // keep the label unscaled and unrotated: attach at the anchor's world position
    const p = new THREE.Vector3()
    obj.getWorldPosition(p)
    lbl.position.copy(p)
    scene.add(lbl)
    labels.push([lbl, obj])
  }
}
if (q.has('hl')) {
  const o = model.controls[q.get('hl')!]
  o?.traverse((c) => {
    const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
    if (m && 'emissive' in m) m.emissive.set(0x2a6cff), (m.emissiveIntensity = 0.8)
  })
}

const camera = new THREE.PerspectiveCamera(num('fov', 32), window.innerWidth / window.innerHeight, 0.05, 100)
const target = new THREE.Vector3(num('tx', 0), num('ty', num('target', 1.35)), num('tz', 0))
const az = THREE.MathUtils.degToRad(num('az', 30))
const el = THREE.MathUtils.degToRad(num('el', 20))
const dist = num('dist', 7.5)
camera.position.set(
  target.x - Math.sin(az) * Math.cos(el) * dist,
  target.y + Math.sin(el) * dist,
  target.z - Math.cos(az) * Math.cos(el) * dist,
)
if (q.has('cam')) camera.position.fromArray(q.get('cam')!.split(',').map((v) => Number(v) / 100))
const orbit = new OrbitControls(camera, renderer.domElement)
orbit.target.copy(target)
orbit.enableDamping = true
orbit.update()
const roll = THREE.MathUtils.degToRad(num('roll', 0))

addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
  labelRenderer.setSize(window.innerWidth, window.innerHeight)
})

// ---- input pose / demo
const parseState = (keys: string, axes: string): DeviceInputState => ({
  keys: new Set(keys.split(',').filter(Boolean)),
  axes: Object.fromEntries(
    axes
      .split(';')
      .filter(Boolean)
      .map((kv) => kv.split(':'))
      .map(([k, v]) => [k, Number(v)]),
  ),
})
const posed = q.has('keys') || q.has('axes') || q.has('clicks')
if (posed) {
  const s = parseState(q.get('keys') ?? '', q.get('axes') ?? '')
  for (const k of (q.get('clicks') ?? '').split(',').filter(Boolean)) {
    model.setInput!({ keys: new Set([...s.keys, k]), axes: s.axes })
    model.setInput!(s)
  }
  model.setInput!(s)
  for (let i = 0; i < 2000 && model.update!(1 / 60); i++);
}

/** Demo script: [seconds, keys, axes] steps; axes may be functions of the step's time. */
type Step = [number, string[], Record<string, number | ((t: number) => number)>]
const circle = (ph: number) => (t: number) => Math.sin((t / 4) * Math.PI * 2 + ph)
const demo: Step[] = [
  [4, [], { Joy_XAxis: circle(0), Joy_YAxis: circle(Math.PI / 2) }],
  [3, [], { Joy_RZAxis: (t) => Math.sin((t / 3) * Math.PI * 2) }],
  [3, [], { Joy_ZAxis: (t) => -Math.cos((t / 3) * Math.PI * 2) }],
  [0.8, ['Joy_1'], {}],
  [0.8, ['Joy_1', 'Joy_2'], {}],
  [0.5, [], {}],
  [0.8, ['Joy_21'], {}],
  [0.8, ['Joy_22'], {}],
  ...(['Up', 'Right', 'Down', 'Left'] as const).map((d): Step => [0.6, [`Joy_POV1${d}`], {}]),
  [2, [], { Joy_RXAxis: circle(0), Joy_RYAxis: circle(Math.PI / 2) }],
  ...[6, 11, 16].flatMap((first) => [0, 1, 2, 3, 4].map((i): Step => [0.5, [`Joy_${first + i}`], {}])),
  ...[3, 4, 5, 28, 27, 29].map((n): Step => [0.5, [`Joy_${n}`], {}]),
  [0.6, ['Joy_25'], {}], // Sw1 up
  [0.6, ['Joy_26'], {}], // Sw1 down
  ...Array.from({ length: 4 }, (): Step => [0.25, ['Joy_23'], {}]).flatMap((s) => [s, [0.15, [], {}] as Step]), // En1
  ...Array.from({ length: 4 }, (): Step => [0.25, ['Joy_24'], {}]).flatMap((s) => [s, [0.15, [], {}] as Step]),
  [1, [], {}],
]
const demoLen = demo.reduce((a, s) => a + s[0], 0)
const demoOn = q.get('demo') === '1'
const t0 = performance.now()
let last = t0
function demoState(now: number): DeviceInputState {
  let t = ((now - t0) / 1000) % demoLen
  for (const [dur, keys, axes] of demo) {
    if (t < dur) {
      const a: Record<string, number> = { Joy_ZAxis: -0.354 }
      for (const [k, v] of Object.entries(axes)) a[k] = typeof v === 'function' ? v(t) : v
      return { keys: new Set(keys), axes: a }
    }
    t -= dur
  }
  return { keys: new Set(), axes: {} }
}

function frame() {
  const now = performance.now()
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (demoOn) model.setInput!(demoState(now))
  model.update!(dt)
  for (const [lbl, obj] of labels) {
    model.object.updateMatrixWorld()
    obj.getWorldPosition(lbl.position)
  }
  orbit.update()
  if (roll) camera.rotateZ(roll)
  renderer.render(scene, camera)
  labelRenderer.render(scene, camera)
}
frame()
renderer.setAnimationLoop(frame)
;(window as unknown as { __ready: boolean }).__ready = true
