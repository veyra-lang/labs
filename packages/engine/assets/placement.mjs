import { Box3, Euler, Matrix4, Vector3 } from 'three'

// Fit the authored shape once, then rotate without changing its size.
// Align the turned bounds with the game origin.
// Platform origins lie at their top face, so their artwork hangs below it.
export function placement(model, n, depth = true) {
  const sprite = model.kind === 'png'
  const min = sprite ? new Vector3(-model.width / 2, -model.height / 2, 0) : model.bounds.min
  const max = sprite ? new Vector3(model.width / 2, model.height / 2, 0) : model.bounds.max
  const rad = Math.PI / 180
  const flat = sprite && !depth
  const turn = new Euler(
    flat ? 0 : (n.rotationX ?? 0) * rad,
    flat ? 0 : (n.rotationY ?? 0) * rad,
    (n.rotationZ ?? 0) * rad,
  )
  const matrix = new Matrix4().makeRotationFromEuler(turn)
  const box = new Box3(min.clone(), max.clone()).applyMatrix4(matrix)
  const center = box.getCenter(new Vector3())
  const fit = (extent, target) => (extent > 1e-8 ? target / extent : Infinity)
  const uniform = Math.min(
    fit(model.width, n.width),
    fit(model.height, n.height),
    fit(model.depth, n.depth),
  )
  if (!Number.isFinite(uniform)) throw Error('The model must have some visible extent.')
  const scale = uniform * (n.scale ?? 1)
  const base = n.kind === 'floor' ? box.max.y : box.min.y
  matrix.setPosition(-center.x, -base, -center.z)
  return matrix.premultiply(new Matrix4().makeScale(scale, scale, scale))
}

export function instanceKey(n) {
  return [
    n.kind,
    n.asset,
    n.width,
    n.height,
    n.depth,
    n.scale,
    n.rotationX,
    n.rotationY,
    n.rotationZ,
    n.clip ? JSON.stringify(n.clip) : '',
  ].join('|')
}

// Views hold only referenced files. Reusing the same file for a hundred
// nodes still needs one set of decoded pixels or one pool of geometry.
export class ResourceSet {
  constructor(make) {
    this.make = make
    this.entries = new Map()
  }
  setup(level, nodes) {
    const used = new Set(nodes.map(n => n.asset).filter(Boolean))
    const files = new Map(
      (level.assets ?? []).filter(file => used.has(file.id)).map(file => [file.id, file]),
    )
    for (const [id, resource] of this.entries) {
      const file = files.get(id)
      if (!file || file.kind !== resource.kind || file.data !== resource.data) {
        resource.dispose()
        this.entries.delete(id)
      }
    }
    for (const [id, file] of files) {
      if (this.entries.has(id)) continue
      const resource = this.make(file)
      this.entries.set(id, { ...resource, kind: file.kind, data: file.data })
    }
  }
  get(id) {
    return this.entries.get(id)
  }
  dispose() {
    for (const resource of this.entries.values()) resource.dispose()
    this.entries.clear()
  }
}
