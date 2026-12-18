// Stand-alone harness for the mouse model.
// URL params: az, el (deg; az 0 = in front of the mouse looking back at it, 180 = the user's view,
// 90 = from the thumb side), dist, tx/ty/tz (target, units; `target` = ty), fov, roll (deg),
// labels=1, hl=<controlId>, bg=<hex> (e.g. bg=ffffff for product-photo matching), grid=0, exp, env,
// wire=1 (wireframe).
// Pose: keys=Mouse_1,Mouse_4  axes=Mouse_XAxis:0.8;Mouse_ZAxis:1  (applied and run for `settle`
// frames, default 600 or until still, before __ready), demo=1 (looping scripted demonstration).
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildMouseModel } from '../src/lib/three/mouse'
import { mouse } from '../src/lib/devices/mouse'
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
key.shadow.camera.left = key.shadow.camera.bottom = -2
key.shadow.camera.right = key.shadow.camera.top = 2
key.shadow.camera.near = 1
key.shadow.camera.far = 15
key.shadow.bias = -0.0004
key.shadow.normalBias = 0.01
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
  const grid = new THREE.GridHelper(4, 40, 0x1d2733, 0x141b24)
  grid.position.y = 0.0005
  scene.add(grid)
}

const model = buildMouseModel()
scene.add(model.object)

let tris = 0
model.object.traverse((o) => {
  const m = o as THREE.Mesh
  if (!m.isMesh) return
  const g = m.geometry
  tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3
  if (q.get('wire') === '1') for (const mat of Array.isArray(m.material) ? m.material : [m.material]) (mat as THREE.MeshStandardMaterial).wireframe = true
})
const box = new THREE.Box3().setFromObject(model.object)
const size = box.getSize(new THREE.Vector3())
const missing = mouse.controls.filter((c) => !model.controls[c.id]).map((c) => c.id)
const extra = Object.keys(model.controls).filter((id) => !mouse.controls.some((c) => c.id === id))
const info = document.getElementById('info')!
info.textContent =
  `triangles ${Math.round(tris)} | controls ${Object.keys(model.controls).length}` +
  ` | ${(size.z * 100).toFixed(1)} x ${(size.x * 100).toFixed(1)} x ${(size.y * 100).toFixed(1)} mm` +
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
    obj.getWorldPosition(lbl.position)
    scene.add(lbl)
    labels.push([lbl, obj])
  }
}
if (q.has('hl')) {
  model.controls[q.get('hl')!]?.traverse((c) => {
    const mat = (c as THREE.Mesh).material
    for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) {
      const s = m as THREE.MeshStandardMaterial
      if (s.emissive) s.emissive.set(0x2a6cff), (s.emissiveIntensity = 0.8)
    }
  })
}

const camera = new THREE.PerspectiveCamera(num('fov', 30), window.innerWidth / window.innerHeight, 0.05, 100)
const target = new THREE.Vector3(num('tx', 0), num('ty', num('target', 0.22)), num('tz', 0))
const az = THREE.MathUtils.degToRad(num('az', 140))
const el = THREE.MathUtils.degToRad(num('el', 32))
const dist = num('dist', 3.6)
camera.position.set(
  target.x - Math.sin(az) * Math.cos(el) * dist,
  target.y + Math.sin(el) * dist,
  target.z - Math.cos(az) * Math.cos(el) * dist,
)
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
if (q.has('keys') || q.has('axes')) {
  model.setInput!(parseState(q.get('keys') ?? '', q.get('axes') ?? ''))
  // a rolling wheel never comes to rest, so this is also capped
  for (let i = 0, n = num('settle', 600); i < n && model.update!(1 / 60); i++);
}

/** Demo script: [seconds, keys, axes] steps; axes may be functions of the step's time. */
type Step = [number, string[], Record<string, number | ((t: number) => number)>]
const circle = (ph: number) => (t: number) => Math.sin((t / 3) * Math.PI * 2 + ph)
const demo: Step[] = [
  [3, [], { Mouse_XAxis: circle(0), Mouse_YAxis: circle(Math.PI / 2) }],
  [0.5, [], {}],
  ...(['Mouse_1', 'Mouse_2', 'Mouse_3', 'Mouse_5', 'Mouse_4'] as const).flatMap((k): Step[] => [[0.5, [k], {}], [0.3, [], {}]]),
  [1.5, [], { Mouse_ZAxis: 1 }],
  [0.4, [], {}],
  [1.5, [], { Mouse_ZAxis: -1 }],
  [0.4, [], {}],
  ...Array.from({ length: 5 }, (): Step[] => [[0.1, [], { Mouse_ZAxis: 1 }], [0.2, [], {}]]).flat(),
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
      const a: Record<string, number> = {}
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
