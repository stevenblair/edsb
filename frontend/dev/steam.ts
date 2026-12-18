// Stand-alone harness for the Steam Controller (2026) model, to look at it from any side (the app's
// camera never goes underneath, where its grip buttons are).
// URL params: az, el (deg; az 0 = from the front looking back at it, 180 = the player's view;
// el -60 looks up at the underside), dist, tx/ty/tz (target, units), fov, bg=<hex>, exp,
// keys=SteamGrip_R4,SteamQAM (held, run until still before __ready).
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildSteamControllerModel } from '../src/lib/three/steam-controller'

const q = new URLSearchParams(location.search)
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d)

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = num('exp', 1.25)
document.body.appendChild(renderer.domElement)

const scene = new THREE.Scene()
const bg = q.get('bg')
scene.background = new THREE.Color(bg ? `#${bg}` : '#0b0f14')
const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.35
scene.add(new THREE.HemisphereLight(0xc8d4e6, 0x3a3f48, 0.9))
const key = new THREE.DirectionalLight(0xfff4e8, 2.6)
key.position.set(-3, 6, -4)
scene.add(key)
// Light from below too, so the underside reads as in a photo.
const under = new THREE.DirectionalLight(0xdfe8ff, 1.6)
under.position.set(2, -5, 3)
scene.add(under)

const model = buildSteamControllerModel()
scene.add(model.object)

const camera = new THREE.PerspectiveCamera(num('fov', 30), window.innerWidth / window.innerHeight, 0.05, 100)
const target = new THREE.Vector3(num('tx', 0), num('ty', 0.25), num('tz', 0))
const az = THREE.MathUtils.degToRad(num('az', 180))
const el = THREE.MathUtils.degToRad(num('el', 35))
const dist = num('dist', 4.2)
camera.position.set(target.x - Math.sin(az) * Math.cos(el) * dist, target.y + Math.sin(el) * dist, target.z - Math.cos(az) * Math.cos(el) * dist)
const orbit = new OrbitControls(camera, renderer.domElement)
orbit.target.copy(target)
orbit.update()

const keys = (q.get('keys') ?? '').split(',').filter(Boolean)
model.setInput?.({ keys: new Set(keys), axes: {} })
let frames = 0
renderer.setAnimationLoop(() => {
  const moving = model.update?.(1 / 60) ?? false
  orbit.update()
  renderer.render(scene, camera)
  if (++frames > 30 && !moving) (window as unknown as { __ready: boolean }).__ready = true
})
