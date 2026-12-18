// Stand-alone harness for the keyboard model (the keyboard, UK layout).
// URL params: az, el (deg; az 0 = from behind the keyboard looking back at the user, 180 = the
// user's view), dist, tx/ty/tz (target, units), fov, roll (deg), labels=1, hl=<controlId>,
// bg=<hex> (e.g. bg=f2f2f2 for product-photo matching), grid=0, exp, env, info=0.
// keys=Key_W,Key_Space holds those keys (applied and settled before __ready).
// tones=1 colours a sample set of bound keys by tone and dims the rest; tones=all binds every key.
// demo=1 loops a typing demonstration.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildKeyboardModel } from '../src/lib/three/keyboard'
import { keyboard } from '../src/lib/devices/keyboard'
import type { DeviceInputState, LabelTone } from '../src/lib/three/types'

const q = new URLSearchParams(location.search)
const num = (k: string, d: number) => (q.has(k) && q.get(k) !== '' && !Number.isNaN(Number(q.get(k))) ? Number(q.get(k)) : d)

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
  const grid = new THREE.GridHelper(8, 40, 0x1d2733, 0x141b24)
  grid.position.y = 0.0005
  scene.add(grid)
}

const t0build = performance.now()
const model = buildKeyboardModel()
const buildMs = performance.now() - t0build
scene.add(model.object)

let tris = 0
let meshes = 0
model.object.traverse((o) => {
  const m = o as THREE.Mesh
  if (!m.isMesh) return
  meshes++
  const g = m.geometry
  tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3
})
const missing = keyboard.controls.filter((c) => !model.controls[c.id]).map((c) => c.id)
const extra = Object.keys(model.controls).filter((id) => !keyboard.controls.some((c) => c.id === id))
const box = new THREE.Box3().setFromObject(model.object)
const size = box.getSize(new THREE.Vector3())
const info = document.getElementById('info')!
info.textContent =
  `triangles ${Math.round(tris)} | meshes ${meshes} | controls ${Object.keys(model.controls).length} | build ${buildMs.toFixed(0)} ms | ` +
  `size ${(size.x * 100).toFixed(1)} x ${(size.z * 100).toFixed(1)} x ${(size.y * 100).toFixed(1)} mm` +
  (missing.length ? ` | MISSING ${missing.join(',')}` : '') +
  (extra.length ? ` | EXTRA ${extra.join(',')}` : '')
console.log(info.textContent)
if (q.get('info') === '0') info.style.display = 'none'

const labels: [THREE.Object3D, THREE.Object3D][] = []
if (q.get('labels') === '1') {
  for (const [id, obj] of Object.entries(model.controls)) {
    const el = document.createElement('div')
    el.style.display = 'flex'
    el.style.alignItems = 'center'
    el.innerHTML = `<div class="dot"></div><div class="lbl">${id.replace(/^key-/, '')}</div>`
    const lbl = new CSS2DObject(el)
    lbl.center.set(0, 0.5)
    obj.getWorldPosition(lbl.position)
    scene.add(lbl)
    labels.push([lbl, obj])
  }
}
if (q.has('hl')) {
  model.controls[q.get('hl')!]?.traverse((c) => {
    const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
    if (m && 'emissive' in m) m.emissive.set(0xff8a1f), (m.emissiveIntensity = 0.4)
  })
}

// ---- tones: what the app would say is bound
const tonesParam = q.get('tones')
if (tonesParam) {
  const tones: Record<string, LabelTone> = {}
  const set = (tone: LabelTone, ids: string) => ids.split(' ').forEach((id) => (tones[`key-${id}`] = tone))
  if (tonesParam === 'all') {
    const cycle: LabelTone[] = ['flight', 'combat', 'ui', 'other', 'none']
    keyboard.controls.forEach((c, i) => (tones[c.id] = cycle[i % cycle.length]))
  } else {
    set('flight', 'w a s d q e r f x z left-shift left-ctrl space tab j l numpad-8 numpad-2 numpad-4 numpad-6')
    set('combat', '1 2 3 4 g h t y u n c v left-alt numpad-0 numpad-enter')
    set('ui', 'up-arrow down-arrow left-arrow right-arrow enter backspace f1 f2 f3 f4 page-up page-down')
    set('other', 'insert home delete end m comma period slash hash backslash context-menu f10 f11')
    set('none', 'k o p b numpad-5')
  }
  model.setTones?.(tones)
}

const camera = new THREE.PerspectiveCamera(num('fov', 32), window.innerWidth / window.innerHeight, 0.05, 100)
const target = new THREE.Vector3(num('tx', 0), num('ty', 0.1), num('tz', 0))
const az = THREE.MathUtils.degToRad(num('az', 180))
const el = THREE.MathUtils.degToRad(num('el', 50))
const dist = num('dist', 7.5)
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

// ---- held keys / demo
const held = (q.get('keys') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
if (held.length) {
  model.setInput!({ keys: new Set(held), axes: {} })
  for (let i = 0; i < 2000 && model.update!(1 / 60); i++);
}

/** Demo: [seconds, keys held]. */
const demo: [number, string[]][] = [
  ...'HELLO'.split('').flatMap((c): [number, string[]][] => [[0.14, [`Key_${c}`]], [0.1, []]]),
  [0.3, ['Key_Space']],
  [0.2, []],
  [0.6, ['Key_W']],
  [0.6, ['Key_W', 'Key_A']],
  [0.6, ['Key_W', 'Key_A', 'Key_LeftShift']],
  [0.4, ['Key_Enter']],
  [0.3, ['Key_Numpad_8']],
  [0.3, ['Key_Numpad_Enter']],
  [0.3, ['Key_UpArrow']],
  [0.3, ['Key_LeftArrow', 'Key_RightArrow']],
  [0.4, ['Key_Hash', 'Key_BackSlash', 'Key_Grave']],
  [0.8, []],
]
const demoLen = demo.reduce((a, s) => a + s[0], 0)
const demoOn = q.get('demo') === '1'
const t0 = performance.now()
let last = t0
function demoState(now: number): DeviceInputState {
  let t = ((now - t0) / 1000) % demoLen
  for (const [dur, keys] of demo) {
    if (t < dur) return { keys: new Set(keys), axes: {} }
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
  for (const [lbl, obj] of labels) obj.getWorldPosition(lbl.position)
  orbit.update()
  if (roll) camera.rotateZ(roll)
  renderer.render(scene, camera)
  labelRenderer.render(scene, camera)
}
frame()
renderer.setAnimationLoop(frame)
;(window as unknown as { __ready: boolean; __model: unknown }).__model = model
;(window as unknown as { __ready: boolean }).__ready = true
document.title = 'ready'
