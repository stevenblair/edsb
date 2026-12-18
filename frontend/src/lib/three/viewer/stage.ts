// Renderer, scene, lights, generated environment, ground (contact shadow + fading grid).
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

export const BG = 0x0b0f14

export interface Stage {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  /**
   * Resize ground, blob shadows and the shadow camera to the devices' footprint. `also` are
   * boxes the ground and shadows must reach too, without a contact shadow of their own (things
   * that hover).
   */
  fitGround(boxes: THREE.Box3[], also?: THREE.Box3[]): void
  dispose(): void
}

function blobTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(0,0,0,0.85)')
  grad.addColorStop(0.45, 'rgba(0,0,0,0.45)')
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Ground grid that fades out radially; drawn as thin anti-aliased lines in the shader. */
function gridMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color(0x3a4960) },
      uRadius: { value: 6 },
      uCell: { value: 0.5 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vPos = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uRadius; uniform float uCell;
      varying vec3 vPos;
      float grid(vec2 p, float cell) {
        vec2 g = abs(fract(p / cell - 0.5) - 0.5) / fwidth(p / cell);
        return 1.0 - min(min(g.x, g.y), 1.0);
      }
      void main() {
        float fine = grid(vPos.xz, uCell) * 0.35;
        float coarse = grid(vPos.xz, uCell * 4.0) * 0.6;
        float fade = 1.0 - smoothstep(uRadius * 0.25, uRadius, length(vPos.xz));
        float a = max(fine, coarse) * fade * 0.28;
        if (a < 0.003) discard;
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }`,
  })
}

export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, stencil: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.setClearColor(BG, 1)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(BG)

  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const envRT = pmrem.fromScene(room, 0.04)
  room.dispose()
  pmrem.dispose()
  scene.environment = envRT.texture
  scene.environmentIntensity = 0.42

  // Cool sky / warm-ish ground hemisphere, a strong key from the pilot's upper right, a soft fill
  // from the left and a cold rim from behind so black edges separate from the background.
  const hemi = new THREE.HemisphereLight(0xbcd2ff, 0x1a1410, 0.55)
  scene.add(hemi)
  const key = new THREE.DirectionalLight(0xfff1e0, 2.1)
  key.position.set(3, 7, 5)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.radius = 6
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.02
  scene.add(key, key.target)
  const fill = new THREE.DirectionalLight(0xa8c4ff, 0.6)
  fill.position.set(-6, 3, 3)
  scene.add(fill)
  const rim = new THREE.DirectionalLight(0x9fc6ff, 1.6)
  rim.position.set(-2, 4, -7)
  scene.add(rim)
  const rim2 = new THREE.DirectionalLight(0xffb070, 0.5)
  rim2.position.set(5, 2, -5)
  scene.add(rim2)

  // Ground: shadow catcher + blob contact shadows + fading grid. These see-through layers are
  // drawn before anything else see-through (negative render order): drawn after a glow (an engine
  // flame, which writes no depth), the shadow would darken it where they overlap, and light does
  // not darken in a shadow.
  const ground = new THREE.Group()
  ground.name = 'stage:ground'
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.45, depthWrite: false }),
  )
  shadowPlane.rotation.x = -Math.PI / 2
  shadowPlane.receiveShadow = true
  shadowPlane.renderOrder = -2
  ground.add(shadowPlane)
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), gridMaterial())
  grid.rotation.x = -Math.PI / 2
  grid.position.y = -0.001
  grid.renderOrder = -3
  ground.add(grid)
  const blobTex = blobTexture()
  const blobs: THREE.Mesh[] = []
  scene.add(ground)

  function fitGround(boxes: THREE.Box3[], also: THREE.Box3[] = []) {
    for (const b of blobs) {
      ground.remove(b)
      ;(b.material as THREE.Material).dispose()
      b.geometry.dispose()
    }
    blobs.length = 0
    const all = new THREE.Box3()
    for (const box of boxes) {
      if (box.isEmpty()) continue
      all.union(box)
      const size = box.getSize(new THREE.Vector3())
      const c = box.getCenter(new THREE.Vector3())
      const blob = new THREE.Mesh(
        new THREE.PlaneGeometry(size.x * 1.5 + 0.4, size.z * 1.5 + 0.4),
        new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.9 }),
      )
      blob.rotation.x = -Math.PI / 2
      blob.position.set(c.x, 0.002, c.z)
      blob.renderOrder = -1
      ground.add(blob)
      blobs.push(blob)
    }
    for (const box of also) if (!box.isEmpty()) all.union(box)
    if (all.isEmpty()) all.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 1, 1))
    const size = all.getSize(new THREE.Vector3())
    const c = all.getCenter(new THREE.Vector3())
    const r = Math.max(size.x, size.z, size.y) * 0.5
    const extent = Math.max(4, r * 5)
    shadowPlane.scale.set(extent * 2, extent * 2, 1)
    shadowPlane.position.set(c.x, 0, c.z)
    grid.scale.set(extent * 2.4, extent * 2.4, 1)
    grid.position.set(c.x, -0.001, c.z)
    ;(grid.material as THREE.ShaderMaterial).uniforms.uRadius.value = extent
    ;(grid.material as THREE.ShaderMaterial).uniforms.uCell.value = r > 6 ? 1 : 0.5

    const dir = key.position.clone().normalize()
    key.target.position.copy(c)
    key.position.copy(c).addScaledVector(dir, r * 4 + 4)
    const cam = key.shadow.camera
    const s = r * 1.6 + 0.5
    cam.left = -s
    cam.right = s
    cam.top = s
    cam.bottom = -s
    cam.near = 0.1
    cam.far = r * 10 + 12
    cam.updateProjectionMatrix()
    key.shadow.needsUpdate = true
  }

  return {
    renderer,
    scene,
    fitGround,
    dispose() {
      fitGround([])
      blobTex.dispose()
      shadowPlane.geometry.dispose()
      ;(shadowPlane.material as THREE.Material).dispose()
      grid.geometry.dispose()
      ;(grid.material as THREE.Material).dispose()
      envRT.dispose()
      key.shadow.map?.dispose()
      scene.clear()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
