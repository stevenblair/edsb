// For model tests: how rough a meshed surface is.
import * as THREE from 'three'

/**
 * How many triangles of a mesh face well away (over 35°) from the normals at their corners: folds,
 * which show as jagged, noisy edges where a creased surface was meshed more coarsely than its
 * creases (a smooth surface has next to none).
 */
export function foldCount(geo: THREE.BufferGeometry): number {
  const n = geo.getAttribute('normal')
  const p = geo.getAttribute('position')
  const idx = geo.getIndex()!
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const face = new THREE.Vector3()
  const corner = new THREE.Vector3()
  const m = new THREE.Vector3()
  const limit = Math.cos((35 * Math.PI) / 180)
  let folds = 0
  for (let t = 0; t < idx.count; t += 3) {
    const [i, j, k] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)]
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, j)
    c.fromBufferAttribute(p, k)
    face.subVectors(b, a).cross(m.subVectors(c, a))
    if (face.lengthSq() < 1e-10) continue
    face.normalize()
    corner.fromBufferAttribute(n, i).add(m.fromBufferAttribute(n, j)).add(m.fromBufferAttribute(n, k)).normalize()
    if (face.dot(corner) < limit) folds++
  }
  return folds
}
