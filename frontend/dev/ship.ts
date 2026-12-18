// Stand-alone harness for the ship models (three/ship.ts): ship=sidewinder for the Sidewinder
// (default the Mandalay).
// URL params: az, el (degrees; az 0 = from behind the ship, where the pilot sits), dist (units),
// fov (default 35). Commands, each -1..1: pitch, roll, yaw, lateral, vertical, ahead, throttle
// (omit throttle for "no throttle axis"); forwardonly=1.
// press=LandingGearToggle,UseBoostJuice presses those actions once (a rising edge each);
// held=PrimaryFire keeps actions held; hold=ToggleCargoScoop marks actions as hold-type bindings.
// then=UseBoostJuice@6.5 presses an action that many seconds into the run;
// t=<seconds> advances the model that long before the page is marked ready (default 3);
// run=1 keeps animating in real time.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { buildShipModel, type ShipKind } from '../src/lib/three/ship'
import type { ShipControls } from '../src/lib/ship/controls'

const q = new URLSearchParams(location.search)
const num = (k: string, d: number) => {
  const v = q.get(k)
  return v === null || v === '' || Number.isNaN(Number(v)) ? d : Number(v)
}
const list = (k: string) =>
  (q.get(k) ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

const host = document.getElementById('app') as HTMLDivElement
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05
renderer.shadowMap.enabled = true
host.appendChild(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color(q.get('bg') === 'light' ? 0x6b7684 : 0x0b0f14)
scene.add(new THREE.HemisphereLight(0xbcd2ff, 0x1a1410, 0.9))
const key = new THREE.DirectionalLight(0xfff1e0, 2.4)
key.position.set(3, 7, 5)
key.castShadow = true
key.shadow.mapSize.set(2048, 2048)
for (const [k, v] of [['left', -4], ['right', 4], ['top', 4], ['bottom', -4]] as const) key.shadow.camera[k] = v
scene.add(key)
const fill = new THREE.DirectionalLight(0xa8c4ff, 0.9)
fill.position.set(-6, 3, 3)
scene.add(fill)
const rim = new THREE.DirectionalLight(0x9fc6ff, 1.6)
rim.position.set(-2, 4, -7)
scene.add(rim)
const ground = new THREE.Mesh(new THREE.CircleGeometry(9, 64).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.35 }))
ground.receiveShadow = true
scene.add(ground)

const ship = buildShipModel((q.get('ship') as ShipKind) === 'sidewinder' ? 'sidewinder' : 'mandalay')
ship.object.position.set(0, 1.5, 0)
scene.add(ship.object)

const controls = (held: string[]): ShipControls => ({
  pitch: num('pitch', 0),
  roll: num('roll', 0),
  yaw: num('yaw', 0),
  lateral: num('lateral', 0),
  vertical: num('vertical', 0),
  ahead: num('ahead', 0),
  throttle: q.has('throttle') ? num('throttle', 0) : null,
  forwardOnly: q.get('forwardonly') === '1',
  held: new Set(held),
  holdActions: new Set(list('hold')),
  devices: 'harness',
})
const held = list('held')
// The first state is the baseline (no edges); the second carries the presses.
ship.setControls(controls(held))
ship.setControls(controls([...held, ...list('press')]))
ship.setControls(controls(held))
// then=UseBoostJuice@6.5 presses an action that many seconds into the run (comma-separated).
const later = list('then')
  .map((x) => x.split('@'))
  .map(([action, at]) => ({ action, at: Number(at), done: false }))
const settle = num('t', 3)
for (let t = 0; t < settle; t += 1 / 60) {
  for (const l of later)
    if (!l.done && t >= l.at) {
      l.done = true
      ship.setControls(controls([...held, l.action]))
      ship.setControls(controls(held))
    }
  ship.update(1 / 60)
}

const camera = new THREE.PerspectiveCamera(num('fov', 35), window.innerWidth / window.innerHeight, 0.05, 200)
const az = THREE.MathUtils.degToRad(num('az', -25))
const el = THREE.MathUtils.degToRad(num('el', 25))
const dist = num('dist', 9)
const target = new THREE.Vector3(0, 1.5, 0)
camera.position.copy(target).add(new THREE.Vector3().setFromSphericalCoords(dist, Math.PI / 2 - el, az))
const orbit = new OrbitControls(camera, renderer.domElement)
orbit.target.copy(target)
orbit.update()

let tris = 0
ship.object.traverse((o) => {
  const m = o as THREE.Mesh
  if (!m.isMesh) return
  tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3
})
const info = document.getElementById('info')!
info.textContent = `Mandalay  ${Math.round(tris)} triangles  size ${ship.size.x.toFixed(2)} x ${ship.size.y.toFixed(2)} x ${ship.size.z.toFixed(2)} units`

let last = performance.now()
function frame(now: number) {
  if (q.get('run') === '1') ship.update(Math.min(0.05, (now - last) / 1000))
  last = now
  renderer.render(scene, camera)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight)
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
})
;(window as unknown as { __ready: boolean }).__ready = true
document.title = 'ready'
