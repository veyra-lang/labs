import { bytes, layout } from './space-bytes.mjs'
import { Mat4 } from './math.mjs'

let module
const views = { byte: Uint8Array, int: Int32Array, real: Float32Array }
function createWorkspace() {
  if (!module) module = new WebAssembly.Module(Uint8Array.from(atob(bytes), c => c.charCodeAt(0)))
  const api = new WebAssembly.Instance(module, { math: Math }).exports
  const store = { api }
  for (const [name, [kind, start, count]] of Object.entries(layout))
    store[name] = new views[kind](api.memory.buffer, start, count)
  return store
}
function copyMatrix(to, from, k) {
  const a = to.elements
  for (let j = 0; j < 16; j++) a[j] = from[k + j]
}
const local = new Mat4()

// The traversal order is also the placement order. Keep the references in a
// separate book so processing a shadow view never dirties the main camera.
class Page {
  constructor() {
    this.a = createWorkspace()
    this.items = []
    this.drawables = []
    this.flushed = false
  }
  reset() {
    this.items.length = this.drawables.length = 0
    this.flushed = false
  }
  place() {
    if (this.flushed) return
    const { api, models, pose } = this.a,
      n = this.items.length
    api.place(n)
    for (let i = 0; i < n; i++) {
      const item = this.items[i]
      if (item.matrixAutoUpdate && (!item.parent || this.a.ancestors[i] >= 0))
        copyMatrix(item.matrix, pose, i * 16)
      copyMatrix(item.matrixWorld, models, i * 16)
      if (item.isCamera) item.matrixWorldInverse.copy(item.matrixWorld).invert()
    }
    this.flushed = true
  }
  add(item, parent) {
    const { ancestors, pose, bounds } = this.a
    const i = this.items.length,
      k = i * 16
    this.items.push(item)
    ancestors[i] = parent
    if (parent < 0 && item.parent) {
      // An imported branch or a branch crossing the page boundary.
      if (item.matrixAutoUpdate) item.updateMatrix()
      local.multiplyMatrices(item.parent.matrixWorld, item.matrix).toArray(pose, k)
    } else if (!item.matrixAutoUpdate) item.matrix.toArray(pose, k)
    else {
      item.position.toArray(pose, k)
      item.quaternion.toArray(pose, k + 3)
      item.scale.toArray(pose, k + 7)
      pose[k + 15] = 0
    }
    let radius = -1
    const geom = item.geometry
    if (
      geom &&
      item.material &&
      (item.instanceMatrix ? item.count > 0 : geom.instanceCount !== 0)
    ) {
      // Moving instances are cheaply depth-tested in one GPU call. Optional
      // aggregate bounds can be supplied by a static chunk or by the caller.
      const sphere =
        item.frustumCulled &&
        (item.instanceMatrix || geom.instanceCount !== undefined
          ? item.boundingSphere
          : (geom.boundingSphere ?? geom.computeBoundingSphere()))
      if (sphere) {
        sphere.center.toArray(bounds, i * 4)
        radius = sphere.radius
      }
      this.drawables.push(i)
    }
    bounds[i * 4 + 3] = radius
    return i
  }
  project(camera, shadows, accept) {
    const { api, view, projection, shown, eyes } = this.a
    view.set(camera.matrixWorldInverse.elements)
    projection.set(camera.projectionMatrix.elements)
    api.project(this.items.length)
    for (let j = 0; j < this.drawables.length; j++) {
      const i = this.drawables[j],
        node = this.items[i]
      if (!shown[i] || !node.layers.test(camera.layers) || (shadows && !node.castShadow)) continue
      copyMatrix(node.modelViewMatrix, eyes, i * 16)
      accept(node)
    }
  }
}
export class Frame {
  constructor() {
    this.pages = [new Page()]
    this.lights = []
    this.index = 0
    this.parents = []
    this.stack = []
  }
  collect(root) {
    this.index = 0
    this.lights.length = 0
    let page = this.pages[0]
    page.reset()
    if (root.parent) root.parent.updateWorldMatrix(true, false)
    const { stack, parents } = this
    let count = 1
    stack[0] = root
    parents[0] = -1
    const capacity = page.a.ancestors.length
    while (count) {
      count--
      const item = stack[count]
      if (!item.visible) continue
      if (page.items.length === capacity) {
        page.place()
        page = this.pages[++this.index] ??= new Page()
        page.reset()
      }
      const i = page.add(item, Math.max(-1, parents[count] - this.index * capacity))
      if (item.light) this.lights.push(item)
      for (let j = item.children.length - 1; j >= 0; j--) {
        stack[count] = item.children[j]
        parents[count] = this.index * capacity + i
        count++
      }
    }
    stack.length = parents.length = 0
    page.place()
    this.pages.length = this.index + 1
  }
  project(camera, shadows, accept) {
    camera.updateWorldMatrix(true, false)
    for (let i = 0; i <= this.index; i++) this.pages[i].project(camera, shadows, accept)
  }
  get bytes() {
    let b = 0
    for (const p of this.pages) b += p.a.api.memory.buffer.byteLength
    return b
  }
}
