import * as T from 'three'
const c = h => new T.Color(h)
const offset = new T.Vector3(),
  v = new T.Vector3(),
  quat = new T.Quaternion(),
  m = new T.Matrix4(),
  scale = new T.Vector3()
const cube = new T.BoxGeometry()
export class Boxes {
  objects = []
  add(x, y, z, w, h, d, color, angle = 0, axis = 2) {
    this.objects.push([x, y, z, w, h, d, color, angle, axis])
    return this
  }
  mesh(parent, shade = true, cast = true) {
    const mat = shade ? new T.MeshLambertMaterial() : new T.MeshBasicMaterial()
    const block = new T.InstancedMesh(cube, mat, Math.max(1, this.objects.length))
    this.objects.forEach(([x, y, z, w, h, d, col, a, axis], i) => {
      m.compose(
        offset.set(x, y, z),
        quat.setFromAxisAngle(v.set(+(axis === 0), +(axis === 1), +(axis === 2)), a),
        scale.set(w, h, d),
      )
      block.setMatrixAt(i, m)
      block.setColorAt(i, typeof col === 'object' ? col : c(col))
    })
    block.count = this.objects.length
    block.castShadow = cast
    block.receiveShadow = cast
    parent.add(block)
    return block
  }
}
export function dispose(root) {
  root.traverse(n => {
    if (n.geometry && n.geometry !== cube) n.geometry.dispose()
    n.material?.dispose()
    n.dispose?.()
  })
  root.clear()
}
