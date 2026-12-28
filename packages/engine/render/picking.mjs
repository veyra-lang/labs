import { Vec2, Vec3, Mat4, Ray } from './math.mjs'
import { Layers } from './scene.mjs'

// Work in mesh coordinates to preserve meaningful face normals even with
// nonuniform parent scales. Compute the distance in world units only on hits.
export class Raycaster {
  constructor(origin, direction, near = 0, far = Infinity) {
    this.ray = new Ray(origin, direction)
    this.layers = new Layers()
    this.near = near
    this.far = far
    this.inverse = new Mat4()
    this.world = new Mat4()
    this.local = new Ray()
    this.corner = [new Vec3(), new Vec3(), new Vec3()]
    this.spot = new Vec3()
    this.screen = new Vec3()
  }
  set(origin, direction) {
    this.ray.set(origin, direction)
    return this
  }
  setFromCamera(uv, camera) {
    camera.updateWorldMatrix(true, false)
    const { origin, direction } = this.ray
    if (camera.isPerspectiveCamera) {
      origin.setFromMatrixPosition(camera.matrixWorld)
      direction.set(uv.x, uv.y, 0).unproject(camera).sub(origin).normalize()
    } else if (camera.isOrthographicCamera) {
      origin.set(uv.x, uv.y, camera.projectionMatrix.elements[14]).unproject(camera)
      direction.set(0, 0, -1).transformDirection(camera.matrixWorld)
    } else throw TypeError('Expected a perspective or orthographic camera')
    return this
  }
  intersectObject(root, recursive = true, hits = []) {
    return this.intersectObjects([root], recursive, hits)
  }
  intersectObjects(roots, recursive = true, hits = []) {
    for (const root of roots) {
      root.updateWorldMatrix(true, recursive)
      this.visit(root, recursive, hits)
    }
    hits.sort((a, b) => a.distance - b.distance)
    return hits
  }
  visit(node, recursive, hits) {
    if (!node.visible) return
    if (node.isMesh && this.layers.test(node.layers) && node.geometry?.attributes.position) {
      if (node.instanceMatrix) {
        for (let i = 0; i < node.count; i++) {
          node.getMatrixAt(i, this.world)
          this.test(node, this.world.premultiply(node.matrixWorld), i, hits)
        }
      } else this.test(node, node.matrixWorld, undefined, hits)
    }
    if (recursive) for (const child of node.children) this.visit(child, true, hits)
  }
  test(node, world, instanceId, hits) {
    if (!world.signedVolume()) return
    const ray = this.local.copy(this.ray).applyMatrix4(this.inverse.copy(world).invert())
    const geo = node.geometry
    if (!ray.intersectBox(geo.boundingBox ?? geo.computeBoundingBox(), this.spot)) return
    const index = geo.index?.array,
      attrs = geo.attributes,
      position = attrs.position
    const { start, count } = geo.drawRange,
      end = Math.min(start + count, index?.length ?? position.count)
    const [a, b, c] = this.corner
    for (let j = start; j + 2 < end; j += 3) {
      const u = index ? index[j] : j,
        v = index ? index[j + 1] : j + 1,
        w = index ? index[j + 2] : j + 2
      let mat = node.material,
        slot = 0
      if (Array.isArray(mat)) {
        const group = geo.groups.find(g => j >= g.start && j < g.start + g.count)
        if (!group) continue
        slot = group.materialIndex
        mat = mat[slot]
      }
      if (!mat?.visible) continue
      a.fromBufferAttribute(position, u)
      b.fromBufferAttribute(position, v)
      c.fromBufferAttribute(position, w)
      const hit =
        mat.side === 'back'
          ? ray.intersectTriangle(a, c, b, true, this.spot)
          : ray.intersectTriangle(a, b, c, mat.side !== 'both', this.spot)
      if (!hit) continue
      const point = hit.clone().applyMatrix4(world),
        distance = point.distanceTo(this.ray.origin)
      if (distance < this.near || distance > this.far) continue
      const ab = b.clone().sub(a),
        ac = c.clone().sub(a),
        ap = hit.sub(a)
      const normal = new Vec3().crossVectors(ab, ac).normalize()
      const record = {
        distance,
        point,
        object: node,
        instanceId,
        faceIndex: Math.floor(j / 3),
        face: { a: u, b: v, c: w, normal, materialIndex: slot },
      }
      for (const key of ['uv', 'uv1']) {
        const uv = attrs[key]
        if (!uv) continue
        const x = ab.dot(ab),
          y = ab.dot(ac),
          z = ac.dot(ac)
        const g = ap.dot(ab),
          h = ap.dot(ac),
          area = x * z - y * y
        const t = (z * g - y * h) / area,
          s = (x * h - y * g) / area
        record[key] = new Vec2(
          uv.getX(u) * (1 - t - s) + uv.getX(v) * t + uv.getX(w) * s,
          uv.getY(u) * (1 - t - s) + uv.getY(v) * t + uv.getY(w) * s,
        )
      }
      hits.push(record)
    }
  }
}
