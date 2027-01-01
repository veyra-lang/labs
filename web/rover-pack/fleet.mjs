// The same livery and running lights at a distance, without uploading every
// wheel matrix and every vertex of a bending mast for a two-pixel movement.
// A single fixed mesh uses the actual shell, kit, pennant and wheel placement.
import { GUARD_UV } from './parts/belt-shield.mjs'

const CHANNELS = { position: 3, normal: 3, color: 3, finish: 4, uv: 2 }
const SHELL = 'Chassis, optics and cargo tub'

export function together(T, root, kit, maximum = 14000) {
  const parts = []
  let vertices = 0,
    faces = 0
  root.updateWorldMatrix(true, true)
  const local = new T.Matrix().copy(root.matrixWorld).invert()
  const offset = new T.Matrix()
  root.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh.material !== kit.material) return
    const g = mesh.geometry
    if (!g.index || !g.attributes.finish || /^Frozen|^Packed tread/.test(mesh.name)) return
    const count = Math.min(g.drawRange.count, g.index.count - g.drawRange.start)
    if (!count) return
    // The deformation buffer has spare capacity for future cuts. Never
    // duplicate the unused tail in a rigid distant model.
    let used = 0
    for (let j = g.drawRange.start; j < g.drawRange.start + count; j++)
      used = Math.max(used, 1 + g.index.array[j])
    const base = new T.Matrix().multiplyMatrices(local, mesh.matrixWorld)
    const n = mesh.isInstancedMesh ? mesh.count : 1
    for (let i = 0; i < n; i++) {
      const matrix = base.clone()
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(i, offset)
        matrix.multiply(offset)
      }
      parts.push({ g, matrix, count, used })
      vertices += used
      faces += count
    }
  })
  // Bound the extra buffers for unusually elaborate custom kits.
  if (!faces || vertices > maximum) return null
  const result = new T.Geometry()
  const index = new Uint16Array(faces)
  const attributes = result.attributes
  for (const [key, width] of Object.entries(CHANNELS))
    result.setAttribute(key, new T.Attribute(new Float32Array(vertices * width), width))
  let v = 0,
    f = 0
  const point = new T.V3()
  for (const { g, matrix, count, used } of parts) {
    const a = g.attributes
    const { start } = g.drawRange
    for (let i = 0; i < count; i++) index[f++] = v + g.index.array[start + i]
    for (const key of ['color', 'finish', 'uv']) {
      const data = a[key]
      if (data)
        attributes[key].array.set(data.array.subarray(0, used * data.itemSize), v * data.itemSize)
    }
    for (let i = 0; i < used; i++, v++) {
      point.fromBufferAttribute(a.position, i).applyMatrix4(matrix)
      attributes.position.setXYZ(v, point.x, point.y, point.z)
      point.fromBufferAttribute(a.normal, i).transformDirection(matrix)
      attributes.normal.setXYZ(v, point.x, point.y, point.z)
      // The flag's vertices are now relative to the rover, not the mast.
      if (attributes.finish.getW(v) === 30) attributes.finish.setY(v, 0)
      // Frozen wheels and guards must keep their shared pose after LOD changes.
      if (attributes.uv.array[2 * v] === GUARD_UV) attributes.uv.array[2 * v] = -1
    }
  }
  result.setIndex(new T.Attribute(index, 1))
  return result
}

/** Position of a rival in camera space. A margin keeps nearby shadow casters. */
export function distant(camera, car, near) {
  const m = camera.matrixWorldInverse.elements
  const x = car.x,
    y = car.y,
    z = car.z
  const depth = -(m[2] * x + m[6] * y + m[10] * z + m[14])
  if (depth < -5 || depth > camera.far + 2) return -1
  // Television and photo lenses can fill the frame with a car tens of
  // metres away. Keep the moving model when its projected size is large.
  const p = camera.projectionMatrix.elements
  if (depth < near * Math.max(1, p[5] / 1.8)) return 0
  const side = m[0] * x + m[4] * y + m[8] * z + m[12]
  if (depth > 15 && Math.abs(side * p[0] - depth * p[8]) > depth + 3 * p[0]) return -1
  return 1
}

export function fleet(T, scene, camera, models, me, quality, rough, perf) {
  if (models.length < 8) return
  for (let i = 0; i < models.length; i++) {
    const model = models[i]
    const { root, kit, update, dispose } = model
    if (i === me || !kit || kit.hero) continue
    const body = root.getObjectByName(SHELL)
    if (!body) continue
    kit.level(1)
    const g = together(T, root, kit)
    kit.level(0)
    if (!g) continue
    const unit = new T.Mesh(g, kit.material)
    unit.name = 'Distant rover'
    unit.visible = false
    unit.castShadow = unit.receiveShadow = true
    scene.add(unit)
    rough.distant(unit, body)
    // At a crowded start switch the far rows to the merged model a few
    // metres earlier. Long lenses still use the projected-size test above.
    const near = perf.budget?.highField
      ? 7.5
      : perf.view.small
        ? [6, 7, 8][quality]
        : [7, 9, 11][quality]
    let initialized = false
    model.update = (car, time, dt) => {
      const distance =
        initialized && root.visible
          ? distant(camera, car, near * (0.6 + 0.4 * perf.level) - (unit.visible ? 0.8 : 0))
          : 0
      unit.visible = false
      if (distance < 0 || (initialized && !root.visible)) {
        root.visible = false
        if (kit.fire.state.on && !(car.boost > 0)) update(car, time, dt)
        return
      }
      if (
        !distance ||
        car.boost > 0 ||
        kit.fire.state.on ||
        kit.fire.state.off < 0.26 ||
        car.lid ||
        car.lidAngle > 0.012 ||
        body.geometry.userData.open ||
        model.missing
      ) {
        update(car, time, dt)
        initialized = true
        return
      }
      root.visible = false
      unit.visible = true
      if (kit.distantPaint) unit.material = kit.distantPaint(i)
      unit.position.set(car.x, car.y, car.z)
      unit.rotation.set(car.pitch || 0, -car.yaw, car.roll || 0, 'YXZ')
      model.signal(car)
    }
    model.dispose = () => {
      unit.removeFromParent()
      g.dispose()
      dispose()
    }
  }
}
