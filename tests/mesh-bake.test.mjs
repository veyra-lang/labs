import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { bakeScene, meshLimits, vertexStride } from '../packages/engine/mesh/index.mjs'
import { geometrySet, makeModel } from '../packages/engine/art.mjs'
import { colours } from '../packages/engine/appearance.mjs'
import { ordered, node } from '../packages/engine/scene.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { sampleScene } from '../packages/engine/templates.mjs'
import { importAsset, assetBytes } from '../packages/engine/assets/index.mjs'
import { MeshAssets } from '../packages/engine/assets/webgl.mjs'
import { boat, sprite, readGLB, glb } from '../tools/studio-assets-fixtures.mjs'

const near = (x, y, tol = 1e-5) => assert.ok(Math.abs(x - y) <= tol, x + ' != ' + y)
function vertex(baked, index) {
  const v = new DataView(
    baked.vertices.buffer,
    baked.vertices.byteOffset + vertexStride * index,
    vertexStride,
  )
  const f = i => v.getFloat32(i, true)
  return {
    xyz: new T.Vector3(f(0), f(4), f(8)),
    normal: new T.Vector3(f(12), f(16), f(20)),
    uv: [f(24), f(28)],
    color: [v.getUint8(32), v.getUint8(33), v.getUint8(34), v.getUint8(35)],
    part: v.getUint32(36, true),
  }
}
function audit(baked) {
  const { vertices, parts, textures } = baked
  assert.ok(vertices instanceof Uint8Array)
  assert.equal(vertices.byteLength % 120, 0)
  assert.equal(vertices.byteLength, vertices.buffer.byteLength)
  assert.equal(vertexStride, 40)
  let cursor = 0
  const p = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3()
  const data = new DataView(vertices.buffer)
  for (const [id, part] of parts.entries()) {
    assert.equal(part.first, cursor)
    assert.ok(part.count > 0 && part.count % 3 === 0)
    assert.ok(part.texture >= -1 && part.texture < textures.length)
    assert.ok(part.origin.every(Number.isFinite))
    assert.ok(part.emissive.every(x => Number.isFinite(x) && x >= 0 && x <= 1))
    for (const key of ['metal', 'rough', 'cutoff']) assert.ok(part[key] >= 0 && part[key] <= 1)
    for (const key of ['unlit', 'double', 'blend']) assert.equal(typeof part[key], 'boolean')
    for (let i = 0; i < part.count; i++, cursor++) {
      const offset = cursor * vertexStride
      if (data.getUint32(offset + 36, true) !== id) assert.fail('wrong part ID at ' + cursor)
      for (let j = 0; j < 8; j++)
        if (!Number.isFinite(data.getFloat32(offset + j * 4, true))) assert.fail('nonfinite vertex')
      p.set(
        data.getFloat32(offset + 12, true),
        data.getFloat32(offset + 16, true),
        data.getFloat32(offset + 20, true),
      )
      if (Math.abs(p.length() - 1) > 1e-6) assert.fail('non-unit normal')
      const d = i % 3 === 0 ? a : i % 3 === 1 ? b : c
      d.set(
        data.getFloat32(offset, true),
        data.getFloat32(offset + 4, true),
        data.getFloat32(offset + 8, true),
      )
      if (i % 3 === 2 && b.sub(a).cross(c.sub(a)).lengthSq() === 0)
        assert.fail('zero area triangle')
    }
  }
  assert.equal(cursor * vertexStride, vertices.byteLength)
  assert.ok(cursor <= meshLimits.vertices)
  assert.ok(parts.length <= meshLimits.parts)
  for (const texture of textures) {
    assert.ok(texture.pixels instanceof Uint8Array)
    assert.equal(texture.pixels.length, 4 * texture.width * texture.height)
  }
}

test('scene meshes: all four samples bake without DOM or WebGL and keep node order, animation roles and exact byte ranges', () => {
  assert.equal(typeof document, 'undefined')
  for (const [id, triangles, parts] of [
    ['orchard', 25128, 28],
    ['crossing', 26776, 25],
    ['midnight', 15520, 17],
    ['empty', 11656, 9],
  ]) {
    const level = sampleScene(id)
    const scene = JSON.stringify(level)
    const one = bakeScene(level),
      two = bakeScene(scene)
    assert.equal(JSON.stringify(level), scene)
    assert.deepEqual(one, two)
    assert.notEqual(one.vertices.buffer, two.vertices.buffer)
    assert.deepEqual(one.palette, colours(level))
    assert.equal(one.vertices.byteLength, triangles * 120)
    assert.equal(one.parts.length, parts)
    assert.equal(one.textures.length, 0)
    audit(one)
    const nodes = ordered(level)
    const record = role => one.parts.find(part => part.role === role)
    assert.deepEqual(record('leftFoot').origin, [-0.13, 0.11, 0])
    assert.deepEqual(record('rightFoot').origin, [0.13, 0.11, 0])
    assert.deepEqual(record('scarf').origin, [-0.16, 0.71, -0.19])
    assert.deepEqual(record('body').origin, [0, 0, 0])
    assert.deepEqual(record('portal').origin, [0, 1.1, 0])
    assert.equal(record('portal').unlit, true)
    assert.equal(record('body').unlit, false)
    assert.equal(record('body').metal, 0.015)
    assert.equal(record('body').rough, 0.92)
    assert.equal(record('shore').node, -1)
    assert.equal(record('boats').node, -1)
    assert.equal(
      one.parts.some(p => p.role === 'water' || p.role === 'shadow'),
      false,
    )
    for (let i = 0; i < nodes.length; i++)
      assert.equal(
        one.parts.some(p => p.node === i),
        nodes[i].kind !== 'group',
      )
  }
})

test('scene meshes: background geometry follows the chosen backdrop and reordering children preserves their owning indices', () => {
  const level = sampleScene('orchard')
  level.nodes.reverse()
  for (const backdrop of ['city', 'plain', 'draft', 'transparent']) {
    level.appearance = { backdrop, sky: '#13579b' }
    const mesh = bakeScene(level)
    assert.equal(mesh.palette.backdrop, backdrop)
    assert.equal(mesh.palette.sky, '#13579b')
    assert.ok(mesh.parts.every(part => part.node >= 0))
    const nodes = ordered(level)
    for (const [role, kind] of [
      ['body', 'player'],
      ['rotor', 'decor'],
      ['portal', 'portal'],
      ['light', 'light'],
      ['flag', 'flag'],
    ]) {
      for (const part of mesh.parts.filter(p => p.role === role))
        assert.equal(nodes[part.node].kind, kind)
    }
  }
})

function materialPose(item, n, controls, id) {
  const { x, y, z, face, stride, v, time, yaw, home } = controls
  const root = item.group
  root.position.set(x, y, z)
  if (item.body) {
    root.rotation.y = face
    item.body.position.y = 0.054 * Math.abs(stride) - 0.025
    item.body.rotation.x = Math.min(v * 0.026, 0.24)
    item.body.rotation.z = Math.sin(time * 3) * 0.022
    item.feet[0].position.z = stride * 0.148
    item.feet[0].position.y = 0.11 + Math.max(0, stride) * 0.115
    item.feet[1].position.z = -stride * 0.148
    item.feet[1].position.y = 0.11 + Math.max(0, -stride) * 0.115
    item.scarf.rotation.x = -0.46 + Math.sin(time * 9) * 0.13 + Math.min(0.48, v * 0.1)
  } else if (item.light) {
    item.light.rotation.y = yaw + Math.sin(time * 2.35 + id) * 0.76
    item.light.position.y = n.height * 0.53 + 0.105 * Math.sin(time * 3 + id)
  } else if (item.flag) {
    item.flag.rotation.y = 0.27 + Math.sin(time * 4 + id) * 0.3
    item.flag.position.y = n.height * (home === id ? 0.91 : 0.71)
  } else if (item.portal) {
    item.portal.rotation.y = yaw
    item.portal.rotation.z = time * 0.75
  } else if (item.rotor) item.rotor.rotation.z = -time * 2.7
  root.updateMatrixWorld(true)
}

function portablePose(part, n, controls) {
  const { x, y, z, face, stride, v, time, yaw, home } = controls
  const { node: id, role, origin } = part
  const pose = new T.Matrix4().makeTranslation(x, y, z)
  const rotate = (axis, angle) => pose.multiply(new T.Matrix4()['makeRotation' + axis](angle))
  const move = (x, y, z) => pose.multiply(new T.Matrix4().makeTranslation(x, y, z))
  if (['body', 'leftFoot', 'rightFoot', 'scarf'].includes(role)) {
    rotate('Y', face)
    move(0, 0.054 * Math.abs(stride) - 0.025, 0)
    rotate('X', Math.min(v * 0.026, 0.24))
    rotate('Z', Math.sin(time * 3) * 0.022)
    if (role === 'scarf') {
      move(...origin)
      rotate('X', -0.46 + Math.sin(time * 9) * 0.13 + Math.min(0.48, v * 0.1))
    } else if (role !== 'body') {
      const phase = role === 'leftFoot' ? stride : -stride
      move(origin[0], origin[1] + Math.max(0, phase) * 0.115, origin[2] + phase * 0.148)
    }
  } else if (role === 'light') {
    move(0, n.height * 0.53 + 0.105 * Math.sin(time * 3 + id), 0)
    rotate('Y', yaw + Math.sin(time * 2.35 + id) * 0.76)
  } else if (role === 'flag') {
    move(0, n.height * (home === id ? 0.91 : 0.71), 0)
    rotate('Y', 0.27 + Math.sin(time * 4 + id) * 0.3)
  } else if (role === 'portal') {
    move(...origin)
    rotate('Y', yaw)
    rotate('Z', time * 0.75)
  } else if (role === 'rotor') {
    move(...origin)
    rotate('Z', -time * 2.7)
  }
  return pose
}

test('scene meshes: origin-based poses agree with the Three.js hierarchy while running, jumping and landing', () => {
  const level = sampleScene('orchard')
  const game = new Stage(level),
    nodes = game.objects
  const baked = bakeScene(level)
  const registry = geometrySet(),
    material = new T.MeshStandardMaterial(),
    light = new T.MeshBasicMaterial()
  const items = nodes.map((n, id) => makeModel(n, id, registry, material, light))
  let face = 1.13
  try {
    for (let tick = 0; tick <= 366; tick++) {
      if (tick > 0) game.step(tick <= 89 || tick > 189 ? 2 : 18)
      const state = game.state
      const v = Math.hypot(state.vx, state.vz)
      if (v > 0.12) face = Math.atan2(state.vx, state.vz)
      if (![0, 55, 90, 116, 188, 245, 310, 366].includes(tick)) continue
      const time = tick / 120,
        stride = state.grounded ? Math.sin(tick * 0.16) * Math.min(1, v / 4) : 0.25
      for (const part of baked.parts) {
        const id = part.node
        if (id < 0) continue
        const n = nodes[id],
          item = items[id]
        const a = game.vm.arrays
        const [x, y, z] =
          n.kind === 'player'
            ? [state.playerX, state.playerY, state.playerZ]
            : [a['item.x'][id], a['item.y'][id], a['item.z'][id]]
        const controls = { x, y, z, face, stride, v, time, yaw: 0.71, home: state.home }
        materialPose(item, n, controls, id)
        const pose = portablePose(part, n, controls)
        const parent =
          part.role === 'body'
            ? item.body.children[0]
            : part.role === 'leftFoot'
              ? item.feet[0]
              : part.role === 'rightFoot'
                ? item.feet[1]
                : part.role === 'root'
                  ? item.group.children.find(
                      c => c.isMesh && ![item.portal, item.rotor, item.flag].includes(c),
                    )
                  : item[part.role]
        const attr = parent.geometry.attributes.position
        assert.equal(attr.count, part.count)
        for (const offset of [0, Math.floor(part.count / 2), part.count - 1]) {
          const expected = new T.Vector3()
            .fromBufferAttribute(attr, offset)
            .applyMatrix4(parent.matrixWorld)
          const actual = vertex(baked, part.first + offset).xyz.applyMatrix4(pose)
          near(actual.distanceTo(expected), 0, 1e-6)
        }
      }
    }
    assert.equal(game.state.won, true)
  } finally {
    game.dispose()
    for (const item of items) item.group.traverse(o => o.geometry?.dispose())
    registry.dispose()
    material.dispose()
    light.dispose()
  }
})

function fixture(data, name = 'test') {
  const level = sampleScene('empty')
  level.appearance = { backdrop: 'plain' }
  level.assets = [importAsset(data, { id: name })]
  level.nodes.push(node('decor', { asset: name, id: 'sample', width: 4, height: 2, depth: 3 }))
  return level
}
test('scene meshes: duplicated PNG planes share one upright, straight-alpha texture with clamp wrapping', () => {
  const level = fixture(sprite())
  level.nodes.push({ ...level.nodes[3], id: 'copy', rotationZ: 90, scale: 2 })
  const baked = bakeScene(level)
  audit(baked)
  const planes = baked.parts.filter(p => p.node >= 3)
  assert.equal(planes.length, 2)
  assert.equal(baked.textures.length, 1)
  const image = baked.textures[0]
  assert.deepEqual([image.width, image.height, image.wrapS, image.wrapT], [96, 96, 33071, 33071])
  assert.equal(image.pixels[4 * (48 * 96 + 48) + 3], 0)
  assert.ok(image.pixels.some((v, i) => i % 4 === 3 && v === 158))
  for (const part of planes) {
    assert.equal(part.texture, 0)
    assert.equal(part.role, 'root')
    assert.ok(part.blend && part.double && part.unlit)
    assert.equal(part.count, 6)
    near(part.cutoff, 1 / 255)
    for (let k = 0; k < 6; k++) {
      const { xyz, uv, color } = vertex(baked, part.first + k)
      assert.deepEqual(color, [255, 255, 255, 255])
      if (part.node === 3) {
        near(xyz.x, uv[0] * 2 - 1)
        near(xyz.y, 2 - 2 * uv[1])
      }
    }
  }
  const bytes = assetBytes(level.assets[0])
  image.pixels.fill(0)
  assert.deepEqual(assetBytes(level.assets[0]), bytes)
  assert.notDeepEqual(bakeScene(level).textures[0].pixels, image.pixels)
})

test('scene meshes: GLB fits and rotations match MeshAssets while preserving indexed vertices, UV1, transforms and sampler modes', () => {
  const data = boat(doc => {
    doc.extensionsUsed = ['KHR_texture_transform']
    doc.samplers = [{ wrapS: 33648, wrapT: 33071 }]
    doc.textures[0].sampler = 0
    const primitive = doc.meshes[1].primitives[0]
    primitive.attributes.TEXCOORD_1 = primitive.attributes.TEXCOORD_0
    delete primitive.attributes.TEXCOORD_0
    const mat = doc.materials[1]
    mat.emissiveFactor = [0.1, 0.2, 0.3]
    mat.alphaMode = 'MASK'
    mat.alphaCutoff = 0.21
    mat.pbrMetallicRoughness.baseColorFactor = [0.25, 0.5, 0.8, 0.43]
    mat.pbrMetallicRoughness.baseColorTexture.extensions = {
      KHR_texture_transform: {
        texCoord: 1,
        offset: [0.13, 0.22],
        scale: [0.75, 0.25],
        rotation: Math.PI / 2,
      },
    }
    doc.nodes[1].scale = [-1, 2, 1]
  })
  const level = fixture(data)
  Object.assign(level.nodes[3], { rotationX: 23, rotationY: -54, rotationZ: 13, scale: 1.55 })
  const baked = bakeScene(level)
  audit(baked)
  const parts = baked.parts.filter(part => part.node === 3)
  assert.deepEqual(
    parts.map(p => p.count),
    [36, 3, 3, 6],
  )
  const sail = parts[1]
  assert.equal(sail.texture, 0)
  assert.deepEqual(sail.emissive, [0.1, 0.2, 0.3])
  assert.equal(sail.cutoff, 0.21)
  assert.equal(sail.metal, 0.1)
  assert.equal(sail.rough, 0.78)
  assert.equal(sail.unlit, false)
  assert.equal(sail.blend, false)
  const { wrapS, wrapT } = baked.textures[0]
  assert.deepEqual([wrapS, wrapT], [33648, 33071])
  const uvs = [
    [-0.12, 0.22],
    [-0.12, 0.97],
    [0.13, 0.22],
  ]
  for (let i = 0; i < 3; i++) {
    const { uv, color } = vertex(baked, sail.first + i)
    near(uv[0], uvs[i][0])
    near(uv[1], uvs[i][1])
    assert.deepEqual(color, [137, 188, 231, 110])
  }
  const assets = new MeshAssets()
  try {
    assets.setup(level, level.nodes)
    const item = assets.get('test').instance(level.nodes[3])
    item.updateMatrixWorld(true)
    const meshes = item.children[0].children
    for (const [id, m] of meshes.entries()) {
      const { index, attributes } = m.geometry
      const normal = new T.Matrix3().getNormalMatrix(m.matrixWorld)
      for (let k = 0; k < index.count; k++) {
        const expected = new T.Vector3()
          .fromBufferAttribute(attributes.position, index.getX(k))
          .applyMatrix4(m.matrixWorld)
        const norm = new T.Vector3()
          .fromBufferAttribute(attributes.normal, index.getX(k))
          .applyNormalMatrix(normal)
        const actual = vertex(baked, parts[id].first + k)
        near(actual.xyz.distanceTo(expected), 0)
        if (norm.lengthSq()) near(actual.normal.distanceTo(norm), 0)
      }
    }
  } finally {
    assets.dispose()
  }
})

test('scene meshes: normalized vertex RGBA multiplies a linear material before sRGB encoding', () => {
  const { doc, bin } = readGLB(boat())
  const rgba = Buffer.from([255, 64, 128, 128, 255, 64, 128, 128, 255, 64, 128, 128])
  const primitive = doc.meshes[1].primitives[0]
  const view =
    doc.bufferViews.push({
      buffer: 0,
      byteOffset: bin.length,
      byteLength: rgba.length,
      target: 34962,
    }) - 1
  primitive.attributes.COLOR_0 =
    doc.accessors.push({
      bufferView: view,
      componentType: 5121,
      normalized: true,
      count: 3,
      type: 'VEC4',
    }) - 1
  doc.buffers[0].byteLength = bin.length + rgba.length
  doc.materials[1].alphaMode = 'BLEND'
  doc.materials[1].pbrMetallicRoughness.baseColorFactor = [1, 0.5, 0.25, 0.5]
  const baked = bakeScene(fixture(glb(doc, Buffer.concat([bin, rgba]))))
  const part = baked.parts.find(p => p.texture >= 0)
  assert.deepEqual(vertex(baked, part.first).color, [255, 99, 99, 64])
  assert.equal(part.blend, true)
})

test('scene meshes: zero-area triangles are dropped, all-degenerate parts and oversized scenes fail explicitly', () => {
  const { doc, bin } = readGLB(boat())
  const i = doc.meshes[0].primitives[0].indices
  const v = doc.bufferViews[doc.accessors[i].bufferView]
  bin.fill(0, v.byteOffset, v.byteOffset + 6)
  const mixed = bakeScene(fixture(glb(doc, bin)))
  audit(mixed)
  assert.equal(mixed.parts.find(p => p.node === 3).count, 33)
  bin.fill(0, v.byteOffset, v.byteOffset + v.byteLength)
  assert.throws(() => bakeScene(fixture(glb(doc, bin))), /zero-area/)
  const oversized = sampleScene('empty')
  for (let i = 0; i < 85; i++)
    oversized.nodes.push(node('floor', { id: 'tile' + i, width: 140, height: 2, depth: 140 }))
  assert.throws(() => bakeScene(oversized), /400,000 triangles/)
})
