import { Matrix4, Vector3 } from 'three'
import { assetLimits as limits, fail } from './bounds.mjs'

const paths = new Set(['translation', 'rotation', 'scale'])
const methods = new Set(['STEP', 'LINEAR', 'CUBICSPLINE'])

export function malformedRig() {
  fail(
    'Invalid GLB skeleton. Check joint indices, inverse bind matrices and the weights on each vertex.',
    'Некорректный скелет GLB. Проверь номера суставов, обратные матрицы привязки и веса вершин.',
  )
}
function badClip() {
  fail(
    'Invalid animation. Use unique node tracks, increasing key times in seconds and matching transform values.',
    'Некорректная анимация. Проверь, что у каждого свойства свой путь с возрастающим временем ключей в секундах и подходящими значениями.',
  )
}
function overBudget() {
  fail(
    'Keep a GLB within 32 clips, 512 channels, 65,536 keys, 16 skins and 128 joints per skin. Each clip may last up to one hour.',
    'Лимиты GLB — 32 анимации, 512 дорожек, 65 536 ключей, 16 скелетных привязок и 128 суставов в каждой. Длительность анимации до часа.',
  )
}
function bounded(array, max, invalid) {
  if (!Array.isArray(array) || !array.length) invalid()
  if (array.length > max) overBudget()
  return array
}
function get(list, index, invalid) {
  if (!Number.isInteger(index) || index < 0 || index >= list.length) invalid()
  return list[index]
}

function skinsFor(gltf, reader, tree) {
  if (gltf.skins === undefined) return []
  const ancestor = (node, id) => {
    for (let n = node; n; n = tree.get(n.parent)) if (n.index === id) return true
    return false
  }
  return bounded(gltf.skins, limits.skins, malformedRig).map(s => {
    const joints = bounded(s?.joints, limits.joints, malformedRig)
    if (new Set(joints).size !== joints.length || !tree.has(joints[0])) malformedRig()
    const common = s.skeleton !== undefined ? s.skeleton : tree.get(joints[0]).root
    for (const id of joints) if (!tree.has(id) || !ancestor(tree.get(id), common)) malformedRig()
    const source =
      s.inverseBindMatrices === undefined
        ? null
        : get(reader.accessors, s.inverseBindMatrices, malformedRig)
    if (
      source &&
      (source.components !== 16 ||
        source.type !== 5126 ||
        source.count < joints.length ||
        source.interleaved ||
        source.target !== undefined)
    )
      malformedRig()
    const inverse = joints.map((_, i) => {
      const m = new Matrix4()
      if (source) {
        const e = m.elements
        for (let k = 0; k < 16; k++) e[k] = reader.value(source, i, k)
        if (
          e[3] !== 0 ||
          e[7] !== 0 ||
          e[11] !== 0 ||
          e[15] !== 1 ||
          Math.abs(m.determinant()) < 1e-20
        )
          malformedRig()
      }
      return m
    })
    return { joints, inverse }
  })
}

function trackFor(channel, samplers, reader, tree, budget) {
  const sampler = get(samplers, channel?.sampler, badClip)
  const { node, path } = channel?.target ?? {}
  const part = tree.get(node)
  if (!part || part.fixed || !paths.has(path)) badClip()
  const method = sampler?.interpolation === undefined ? 'LINEAR' : sampler.interpolation
  if (!methods.has(method)) badClip()
  const a = get(reader.accessors, sampler?.input, badClip),
    b = get(reader.accessors, sampler?.output, badClip)
  const rotation = path === 'rotation',
    cubic = method === 'CUBICSPLINE'
  const width = rotation ? 4 : 3
  if (
    a.type !== 5126 ||
    a.components !== 1 ||
    !a.min ||
    !a.max ||
    a.interleaved ||
    a.target !== undefined ||
    b.components !== width ||
    b.interleaved ||
    b.target !== undefined ||
    b.count !== a.count * (cubic ? 3 : 1) ||
    (cubic && a.count < 2) ||
    (b.type !== 5126 && !(rotation && b.normalised))
  )
    badClip()
  // Account per channel, even when many samplers alias the same accessors.
  // Never allocate an unbounded output from a short source description.
  budget.tracks++
  budget.keys += a.count
  if (budget.tracks > limits.tracks || budget.keys > limits.keyframes) overBudget()
  const times = new Float32Array(a.count)
  const data = new Float32Array(b.count * width)
  budget.bytes += times.byteLength + data.byteLength
  for (let i = 0; i < times.length; i++) {
    const t = reader.value(a, i, 0)
    if (t < 0 || (i > 0 && t <= times[i - 1])) badClip()
    if (t > limits.clipSeconds) overBudget()
    times[i] = t
  }
  if (Math.fround(a.min[0]) !== times[0] || Math.fround(a.max[0]) !== times.at(-1)) badClip()
  for (let i = 0; i < b.count; i++) {
    let norm = 0
    for (let j = 0; j < width; j++) {
      const value = reader.value(b, i, j)
      data[i * width + j] = value
      norm += value * value
    }
    if (rotation && (!cubic || i % 3 === 1)) {
      const tolerance = b.widthBytes === 1 ? 0.02 : 0.0001
      if (Math.abs(norm - 1) > tolerance) badClip()
      const length = Math.sqrt(norm)
      for (let j = 0; j < width; j++) data[i * width + j] /= length
    }
  }
  return { node, path, method, width, times, data }
}
function clipsFor(gltf, reader, tree, budget) {
  if (gltf.animations === undefined) return []
  return bounded(gltf.animations, limits.clips, badClip).map((clip, index) => {
    const samplers = bounded(clip?.samplers, limits.tracks, badClip)
    for (const sampler of samplers) {
      get(reader.accessors, sampler?.input, badClip)
      get(reader.accessors, sampler?.output, badClip)
      if (sampler.interpolation !== undefined && !methods.has(sampler.interpolation)) badClip()
    }
    const targets = new Set()
    let duration = 0
    const tracks = bounded(clip.channels, limits.tracks, badClip).map(c => {
      const track = trackFor(c, samplers, reader, tree, budget)
      const id = track.node + '.' + track.path
      if (targets.has(id)) badClip()
      targets.add(id)
      duration = Math.max(duration, track.times.at(-1))
      return track
    })
    const label = clip.name
    if (label !== undefined && typeof label !== 'string') badClip()
    const name =
      label
        ?.replace(/[\0-\x1f\x7f]/g, ' ')
        .trim()
        .slice(0, 96) || ''
    return { index, name, duration, tracks }
  })
}

// A conservative bound for an animated world transform. Hermite position
// coefficients are convex and each tangent's maximum factor is 4/27.
// Reject runaway scale hierarchies at import, not while the game is playing.
function trackBound(track) {
  const { times, data, method, path } = track
  const cubic = method === 'CUBICSPLINE',
    keySize = cubic ? 9 : 3
  const norm = i =>
    path === 'translation'
      ? Math.hypot(data[i], data[i + 1], data[i + 2])
      : Math.max(Math.abs(data[i]), Math.abs(data[i + 1]), Math.abs(data[i + 2]))
  let peak = 0
  for (let i = 0; i < times.length; i++) {
    const k = keySize * i + (cubic ? 3 : 0)
    peak = Math.max(peak, norm(k))
    if (cubic && i + 1 < times.length)
      peak = Math.max(
        peak,
        Math.max(norm(k), norm(k + 9)) +
          (times[i + 1] - times[i]) * (4 / 27) * (norm(k + 3) + norm(k + 6)),
      )
  }
  return peak
}
function magnitude(matrix) {
  const m = matrix.elements
  // Maximum transformed basis length for an ordinary TRS matrix.
  const a = new Vector3().fromArray(m),
    b = new Vector3().fromArray(m, 4),
    c = new Vector3().fromArray(m, 8)
  const shear = Math.abs(a.dot(b)) + Math.abs(a.dot(c)) + Math.abs(b.dot(c))
  return {
    translation: Math.hypot(m[12], m[13], m[14]),
    scale: Math.sqrt(Math.max(a.lengthSq(), b.lengthSq(), c.lengthSq()) + shear),
  }
}
function chain(base, next) {
  return {
    scale: base.scale * next.scale,
    translation: base.translation + base.scale * next.translation,
  }
}
function verifyEnvelope({ nodes, clips, skins }, bindings) {
  const sizes = new Map(nodes.map(n => [n.index, magnitude(n.local)]))
  for (const c of clips)
    for (const track of c.tracks) {
      if (track.path === 'rotation') continue
      const row = sizes.get(track.node)
      row[track.path] = Math.max(row[track.path], trackBound(track))
    }
  for (const n of nodes) {
    const row = sizes.get(n.index)
    if (n.parent !== null) sizes.set(n.index, chain(sizes.get(n.parent), row))
  }
  for (const binding of bindings) {
    let list
    if (binding.skin === undefined) list = [sizes.get(binding.node)]
    else {
      const { joints, inverse } = skins[binding.skin]
      list = joints.map((key, i) => chain(sizes.get(key), magnitude(inverse[i])))
    }
    binding.scale = Math.max(...list.map(v => v.scale))
    binding.translation = Math.max(...list.map(v => v.translation))
    if (Math.max(binding.scale, binding.translation) > 1e8) badClip()
  }
}

export function readRig(gltf, reader, plan) {
  const tree = new Map(plan.tree.map(n => [n.index, n]))
  const skins = skinsFor(gltf, reader, tree)
  const budget = { tracks: 0, keys: 0, bytes: 0 }
  const clips = clipsFor(gltf, reader, tree, budget)
  const bindings = plan.parts.map(part => {
    const weighted = part.attributes.JOINTS_0 !== undefined
    if (weighted !== (part.skin !== undefined)) malformedRig()
    if (weighted) get(skins, part.skin, malformedRig)
    return { node: part.node, skin: part.skin }
  })
  if (!skins.length && !clips.length) return null
  const result = { nodes: plan.tree, bindings, clips, skins, bytes: budget.bytes }
  result.bytes +=
    plan.tree.length * 16 * 8 + skins.reduce((n, s) => n + s.joints.length * 16 * 8, 0)
  verifyEnvelope(result, bindings)
  return result
}

export function verifyInfluences(part, rig, index) {
  const binding = rig.bindings[index]
  const skin = rig.skins[binding.skin]
  const {
    POSITION: p,
    JOINTS_0: joints,
    WEIGHTS_0: weights,
    JOINTS_1: extra,
    WEIGHTS_1: other,
  } = part.attrs
  const set = new Set()
  let radius = 0
  for (let i = 0; i < p.length / 3; i++) {
    radius = Math.max(radius, Math.hypot(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]))
    if (!skin) continue
    set.clear()
    let sum = 0
    for (let k = 0; k < (extra ? 8 : 4); k++) {
      const offset = 4 * i + (k & 3)
      const joint = (k < 4 ? joints : extra)[offset],
        weight = (k < 4 ? weights : other)[offset]
      if (joint >= skin.joints.length || weight < 0 || weight > 1) malformedRig()
      if (!weight) continue
      if (set.has(joint)) malformedRig()
      set.add(joint)
      sum += weight
    }
    // A one-unit error in a normalised ushort is larger than this bound.
    if (Math.abs(sum - 1) > 1e-5) malformedRig()
    for (let k = 0; k < 4; k++) {
      weights[i * 4 + k] /= sum
      if (other) other[i * 4 + k] /= sum
    }
  }
  if (binding.translation + binding.scale * radius > 1e8) badClip()
}
