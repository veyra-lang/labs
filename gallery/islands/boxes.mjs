import * as R from '../../packages/engine/render/index.mjs'
const c = h => new R.RGB(h)
const offset = new R.Vec3(),
  v = new R.Vec3(),
  quat = new R.Quat(),
  m = new R.Mat4(),
  scale = new R.Vec3()
const cube = R.box()
export class Boxes {
  objects = []
  add(x, y, z, w, h, d, color, angle = 0, axis = 2) {
    this.objects.push([x, y, z, w, h, d, color, angle, axis])
    return this
  }
  mesh(parent, shade = true, cast = true) {
    const mat = shade ? new R.Diffuse() : new R.Flat()
    const block = new R.Instances(cube, mat, Math.max(1, this.objects.length))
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
