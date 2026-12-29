// Stand-alone harness for the VKB STECS models.
// URL params: id (ED id, default 231D0136), az, el (degrees; az 0 = from the pilot's seat, 90 = from the
// right), dist (units), tx/ty/tz (what to look at), labels=1 (each control id at its anchor), hl=<control
// id>, fov, bg=light. Pose: keys=Joy_9,Joy_13 and axes=Joy_ZAxis:1;Joy_XAxis:-1.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { buildStecsModel } from '../src/lib/three/stecs'
import { deviceById } from '../src/lib/devices'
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

const def = deviceById(q.get('id') ?? '231D0136')!
const model = buildStecsModel(def)
scene.add(model.object)

// sanity checks against the DeviceDef
const ids = def.controls.map((c) => c.id)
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
function urlState(): DeviceInputState | null {
  const k = q.get('keys')
  const a = q.get('axes')
  if (!k && !a) return null
  const axes: Record<string, number> = {}
  for (const s of (a ?? '').split(';').filter(Boolean)) {
    const [n, v] = s.split(':')
    axes[n.trim()] = Number(v)
  }
  return { keys: new Set((k ?? '').split(',').filter(Boolean)), axes }
}
const st = urlState()
if (st) {
  model.setInput?.(st)
  for (let i = 0; i < 2000 && model.update?.(1 / 60); i++);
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
