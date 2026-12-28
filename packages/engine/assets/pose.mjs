import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three'
import { fail } from './bounds.mjs'

const sources = new WeakMap()
const identity = new Matrix4()
function exact(target, track, index) {
  const at = keyOffset(track, index)
  for (let k = 0; k < track.width; k++) target[k] = track.data[at + k]
  return target
}
const keyOffset = (track, i) => track.width * (track.method === 'CUBICSPLINE' ? 3 * i + 1 : i)

// The time search does not depend on the previously sampled frame. Each
// track has its own key times and clamps independently at its two ends.
function evaluate(track, time, target) {
  const { times, data, width, method, path } = track
  let i = 0,
    j = times.length - 1
  if (time <= times[i]) return exact(target, track, i)
  if (time >= times[j]) return exact(target, track, j)
  while (j - i > 1) {
    const mid = (i + j) >>> 1
    if (times[mid] <= time) i = mid
    else j = mid
  }
  const a = keyOffset(track, i),
    b = keyOffset(track, j)
  if (method === 'STEP' || times[i] === time) return exact(target, track, i)
  const duration = times[j] - times[i]
  const u = (time - times[i]) / duration
  if (method === 'LINEAR') {
    if (path === 'rotation') {
      Quaternion.slerpFlat(target, 0, data, a, data, b, u)
      return target
    }
    for (let k = 0; k < width; k++) target[k] = data[a + k] * (1 - u) + data[b + k] * u
    return target
  }
  const q = u * u,
    c = q * u
  const p0 = 2 * c - 3 * q + 1,
    p1 = 3 * q - 2 * c,
    m0 = (c - 2 * q + u) * duration,
    m1 = (c - q) * duration
  for (let k = 0; k < width; k++)
    target[k] =
      p0 * data[a + k] + m0 * data[a + width + k] + p1 * data[b + k] + m1 * data[b - width + k]
  return target
}
function animated(track, time, node, tmp) {
  // Convert the selected key or interpolated values into a reusable TRS.
  evaluate(track, time, tmp)
  const value = node[track.path]
  value.fromArray(tmp)
  if (track.path === 'rotation') {
    // A malformed spline can pass through an all-zero quaternion. Keep its
    // rest direction instead of producing NaNs or a random orientation.
    if (value.lengthSq() < 1e-20) value.fromArray(node.rest.rotation)
    value.normalize()
  }
}
function makeTransforms(rig) {
  const nodes = []
  for (const n of rig.nodes) {
    const row = {
      parent: n.parent,
      world: new Matrix4(),
      rest: n,
      translation: new Vector3(),
      rotation: new Quaternion(),
      scale: new Vector3(),
    }
    nodes[n.index] = row
  }
  const palettes = rig.skins.map(s => s.joints.map(() => new Matrix4()))
  const tmp = new Float64Array(4)
  function update(clip, time) {
    for (const n of rig.nodes) {
      if (n.fixed) continue
      const state = nodes[n.index]
      state.translation.fromArray(n.translation)
      state.rotation.fromArray(n.rotation)
      state.scale.fromArray(n.scale)
    }
    if (clip) for (const track of clip.tracks) animated(track, time, nodes[track.node], tmp)
    for (const n of rig.nodes) {
      const row = nodes[n.index]
      if (n.fixed || !clip) row.world.copy(n.local)
      else row.world.compose(row.translation, row.rotation, row.scale)
      if (n.parent !== null) row.world.premultiply(nodes[n.parent].world)
    }
    for (let i = 0; i < rig.skins.length; i++) {
      const s = rig.skins[i],
        output = palettes[i]
      for (let j = 0; j < s.joints.length; j++)
        output[j].multiplyMatrices(nodes[s.joints[j]].world, s.inverse[j])
    }
  }
  return { nodes, palettes, update }
}

function blend(attrs, palette, index, scratch) {
  const { JOINTS_0: joints, WEIGHTS_0: weights, JOINTS_1: extra, WEIGHTS_1: other } = attrs
  const first = index * 4
  if (weights[first] === 1) return palette[joints[first]]
  const e = scratch.elements
  e.fill(0)
  for (let k = 0; k < (extra ? 8 : 4); k++) {
    const offset = first + (k & 3)
    const w = (k < 4 ? weights : other)[offset]
    if (!w) continue
    const a = palette[(k < 4 ? joints : extra)[offset]].elements
    for (let j = 0; j < 12; j += 4) {
      e[j] += w * a[j]
      e[j + 1] += w * a[j + 1]
      e[j + 2] += w * a[j + 2]
    }
    e[12] += w * a[12]
    e[13] += w * a[13]
    e[14] += w * a[14]
  }
  e[15] = 1
  return scratch
}
function makePart(part) {
  const attrs = { ...part.attrs }
  let bytes = part.order.byteLength
  for (const key of ['POSITION', 'NORMAL', 'TANGENT'])
    if (attrs[key]) {
      attrs[key] = new Float32Array(attrs[key].length)
      bytes += attrs[key].byteLength
    }
  // Joint indices and original weights remain private. A rendered pose
  // needs only regular vertex attributes.
  for (const key of ['JOINTS_0', 'WEIGHTS_0', 'JOINTS_1', 'WEIGHTS_1']) delete attrs[key]
  const order = new part.order.constructor(part.order.length)
  return { ...part, attrs, order, bytes }
}
function winding(source, order, mirrored) {
  if (!mirrored) order.set(source)
  else
    for (let j = 0; j < order.length; j += 3) {
      order[j] = source[j]
      order[j + 1] = source[j + 2]
      order[j + 2] = source[j + 1]
    }
}
function projector(rig) {
  const point = new Vector3(),
    mixed = new Matrix4(),
    normal = new Matrix3()
  const transform = makeTransforms(rig)
  const parts = rig.parts.map(makePart)
  const bounds = { min: new Vector3(), max: new Vector3() }
  const side = []
  function sample(clip, time) {
    transform.update(clip, time)
    bounds.min.setScalar(Infinity)
    bounds.max.setScalar(-Infinity)
    for (let i = 0; i < parts.length; i++) {
      const { node, skin } = rig.bindings[i]
      const palette = transform.palettes[skin]
      // glTF skins map straight from mesh-local to scene space. The mesh
      // node's own transform must not be multiplied in a second time.
      const fixed = palette ? identity : transform.nodes[node].world
      const mirrored = !palette && fixed.determinant() < 0
      const { attrs, order } = parts[i]
      const source = rig.parts[i].attrs
      if (side[i] !== mirrored) {
        winding(rig.parts[i].order, order, mirrored)
        side[i] = mirrored
      }
      if (attrs.NORMAL && !palette) normal.getNormalMatrix(fixed)
      for (let j = 0, v = 0; j < source.POSITION.length; j += 3, v++) {
        const matrix = palette ? blend(source, palette, v, mixed) : fixed
        point.fromArray(source.POSITION, j).applyMatrix4(matrix)
        point.toArray(attrs.POSITION, j)
        bounds.min.min(point)
        bounds.max.max(point)
        if (attrs.NORMAL) {
          if (palette) normal.getNormalMatrix(matrix)
          point.fromArray(source.NORMAL, j).applyNormalMatrix(normal)
          if (point.lengthSq() === 0) point.set(0, 1, 0)
          point.toArray(attrs.NORMAL, j)
        }
        if (attrs.TANGENT) {
          const offset = v * 4
          point
            .fromArray(source.TANGENT, offset)
            .transformDirection(matrix)
            .toArray(attrs.TANGENT, offset)
          attrs.TANGENT[offset + 3] = source.TANGENT[offset + 3] * (mirrored ? -1 : 1)
        }
      }
    }
  }
  return { sample, parts, bounds }
}

export function embedRig(model, rig) {
  rig.parts = model.parts
  const base = projector(rig)
  base.sample(null, 0)
  model.parts = base.parts
  model.bounds = base.bounds
  model.geometryBytes += rig.bytes + base.parts.reduce((n, p) => n + p.bytes, 0)
  model.clips = Object.freeze(
    rig.clips.map(({ name, index, duration, tracks }) =>
      Object.freeze({ name, index, duration, channels: tracks.length }),
    ),
  )
  model.skins = rig.skins.length
  model.joints = rig.skins.reduce((n, skin) => n + skin.joints.length, 0)
  model.poseNodes = rig.nodes.length + model.joints
  model.poseBytes = base.parts.reduce((n, p) => n + p.bytes, 0)
  if (rig.clips.length) sources.set(model, rig)
}

// A player owns its own mutable frame and palettes. Static UVs, colours
// and materials are shared with the decoded model. Allocate one per view
// or playback schedule, never one per rendered frame.
export function createPose(model) {
  const rig = sources.get(model)
  if (!rig) fail('Choose a decoded GLB with animation clips.', 'Выбери модель GLB с анимацией.')
  const { parts, bounds, sample } = projector(rig)
  let current = -1,
    at = 0
  function seek(index, seconds) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= rig.clips.length ||
      !Number.isFinite(seconds)
    )
      fail(
        'Use a valid clip number and time in seconds.',
        'Нужны номер анимации и время в секундах.',
      )
    const clip = rig.clips[index]
    const t = Math.fround(Math.max(0, Math.min(seconds, clip.duration)))
    if (current === index && at === t) return false
    sample(clip, t)
    current = index
    at = t
    return true
  }
  function rest() {
    if (current === -1) return false
    sample(null, 0)
    current = -1
    at = 0
    return true
  }
  sample(null, 0)
  return {
    parts,
    bounds,
    get index() {
      return current
    },
    get seconds() {
      return at
    },
    seek,
    rest,
  }
}
