import test from 'node:test'
import assert from 'node:assert/strict'
import {
  importAsset,
  assetBytes,
  assetInfo,
  decodeAsset,
  createPose,
  modelFrame,
  frozenClip,
  assetLimits,
} from '../packages/engine/assets/index.mjs'
import { MeshAssets } from '../packages/engine/render/glb.mjs'
import { bakeScene } from '../packages/engine/mesh/index.mjs'
import { sampleScene } from '../packages/engine/templates.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { readScene, ordered, node } from '../packages/engine/scene.mjs'
import { Document, branch } from '../web/studio/document.mjs'
import { harbourTern } from '../web/studio/artwork-tern.mjs'
import { pennant, embedded } from './engine-clips-fixture.mjs'
import { boat, sprite, readGLB } from '../tools/studio-assets-fixtures.mjs'
import {
  capture,
  inspect,
  place,
  exportPrefab,
  importPrefab,
  publish,
  readProject,
} from '../packages/engine/prefabs/index.mjs'
const near = (x, y, tolerance = 1e-6) => assert(Math.abs(x - y) < tolerance, x + ' versus ' + y)
const check = (actual, expected) => {
  assert.equal(actual.length, expected.length)
  expected.forEach((v, i) => near(actual[i], v))
}
const motion = { index: 0, moving: 1, airborne: 2, face: true }
const file = () => importAsset(pennant(), { name: 'pennant.glb' })
const hero = () => importAsset(harbourTern(), { name: 'harbour-tern.glb' })
function orchard(source, settings = motion) {
  const level = sampleScene('orchard')
  level.assets = [source]
  Object.assign(level.nodes[0], { asset: source.id, clip: settings })
  return readScene(level)
}
test('GLB skinning applies inverse bind matrices before world transforms and omits the mesh node transform', () => {
  const source = file()
  const info = assetInfo(source)
  assert.equal(info.joints, 2)
  assert.equal(info.skins, 1)
  assert.equal(info.clips.length, 6)
  assert.equal(info.clips[2].duration, 2.5)
  assert(Object.isFrozen(info.clips))
  assert(Object.isFrozen(info.clips[0]))
  const model = decodeAsset(source)
  const pose = createPose(model),
    other = createPose(model)
  const rest = [2, 0, 0, 3, 1, 0, 4, 0, 0]
  check(pose.parts[1].attrs.POSITION, rest)
  assert(pose.seek(0, 1))
  const rotated = [2, 0, 0, 3 - 128 / 255, 127 / 255, 0, 3, 1, 0]
  check(pose.parts[1].attrs.POSITION, rotated)
  check(pose.parts[0].attrs.POSITION, [2, 0, 0, 1, 1, 0, 2, 2, 0])
  assert(!pose.seek(0, 1))
  pose.seek(0, 0.5)
  const halfway = pose.parts[1].attrs.POSITION.slice()
  near(halfway[6], 3 + Math.SQRT1_2)
  near(halfway[7], Math.SQRT1_2)
  assert(other.seek(0, 0))
  check(other.parts[1].attrs.POSITION, rest)
  check(model.parts[1].attrs.POSITION, rest)
  assert.notEqual(pose.parts[1].attrs.POSITION, other.parts[1].attrs.POSITION)
  pose.seek(0, 1)
  pose.seek(0, 0.5)
  assert.deepEqual(pose.parts[1].attrs.POSITION, halfway)
  pose.seek(4, 0.5)
  check(pose.parts[1].attrs.POSITION, halfway)
  pose.seek(5, 0.5)
  check(pose.parts[1].attrs.POSITION, halfway)
  assert(pose.rest())
  assert(!pose.rest())
  check(pose.parts[1].attrs.POSITION, rest)
  assert.equal(pose.index, -1)
  assert.throws(() => pose.seek(-1, 0))
  assert.throws(() => pose.seek(0, Infinity))
  assert.throws(() => createPose(decodeAsset(importAsset(boat()))))
})
test('Track endpoints, STEP, cubic tangents in seconds, independent channels and negative scale winding', () => {
  const model = decodeAsset(file()),
    pose = createPose(model)
  const x = () => pose.parts[1].attrs.POSITION[0]
  const y = () => pose.parts[1].attrs.POSITION[1]
  pose.seek(1, 0.99999)
  near(x(), 2)
  pose.seek(1, 1)
  near(x(), 4)
  pose.seek(1, -2)
  near(x(), 2)
  pose.seek(2, 0.25)
  near(x(), 2)
  pose.seek(2, 1.5)
  near(x(), 3)
  near(y(), 0.5)
  pose.seek(2, 20)
  near(x(), 4)
  near(y(), 0)
  near(pose.seconds, 2.5)
  pose.seek(3, 1)
  near(pose.parts[0].attrs.POSITION[3], 5)
  const mixed = pennant((d, { vec, times }) => {
    const clip = d.animations[2]
    clip.channels.push({ sampler: 1, target: { node: 4, path: 'scale' } })
    clip.samplers.push({ input: times, output: vec([1, 1, 1, -1, 1, 1], 3) })
  })
  const different = createPose(decodeAsset(importAsset(mixed)))
  different.seek(2, 1.5)
  check(different.parts[0].attrs.POSITION, [4, 1.5, 0, 3, 2.5, 0, 2, 1.5, 0])
  assert.deepEqual([...different.parts[0].order], [0, 2, 1])
  different.seek(2, 0.5)
  assert(different.parts[0].attrs.NORMAL.every(Number.isFinite))
  different.seek(2, 0)
  assert.deepEqual([...different.parts[0].order], [0, 1, 2])
})
// Independent scalar reference for the two authored, dense GLB fixtures.
// Transform points up the parent chain, without matrices from the runtime.
// Cubic channels use Bezier control points derived from the tangent velocities.
function referenceVertices(bytes) {
  const { doc, bin } = readGLB(Buffer.from(bytes))
  const parent = doc.nodes.map(() => -1)
  for (const [id, n] of doc.nodes.entries()) for (const k of n.children ?? []) parent[k] = id
  const accessors = doc.accessors.map(a => {
    const v = doc.bufferViews[a.bufferView]
    const [size, read, range] = {
      5120: [1, 'readInt8', 127],
      5121: [1, 'readUInt8', 255],
      5122: [2, 'readInt16LE', 32767],
      5123: [2, 'readUInt16LE', 65535],
      5125: [4, 'readUInt32LE', 4294967295],
      5126: [4, 'readFloatLE', 1],
    }[a.componentType]
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type]
    return Array.from({ length: a.count }, (_, i) =>
      Array.from({ length: width }, (_, j) => {
        const offset =
          (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + i * (v.byteStride ?? size * width) + j * size
        const number = bin[read](offset)
        return a.normalized ? Math.max(-1, number / range) : number
      }),
    )
  })
  function unit(q) {
    const d = Math.hypot(...q)
    return q.map(c => c / d)
  }
  function lerp(a, b, t) {
    return a.map((v, i) => v + (b[i] - v) * t)
  }
  function sample(curve, time, rotation) {
    const ts = accessors[curve.input].map(k => k[0]),
      out = accessors[curve.output]
    let i = 0
    while (i + 1 < ts.length && ts[i + 1] <= time) i++
    const cubic = curve.interpolation === 'CUBICSPLINE'
    const a = out[cubic ? i * 3 + 1 : i]
    if (i === ts.length - 1 || time <= ts[i] || curve.interpolation === 'STEP') return a
    const dt = ts[i + 1] - ts[i],
      f = (time - ts[i]) / dt
    if (cubic) {
      const b = a.map((c, j) => c + (out[i * 3 + 2][j] * dt) / 3)
      const d = out[i * 3 + 4]
      const c = d.map((u, j) => u - (out[i * 3 + 3][j] * dt) / 3)
      const bc = lerp(b, c, f)
      return lerp(lerp(lerp(a, b, f), bc, f), lerp(bc, lerp(c, d, f), f), f)
    }
    const b = out[i + 1]
    if (!rotation) return lerp(a, b, f)
    const p = unit(a),
      q = unit(b)
    const dot = p.reduce((n, x, k) => n + x * q[k], 0)
    const other = dot < 0 ? q.map(x => -x) : q
    const angle = Math.acos(Math.min(1, Math.abs(dot)))
    if (angle < 1e-8) return p
    const target = other.map((x, k) => x - Math.abs(dot) * p[k])
    const perpendicular = unit(target)
    return p.map((x, k) => x * Math.cos(f * angle) + perpendicular[k] * Math.sin(angle * f))
  }
  const cross = (u, v) => [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ]
  return (index, time) => {
    const state = doc.nodes.map(n => ({ ...n }))
    const action = doc.animations[index]
    for (const { target, sampler } of action.channels)
      state[target.node][target.path] = sample(
        action.samplers[sampler],
        time,
        target.path === 'rotation',
      )
    for (const n of state) n.rotation = unit(n.rotation ?? [0, 0, 0, 1])
    function world(id, p) {
      while (id >= 0) {
        const n = state[id]
        const v = n.scale ? p.map((x, j) => x * n.scale[j]) : p
        const a = cross(n.rotation, v),
          b = cross(n.rotation, a)
        p = v.map((x, j) => x + 2 * (n.rotation[3] * a[j] + b[j]) + (n.translation?.[j] ?? 0))
        id = parent[id]
      }
      return p
    }
    return name => {
      const id = state.findIndex(n => n.name === name)
      assert.ok(id >= 0)
      const obj = state[id],
        skin = doc.skins?.[obj.skin]
      const attrs = doc.meshes[obj.mesh].primitives[0].attributes
      const positions = accessors[attrs.POSITION]
      return positions.map((p, v) => {
        if (!skin) return world(id, p)
        const weights = accessors[attrs.WEIGHTS_0][v],
          joints = accessors[attrs.JOINTS_0][v]
        const out = [0, 0, 0]
        for (let k = 0; k < weights.length; k++) {
          if (!weights[k]) continue
          const slot = joints[k],
            m = accessors[skin.inverseBindMatrices][slot]
          const local = out.map(
            (_, j) => m[j] * p[0] + m[j + 4] * p[1] + m[j + 8] * p[2] + m[j + 12],
          )
          const xyz = world(skin.joints[slot], local)
          for (let a = 0; a < 3; a++) out[a] += xyz[a] * weights[k]
        }
        return out
      })
    }
  }
}
test('An independent scalar skinning reference agrees at keyframes and intermediate times, including the courier', () => {
  for (const [bytes, labels] of [
    [pennant(), ['vane', 'cloth']],
    [harbourTern(), ['Courier']],
  ]) {
    const model = decodeAsset(importAsset(bytes))
    const pose = createPose(model),
      reference = referenceVertices(bytes)
    let checks = 0
    for (const [index, clip] of model.clips.entries()) {
      const tolerance = clip.name === 'Quantized' ? 1e-4 : 3e-5
      for (const ratio of [0, 0.071, 0.18, 0.25, 0.5, 0.75, 0.927, 1]) {
        const time = ratio * clip.duration
        pose.seek(index, time)
        const expected = reference(index, time)
        for (const [slot, name] of labels.entries()) {
          const points = expected(name)
          const data = pose.parts[slot].attrs.POSITION
          assert.equal(points.length * 3, data.length)
          for (const [i, p] of points.entries()) {
            const d = Math.hypot(data[3 * i] - p[0], data[3 * i + 1] - p[1], data[3 * i + 2] - p[2])
            if (!(d < tolerance))
              assert.fail(clip.name + ' #' + i + ' at ' + time + ' differed by ' + d)
            checks++
          }
        }
      }
    }
    assert.ok(checks >= 288)
  }
})
test('Embedded glTF converts locally, including multiple buffers and an inline PNG. Missing files and scripts are rejected.', () => {
  const text = (bytes, edit) => importAsset(embedded(bytes, edit), { name: 'traveller.gltf' })
  const result = text(pennant())
  assert.equal(result.kind, 'glb')
  assert.equal(result.name, 'traveller.glb')
  assert.equal(assetInfo(result).clips.length, 6)
  assert.equal(Buffer.from(assetBytes(result)).toString('ascii', 0, 4), 'glTF')
  const a = createPose(decodeAsset(result)),
    b = createPose(decodeAsset(file()))
  a.seek(0, 0.61)
  b.seek(0, 0.61)
  assert.deepEqual(a.parts[1].attrs.POSITION, b.parts[1].attrs.POSITION)
  const multi = text(boat(), (d, bytes) => {
    const view = d.bufferViews[d.images[0].bufferView]
    const png = bytes.subarray(view.byteOffset, view.byteOffset + view.byteLength)
    d.images[0] = { uri: 'data:image/png;base64,' + png.toString('base64') }
    const pos = d.bufferViews[0]
    const separate = bytes.subarray(pos.byteOffset, pos.byteOffset + pos.byteLength)
    d.buffers.push({
      byteLength: separate.length,
      uri: 'data:application/octet-stream;base64,' + separate.toString('base64'),
    })
    pos.buffer = 1
    pos.byteOffset = 0
  })
  assert.equal(assetInfo(multi).images, 1)
  assert.equal(assetInfo(multi).triangles, 16)
  for (const edit of [
    d => (d.buffers[0].uri = 'file.bin'),
    d => (d.buffers[0].uri = 'data:application/json;base64,e30='),
    d => (d.buffers[0].uri = 'data:application/octet-stream;base64,!!!!'),
    d => d.buffers[0].byteLength++,
    d => (d.buffers[0].extras = { script: 'ignored' }),
    d => d.buffers.push({ uri: 'file:///tmp/other.bin', byteLength: 4 }),
    d => (d.images[0] = { uri: 'https://outside.invalid/image.png' }),
    d => (d.images[0] = { uri: 'data:image/png;base64,AAAA' }),
    d => (d.images[0].uri = 'data:image/png;base64,AAAA'),
    d => (d.bufferViews[0].byteLength = d.buffers[0].byteLength + 2),
    d => (d.accessors[0].bufferView = d.bufferViews.length),
    d => (d.nodes[0].extras = Array.from({ length: 34 }, () => 0).reduce(s => [s], 0)),
  ])
    assert.throws(() => text(boat(), edit), { name: 'AssetError' }, String(edit))
})

test('A valid eight-influence rig, unweighted attachment and a single-key rigid clip are accepted', () => {
  const two = pennant((d, { raw, map }) => {
    map.JOINTS_1 = raw(new Uint16Array([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]), 'VEC4', {
      target: 34962,
    })
    map.WEIGHTS_0 = raw(new Uint8Array([255, 0, 0, 0, 127, 0, 0, 0, 255, 0, 0, 0]), 'VEC4', {
      normalized: true,
      target: 34962,
    })
    map.WEIGHTS_1 = raw(new Uint8Array([0, 0, 0, 0, 128, 0, 0, 0, 0, 0, 0, 0]), 'VEC4', {
      normalized: true,
      target: 34962,
    })
  })
  const a = createPose(decodeAsset(importAsset(two))),
    b = createPose(decodeAsset(file()))
  a.seek(0, 0.5)
  b.seek(0, 0.5)
  assert.deepEqual(a.parts[1].attrs.POSITION, b.parts[1].attrs.POSITION)
  const full = pennant((d, { map, raw }) => {
    delete d.skins[0].inverseBindMatrices
    for (let i = 1; i <= 6; i++) {
      const id = d.nodes.length
      d.nodes.push({ translation: [i, 0, 0] })
      d.nodes[1].children.push(id)
      d.skins[0].joints.push(id)
    }
    const indices = from =>
      raw(
        Uint16Array.from({ length: 12 }, (_, i) => from + (i % 4)),
        'VEC4',
        { target: 34962 },
      )
    const weights = () => raw(new Float32Array(12).fill(0.125), 'VEC4', { target: 34962 })
    map.JOINTS_0 = indices(0)
    map.JOINTS_1 = indices(4)
    map.WEIGHTS_0 = weights()
    map.WEIGHTS_1 = weights()
  })
  const eight = createPose(decodeAsset(importAsset(full)))
  near(eight.parts[1].attrs.POSITION[0], 2 + (0 + 1 + 1 + 2 + 3 + 4 + 5 + 6) / 8)
  const simple = pennant((d, { map, raw, vec }) => {
    delete d.skins
    delete d.nodes[3].skin
    delete map.WEIGHTS_0
    delete map.JOINTS_0
    const input = raw(new Float32Array([0]), 'SCALAR', { range: [[0], [0]] })
    d.animations = [
      {
        channels: [{ target: { node: 3, path: 'translation' }, sampler: 0 }],
        samplers: [{ input, output: vec([4, 0, 0], 3) }],
      },
    ]
  })
  const solo = createPose(decodeAsset(importAsset(simple)))
  solo.seek(0, 99)
  near(solo.parts[1].attrs.POSITION[0], 6)
  assert.equal(solo.seconds, 0)
})
test('Clip time follows the simulation, including state switches, exact wraps, held poses and rewinds', () => {
  const courier = hero(),
    info = assetInfo(courier)
  assert.equal(info.joints, 14)
  assert.equal(info.clips.length, 4)
  const settings = { index: 0, speed: 2, offset: 0.25 }
  assert.deepEqual(modelFrame(info, settings, 60), { index: 0, seconds: 1.25, yaw: 0 })
  assert.equal(modelFrame(info, { index: 0 }, 360).seconds, 0)
  assert.equal(modelFrame(info, { index: 1 }, 72).seconds, 0)
  near(modelFrame(info, { index: 1 }, 73).seconds, 1 / 120)
  near(modelFrame(info, { index: 1 }, 72 * 20000000 + 1).seconds, 1 / 120)
  near(modelFrame(info, { index: 1, mode: 'pingpong' }, 72 * 20000001 + 1).seconds, 71 / 120)
  assert.equal(modelFrame(info, { index: 0, mode: 'pingpong' }, 360).seconds, 3)
  assert.equal(modelFrame(info, { index: 0, mode: 'pingpong' }, 420).seconds, 2.5)
  assert.equal(modelFrame(info, { index: 0, mode: 'once' }, 800).seconds, 3)
  assert.equal(modelFrame(info, motion, 0, { grounded: false }).index, 0)
  const run = modelFrame(info, motion, 30, { grounded: true, vx: 3 })
  assert.equal(run.index, 1)
  near(run.seconds, 0.25)
  near(run.yaw, Math.PI / 2)
  assert.equal(modelFrame(info, motion, 30, { grounded: false, vx: 3 }).index, 2)
  const fixed = frozenClip(info, motion, 45, { grounded: false })
  assert.deepEqual(fixed, { index: 2, mode: 'pose', offset: 0.375 })
  assert.equal(modelFrame(info, fixed, 13000).seconds, 0.375)
  const game = new Stage(orchard(courier))
  try {
    const tape = []
    for (let i = 0; i < 420 && !game.won; i++) {
      game.step(i >= 89 ? 18 : 2)
      const current = game.state
      tape[current.tick] = modelFrame(info, motion, current.tick, current)
    }
    assert(game.won)
    assert.equal(game.state.score, 500)
    const replay = Stage.fromReplay(game.replay())
    assert.deepEqual(replay.state, game.state)
    replay.dispose()
    for (const tick of [40, 110, 15, 211, 110, 365]) {
      game.seek(tick)
      assert.deepEqual(modelFrame(info, motion, tick, game.state), tape[tick])
    }
  } finally {
    game.dispose()
  }
})
test('Bad GLB skins, cycles, times, out-of-range data and excessive sharing fail at import', () => {
  for (const change of [
    d => (d.nodes[4].children = [0]),
    d => d.nodes.push({ children: [5] }),
    d => d.nodes.push({ children: [1] }),
    d => d.nodes.push({ mesh: 0, skin: 5 }),
    d => d.scenes.push({ nodes: [2] }),
    d => (d.nodes[3].skin = 1),
    d => delete d.nodes[3].skin,
    d => (d.skins[0].joints = [2, 2]),
    d => (d.skins[0].joints = [1, 234]),
    d => (d.skins[0].skeleton = 4),
    d => (d.nodes[0].children = [3]),
    d => (d.skins[0].inverseBindMatrices = 0),
    (d, { ibm }) => (d.accessors[ibm].count = 1),
    (d, { pieces }) => pieces[4].writeFloatLE(1, 12),
    (d, { map }) => delete map.WEIGHTS_0,
    (d, { map }) => (d.accessors[map.JOINTS_0].normalized = true),
    (d, { map }) => (d.accessors[map.WEIGHTS_0].normalized = false),
    (d, { pieces }) => (pieces[2][1] = 90),
    (d, { pieces }) => (pieces[2][5] = 0),
    (d, { pieces }) => (pieces[3][0] = 254),
    (d, { raw, map }) =>
      (map.WEIGHTS_0 = raw(new Float32Array([1, 0, 0, 0, -0.01, 1.01, 0, 0, 1, 0, 0, 0]), 'VEC4')),
    d => (d.animations[0].channels[0].target.node = 99),
    d => (d.animations[0].channels[0].target.path = 'weights'),
    d => (d.animations[0].samplers[0].output = 0),
    d => (d.animations[0].samplers[0].interpolation = 'unknown'),
    d => (d.animations[0].samplers[0].interpolation = 'CUBICSPLINE'),
    d => d.animations[0].channels.push(d.animations[0].channels[0]),
    (d, { pieces }) => pieces[5].writeFloatLE(0, 4),
    (d, { pieces }) => pieces[5].writeFloatLE(-1, 0),
    (d, { pieces }) => pieces[6].writeFloatLE(42, 0),
    (d, { pieces }) => pieces[6].writeFloatLE(Infinity, 0),
    (d, { times }) => delete d.accessors[times].max,
    (d, { times }) => (d.accessors[times].max = [5]),
    d => (d.animations[0].extras = { uri: 'outside.bin' }),
    d => (d.animations[0].name = 'javascript:alert(1)'),
    d => (d.animations = Array(33).fill(d.animations[0])),
    d => (d.skins = Array(17).fill(d.skins[0])),
    d => (d.animations[0].channels = Array(513).fill(d.animations[0].channels[0])),
    d =>
      (d.nodes[2] = {
        name: 'matrix',
        matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1],
        children: [4],
      }),
    (d, { raw, vec }) => {
      const input = raw(
        Float32Array.from({ length: 32769 }, (_, i) => i / 60),
        'SCALAR',
        { range: [[0], [32768 / 60]] },
      )
      const output = vec(new Float32Array(32769 * 3), 3)
      d.animations = [
        {
          channels: [1, 2].map(node => ({ sampler: 0, target: { node, path: 'translation' } })),
          samplers: [{ input, output }],
        },
      ]
    },
  ])
    assert.throws(() => importAsset(pennant(change)), { name: 'AssetError' }, String(change))
})
test('A degenerate cubic rotation stays finite and an excessive animated scale hierarchy is rejected', () => {
  const shape = pennant((d, { vec }) => {
    d.animations[5].samplers[0].output = vec(
      [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0],
      4,
    )
  })
  const pose = createPose(decodeAsset(importAsset(shape)))
  pose.seek(5, 0.5)
  check(pose.parts[1].attrs.POSITION, [2, 0, 0, 3, 1, 0, 4, 0, 0])
  const huge = pennant((d, { vec, times }) => {
    d.animations = [
      {
        channels: [1, 2].map(node => ({ sampler: 0, target: { node, path: 'scale' } })),
        samplers: [{ input: times, output: vec([1, 1, 1, 1e6, 1e6, 1e6], 3) }],
      },
    ]
  })
  assert.throws(() => importAsset(huge), { name: 'AssetError' })
})

test('Scene validation, bounded pose memory and explicit native freeze', () => {
  const model = file()
  const baseline = orchard(model)
  for (const invalid of [
    {},
    { index: 2.5 },
    { index: 7 },
    { index: 0, mode: 'auto' },
    { index: 0, speed: 5 },
    { index: 1, offset: -1 },
    { index: 2, mode: 'pose', offset: 3 },
    { index: 0, mode: 'pose', moving: 1 },
    { index: 0, face: 'yes' },
    { index: 0, url: 'bad' },
  ]) {
    assert.throws(() => orchard(model, invalid), { name: 'AssetError' })
  }
  assert.throws(() => orchard(importAsset(sprite())), { name: 'AssetError' })
  assert.throws(() => orchard(importAsset(boat())), { name: 'AssetError' })
  const excess = structuredClone(baseline)
  for (let i = 0; i < assetLimits.scenePoses; i++)
    excess.nodes.push(node('tree', { id: 'tree' + i, asset: model.id, clip: { index: 0 } }))
  assert.throws(() => readScene(excess), /animated copies/)
  assert.throws(() => bakeScene(baseline), /fixed GLB pose/)
  const a = bakeScene(orchard(model, { mode: 'pose', index: 0, offset: 0 }))
  const b = bakeScene(orchard(model, { mode: 'pose', index: 0, offset: 0.7 }))
  assert.notDeepEqual(a.vertices, b.vertices)
  assert.deepEqual(baseline.nodes[0].clip, motion)
})
test('Linked components and undo retain clip settings, local overrides and original GLB bytes', () => {
  const art = hero()
  const doc = new Document(sampleScene('orchard'))
  try {
    doc.id = 'maple'
    doc.placeAsset(art, null, true)
    assert.deepEqual(doc.selection.clip, { index: 0 })
    const first = capture(doc.project, 'tower')
    const p = place(first, first.templates[0].id, { count: 2 })
    doc.replace(p, 'maple')
    const [main, b, c] = p.instances
    const key = main.parts.find(row => row[1] === 'maple')[0]
    const locate = copy => new Map(copy.parts).get(key)
    doc.id = locate(b)
    doc.edit(n => {
      n.clip = { index: 1, mode: 'once' }
    })
    doc.id = 'maple'
    doc.edit(n => {
      n.clip = { index: 2, speed: 0.7 }
    })
    const updated = publish(doc.project, 'maple')
    doc.replace(updated, 'maple')
    assert.deepEqual(
      inspect(updated, locate(b)).overrides.map(d => d.field),
      ['artwork'],
    )
    assert.deepEqual(updated.level.nodes.find(n => n.id === locate(c)).clip, {
      index: 2,
      speed: 0.7,
    })
    assert.deepEqual(readProject(JSON.stringify(updated)), updated)
    const component = exportPrefab(updated, updated.templates[0].id)
    const restored = importPrefab(sampleScene('empty'), JSON.stringify(component))
    assert.deepEqual(restored.templates[0].nodes.find(n => n.asset).clip, { index: 2, speed: 0.7 })
    assert.deepEqual(assetBytes(restored.level.assets[0]), assetBytes(art))
    const branchData = branch(doc.level, 'tower')
    doc.paste(branchData, { x: 10, y: 2, z: 0 })
    assert.deepEqual(doc.level.nodes.filter(n => n.asset).at(-1).clip, { index: 2, speed: 0.7 })
    doc.undo()
    doc.removeAsset(art.id)
    assert(doc.level.nodes.every(n => !n.clip))
    assert(doc.linked.templates[0].nodes.every(n => !n.clip))
    doc.undo()
    assert.deepEqual(doc.project, updated)
  } finally {
    doc.game.dispose()
  }
})
test('Replacing reordered clips preserves player and component bindings. A missing clip changes nothing', () => {
  const source = file()
  const level = orchard(source)
  Object.assign(
    level.nodes.find(n => n.id === 'maple'),
    { asset: source.id, clip: { index: 1 } },
  )
  const first = capture(level, 'tower')
  const original = place(first, first.templates[0].id, { count: 2 })
  const doc = new Document(original)
  try {
    const changed = importAsset(
      pennant(d => d.animations.reverse()),
      { name: 'new-order.glb' },
    )
    assert(doc.replaceAsset(source.id, changed))
    const after = structuredClone(doc.project)
    assert.deepEqual(after.level.nodes[0].clip, { index: 5, moving: 4, airborne: 3, face: true })
    assert.equal(after.level.nodes.filter(n => n.clip?.index === 4).length, 3)
    assert.equal(after.templates[0].nodes.find(n => n.asset).clip.index, 4)
    assert.deepEqual(inspect(after, 'maple').overrides, [])
    assert.throws(() => doc.replaceAsset(source.id, importAsset(boat())), { name: 'AssetError' })
    assert.deepEqual(doc.project, after)
    assert(doc.undo())
    assert.deepEqual(doc.project, original)
    assert(doc.redo())
    assert.deepEqual(doc.project, after)
  } finally {
    doc.game.dispose()
  }
})

test('Two synchronized copies share render buffers and one changed schedule releases the old pose', () => {
  const source = file()
  const level = orchard(source, { index: 0 })
  level.nodes.push(node('decor', { id: 'sail', asset: source.id, clip: { index: 0 } }))
  const assets = new MeshAssets()
  try {
    const nodes = ordered(level)
    assets.setup(level, nodes)
    const resource = assets.get(source.id)
    const first = resource.instance(nodes[0]),
      second = resource.instance(nodes.at(-1))
    first.sampleClip(30, {})
    const mesh = first.children[0].children[1].geometry
    assert.equal(mesh, second.children[0].children[1].geometry)
    const start = mesh.attributes.position.array.slice()
    second.sampleClip(90, {})
    assert.notDeepEqual(mesh.attributes.position.array, start)
    first.sampleClip(30, {})
    assert.deepEqual(mesh.attributes.position.array, start)
    let released = 0
    mesh.listen(() => released++)
    for (const item of nodes) if (item.asset) item.clip = { index: 1 }
    assets.setup(level, nodes)
    assert.equal(released, 1)
  } finally {
    assets.dispose()
  }
})
