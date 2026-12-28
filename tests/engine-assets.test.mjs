import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { Box3, Vector2, Vector3 } from 'three'
import {
  assetInfo,
  assetBytes,
  importAsset,
  readAssets,
  decodeAsset,
  assetLimits,
} from '../packages/engine/assets/index.mjs'
import { unpack } from '../packages/engine/assets/bounds.mjs'
import { MeshAssets, visiblePixel } from '../packages/engine/assets/webgl.mjs'
import { placement } from '../packages/engine/assets/placement.mjs'
import { readScene, node } from '../packages/engine/scene.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { sampleScene } from '../packages/engine/templates.mjs'
import { Document, branch, historyCost, historyLimits } from '../web/studio/document.mjs'
import { boat, sprite, png } from '../tools/studio-assets-fixtures.mjs'

const point = { x: 1, y: 2, z: 0 }
const model = () => importAsset(boat(), { id: 'mail', name: 'boat.glb' })
const image = () => importAsset(sprite(), { id: 'signal', name: 'sun.png' })
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-5, x + ' versus ' + y)

test('Artwork: binary round trip, colour, UV texture, alpha, hierarchy and copy isolation', () => {
  const glb = boat(),
    record = importAsset(glb)
  const copy = readAssets(JSON.parse(JSON.stringify([record])))[0]
  assert.deepEqual(copy, record)
  assert.ok(Buffer.from(assetBytes(copy)).equals(glb))
  const metadata = assetInfo(record)
  assert.equal(metadata.triangles, 16)
  assert.equal(metadata.vertices, 18)
  assert.equal(metadata.materials, 4)
  assert.equal(metadata.parts, 4)
  assert.ok(metadata.packedBytes < metadata.bytes)
  const mesh = decodeAsset(copy)
  near(mesh.bounds.min.x, 2)
  near(mesh.bounds.max.x, 4)
  near(mesh.bounds.min.y, 2)
  assert.deepEqual(mesh.parts[1].attrs.TEXCOORD_0, new Float32Array([0, 1, 0, 0, 1, 1]))
  assert.deepEqual(
    mesh.parts[1].paint.map.texture.image.pixels.slice(0, 4),
    new Uint8Array([250, 238, 169, 255]),
  )
  mesh.parts[0].attrs.POSITION.fill(9)
  assert.notDeepEqual(decodeAsset(copy).parts[0].attrs.POSITION, mesh.parts[0].attrs.POSITION)
  const png = decodeAsset(image())
  assert.equal(png.pixels[4 * (48 * 96 + 48) + 3], 0)
  assert.equal(png.pixels[4 * (48 * 96 + 80) + 3], 255)
  assert.ok(png.pixels.some((p, i) => i % 4 === 3 && p === 158))
})

test('Artwork: all PNG row filters and indexed transparency decode without image or URL loaders', () => {
  const rows = Buffer.from([
    0, 10, 20, 30, 40, 50, 60, 70, 80, 1, 10, 20, 30, 40, 40, 40, 40, 40, 2, 0, 0, 0, 0, 0, 0, 0, 0,
    3, 5, 10, 15, 20, 20, 20, 20, 20, 4, 0, 0, 0, 0, 0, 0, 0, 0,
  ])
  const { pixels } = decodeAsset(importAsset(png(2, 5, rows)))
  for (let i = 0; i < 5; i++)
    assert.deepEqual([...pixels.subarray(i * 8, (i + 1) * 8)], [10, 20, 30, 40, 50, 60, 70, 80])
  const indexed = png(2, 1, Buffer.from([0, 0b01000000]), {
    depth: 1,
    type: 3,
    extras: [
      ['PLTE', Buffer.from([12, 23, 34, 41, 52, 63])],
      ['tRNS', Buffer.from([0, 211])],
    ],
  })
  assert.deepEqual([...decodeAsset(importAsset(indexed)).pixels], [12, 23, 34, 0, 41, 52, 63, 211])
})

test('Artwork: fixed limits reject oversized declarations and compressed overflow before restoring a scene', () => {
  assert.throws(() => importAsset(new Uint8Array(assetLimits.fileBytes + 1)), /6 MiB/)
  assert.throws(() => importAsset(png(2049, 1, Buffer.of(0))), /2,048/)
  assert.throws(() => importAsset(png(1, 1, Buffer.alloc(500000))), /compressed/)
  assert.throws(() => importAsset(png(1, 1, Buffer.of(7, 1, 2, 3, 4))), /Damaged/)
  assert.throws(() => importAsset(png(1, 1, Buffer.alloc(5), { interlace: 1 })), /interlaced/)
  assert.throws(
    () => importAsset(png(1, 1, Buffer.alloc(5), { extras: [['acTL', Buffer.alloc(8)]] })),
    /static/,
  )
  const broken = sprite()
  broken[33] ^= 8
  assert.throws(() => importAsset(broken), /PNG/)
  const asset = image()
  for (const entry of [
    { ...asset, id: '../../bad' },
    { ...asset, name: '<img>' },
    { ...asset, uri: 'external.png' },
    { ...asset, bytes: asset.bytes - 1 },
    { ...asset, data: '!!' },
    { ...asset, bytes: 0 },
  ])
    assert.throws(() => readAssets([entry]))
  assert.throws(() => readAssets([asset, asset]), /unique/)
  assert.throws(
    () => readAssets(Array.from({ length: 17 }, (_, i) => ({ ...asset, id: 'a' + i }))),
    /16 files/,
  )
  const compressed = deflateSync(Buffer.alloc(2 * 1024 * 1024))
  assert.throws(() => unpack(compressed, 128, 1000), /compressed/)
  assert.throws(() => unpack(compressed, 5000, 1000), /compressed/)
  // A metadata cache must never authorise a subsequently edited payload.
  const [validated] = readAssets([asset])
  validated.data = 'AAAA'
  assert.throws(() => readAssets([validated]), /compressed/)
})

test('Artwork: GLB accepts only embedded static geometry with finite values and valid indices', () => {
  const edits = [
    g => {
      g.buffers[0].uri = 'file.glbin'
    },
    g => {
      g.images[0].uri = 'data:image/png;base64,ABCD'
    },
    g => {
      g.asset.extras = { script: 'ignored' }
    },
    g => {
      g.nodes[1].name = 'https://outside.invalid/model'
    },
    g => {
      g.materials[0].extensions = { KHR_unknown: {} }
    },
    g => {
      g.extensionsRequired = ['KHR_draco_mesh_compression']
    },
    g => {
      g.animations = [{}]
    },
    g => {
      g.skins = [{}]
    },
    g => {
      g.nodes[0].children = [0]
    },
    g => {
      g.nodes[0].children = [1, 1]
    },
    g => {
      g.nodes[0].scale = [0, 1, 1]
    },
    g => {
      g.nodes[0].rotation = [1, 1, 1, 1]
    },
    g => {
      g.accessors[0].count = 500000000
    },
    g => {
      g.accessors[0].sparse = {}
    },
    g => {
      g.accessors[0].componentType = 5123
    },
    g => {
      g.accessors[0].byteOffset = 2
    },
    g => {
      g.bufferViews[0].byteStride = 3
    },
    g => {
      g.bufferViews[0].byteLength = 4
    },
    g => {
      g.meshes[0].primitives[0].mode = 1
    },
    g => {
      g.meshes[0].primitives[0].attributes.POSITION = 555
    },
    g => {
      g.materials[1].pbrMetallicRoughness.baseColorTexture.index = 100
    },
    g => {
      g.images[0].mimeType = 'image/svg+xml'
    },
    (g, b) => b.writeFloatLE(NaN, 0),
    (g, b) => b.writeUInt16LE(65535, g.bufferViews[1].byteOffset),
  ]
  for (const edit of edits)
    assert.throws(() => importAsset(boat(edit)), { name: 'AssetError' }, String(edit))
})

test('Artwork: normalized scene data stays optional and mutable copies cannot modify a running stage', () => {
  const empty = sampleScene('empty')
  assert.equal(Object.hasOwn(empty, 'assets'), false)
  assert.deepEqual(readScene({ ...empty, assets: [] }), empty)
  assert.deepEqual(node('decor', { scale: 5, rotationX: 40 }), node('decor'))
  const extra = node('decor', {
    id: 'tile',
    asset: 'mail',
    scale: 1,
    rotationX: 0,
    rotationZ: -20,
    track: { mode: 'loop', keys: [{ frame: 0 }, { frame: 60, x: 1 }] },
  })
  assert.equal(Object.hasOwn(extra, 'rotationX'), false)
  assert.throws(() => node('group', { asset: 'mail' }), /group/)
  for (const bad of [{ scale: 0 }, { scale: 13 }, { rotationY: NaN }, { rotationZ: 361 }])
    assert.throws(() => node('decor', { asset: 'mail', ...bad }), /scale/)
  const scene = { ...empty, nodes: [...empty.nodes, extra] }
  assert.throws(() => readScene(scene), /missing asset/)
  scene.assets = [model()]
  const game = new Stage(scene)
  try {
    scene.assets[0].data = ''
    const copy = game.level
    const ordered = game.objects
    copy.assets[0].data = 'changed'
    copy.nodes.at(-1).scale = 2
    ordered.at(-1).asset = 'other'
    ordered.at(-1).track.keys[1].x = 100
    assert.ok(assetInfo(game.level.assets[0]).triangles > 0)
    assert.equal(game.objects.at(-1).track.keys[1].x, 1)
    assert.equal(game.objects.at(-1).asset, 'mail')
    assert.equal(game.objects.at(-1).scale, undefined)
    for (let i = 0; i < 55; i++) game.step(2)
    const expected = game.state
    game.seek(0)
    game.seek(55)
    assert.deepEqual(game.state, expected)
    const replay = Stage.fromReplay(game.replay())
    assert.deepEqual(replay.state, expected)
    assert.deepEqual(replay.level.assets, game.level.assets)
    replay.dispose()
  } finally {
    game.dispose()
  }
})

test('Artwork: groups preserve shared references when IDs collide and removal is fully undoable', () => {
  const a = new Document(sampleScene('empty')),
    b = new Document(sampleScene('empty'))
  try {
    a.placeAsset(model(), point)
    const root = a.id
    a.edit(n => {
      n.rotationY = 40
      n.scale = 1.1
    })
    a.placeAsset(image(), point)
    a.reparent(root)
    a.id = root
    a.duplicate()
    assert.equal(a.level.assets.length, 2)
    assert.equal(a.selection.rotationY, 40)
    const group = branch(a.level, root)
    const other = importAsset(sprite('solid'), { id: 'mail', name: 'other.png' })
    b.placeAsset(other, point)
    b.paste(group, point)
    const mapped = b.selection.asset
    assert.notEqual(mapped, 'mail')
    assert.equal(b.level.assets.length, 3)
    assert.ok(b.objects.some(n => n.parent === b.id && n.asset === 'signal'))
    b.paste(group, point)
    assert.equal(b.level.assets.length, 3)
    assert.equal(b.selection.asset, mapped)
    b.replaceAsset(
      mapped,
      importAsset(
        boat(d => {
          d.nodes[0].scale = [2, 2, 2]
        }),
      ),
    )
    assert.equal(assetInfo(b.level.assets.find(asset => asset.id === mapped)).width, 4)
    assert.equal(b.objects.filter(n => n.asset === mapped).length, 2)
    const before = JSON.stringify(b.level)
    b.removeAsset(mapped)
    assert.equal(b.selection.asset, undefined)
    assert.equal(b.selection.rotationY, undefined)
    assert.ok(b.undo())
    assert.equal(JSON.stringify(b.level), before)
    assert.ok(b.redo())
    assert.equal(b.level.assets.length, 2)
    const good = JSON.stringify(b.level)
    assert.throws(() => b.paste({ ...group, assets: [] }, point), /missing asset/)
    assert.equal(JSON.stringify(b.level), good)
    b.undo()
    for (let i = 0; i < 95; i++)
      b.edit(n => {
        n.rotationY = i
      })
    const cost = historyCost(b)
    assert.ok(cost.entries <= historyLimits.entries)
    assert.ok(cost.metadata <= historyLimits.metadata)
    assert.equal(cost.payload, 0)
  } finally {
    a.game.dispose()
    b.game.dispose()
  }
})

test('Artwork: one geometry and material survive duplication, then release on replacement or last removal', () => {
  const mesh = model(),
    sprite = image()
  const bank = new MeshAssets()
  const modelNode = node('decor', { asset: mesh.id, width: 2, height: 2, depth: 2 })
  const level = { assets: [mesh, sprite] }
  bank.setup(level, [modelNode])
  const resource = bank.get(mesh.id)
  const first = resource.instance(modelNode),
    second = resource.instance(modelNode)
  const shape = group => group.children[0].children[1]
  assert.equal(shape(first).geometry, shape(second).geometry)
  assert.equal(shape(first).material, shape(second).material)
  const events = []
  const material = shape(first).material
  for (const [name, item] of [
    ['geometry', shape(first).geometry],
    ['material', material],
    ['texture', material.map],
  ])
    item.addEventListener('dispose', () => events.push(name))
  bank.setup(level, [modelNode, modelNode])
  assert.deepEqual(events, [])
  const swapped = importAsset(spriteData(), { id: mesh.id })
  function spriteData() {
    return assetBytes(sprite)
  }
  bank.setup({ assets: [swapped] }, [modelNode])
  assert.deepEqual(events.sort(), ['geometry', 'material', 'texture'])
  const plane = bank.get(mesh.id).instance(modelNode).children[0].children[0]
  assert.equal(visiblePixel({ object: plane, uv: new Vector2(0.5, 0.5) }), false)
  assert.equal(visiblePixel({ object: plane, uv: new Vector2(0.8, 0.5) }), true)
  bank.setup({ assets: [swapped] }, [])
  assert.equal(bank.entries.size, 0)
  bank.dispose()
})

test('Artwork: the unturned shape fits, rotation preserves size and the platform top remains at its origin', () => {
  const mesh = decodeAsset(model())
  const n = node('decor', { asset: 'mail', width: 1, height: 2, depth: 1 })
  const box = options =>
    new Box3(mesh.bounds.min.clone(), mesh.bounds.max.clone()).applyMatrix4(
      placement(mesh, options),
    )
  const upright = box(n),
    turned = box({ ...n, rotationY: 90 }),
    large = box({ ...n, scale: 2 })
  near(upright.min.y, 0)
  near(upright.getSize(new Vector3()).x, 1)
  near(turned.getSize(new Vector3()).z, 1)
  near(large.getSize(new Vector3()).x, 2)
  near(box({ ...n, kind: 'floor', rotationZ: 35 }).max.y, 0)
})
