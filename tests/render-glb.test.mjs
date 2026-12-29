import { test } from 'node:test'
import assert from 'node:assert/strict'
import { importAsset, decodeAsset, createPose } from '../packages/engine/assets/index.mjs'
import { node } from '../packages/engine/scene.mjs'
import { MeshAssets, visiblePixel, textureUV } from '../packages/engine/render/glb.mjs'
import {
  Vec2,
  Vec3,
  Texture,
  Flat,
  Mesh,
  Group,
  plane,
  Raycaster,
} from '../packages/engine/render/index.mjs'
import { boat, sprite } from '../tools/studio-assets-fixtures.mjs'
import { pennant } from './engine-clips-fixture.mjs'

const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-5, x + ' versus ' + y)

function layout(data, changes = {}) {
  const file = importAsset(data, { id: 'work' })
  const entry = node('decor', { asset: file.id, ...changes })
  const bank = new MeshAssets()
  bank.setup({ assets: [file] }, [entry])
  const group = bank.get(file.id).instance(entry)
  return { bank, file, entry, group, meshes: group.children[0].children }
}
test('a material keeps separate transforms and coordinate channels for all five glTF texture roles', () => {
  const source = boat(doc => {
    doc.extensionsUsed = ['KHR_texture_transform']
    doc.samplers = [{ wrapS: 33648, wrapT: 33071, magFilter: 9728, minFilter: 9984 }]
    doc.textures[0].sampler = 0
    const primitive = doc.meshes[1].primitives[0],
      mat = doc.materials[1]
    primitive.attributes.TEXCOORD_1 = primitive.attributes.TEXCOORD_0
    const image = (channel, offset, scale, rotation = 0) => ({
      index: 0,
      extensions: { KHR_texture_transform: { texCoord: channel, offset, scale, rotation } },
    })
    mat.pbrMetallicRoughness.baseColorTexture = image(1, [0.13, 0.22], [0.75, 0.25], Math.PI / 2)
    mat.pbrMetallicRoughness.metallicRoughnessTexture = image(0, [-0.17, 0.23], [2, 1.5])
    mat.normalTexture = { ...image(1, [0, 0], [0.5, 0.4]), scale: 0.64 }
    mat.occlusionTexture = { ...image(0, [0.4, 0.375], [1, 1]), strength: 0.72 }
    mat.emissiveTexture = image(1, [0.375, 0.5], [1, 3], -Math.PI / 2)
    mat.emissiveFactor = [0.43, 0.2, 0.1]
    mat.alphaMode = 'MASK'
    mat.alphaCutoff = 0.21
  })
  const { bank, meshes } = layout(source)
  try {
    const { material: m, geometry } = meshes[1]
    assert.equal(m.kind, 'standard')
    assert.deepEqual(m.emissive.toArray(), [0.43, 0.2, 0.1])
    assert.equal(m.alphaTest, 0.21)
    assert.equal(m.side, 'both')
    assert.equal(geometry.attributes.uv1.count, 3)
    const maps = [m.map, m.metalnessMap, m.normalMap, m.aoMap, m.emissiveMap]
    assert.deepEqual(
      maps.map(x => x.channel),
      [1, 0, 1, 0, 1],
    )
    assert.deepEqual(
      maps.map(x => x.colorSpace),
      ['srgb', 'linear', 'linear', 'linear', 'srgb'],
    )
    assert.ok(maps.every(x => x instanceof Texture && x.data === m.map.data))
    assert.ok(
      maps.every(
        x =>
          x.wrapS === 'mirror' &&
          x.wrapT === 'clamp' &&
          x.minFilter === 'nearest-mip-nearest' &&
          x.magFilter === 'nearest' &&
          x.generateMipmaps,
      ),
    )
    assert.equal(m.roughnessMap, m.metalnessMap)
    assert.equal(m.normalScale.x, 0.64)
    assert.equal(m.normalScale.y, 0.64)
    assert.equal(m.aoMapIntensity, 0.72)
    const expected = [
      [0.005, 0.4075],
      [0.33, 0.98],
      [0.125, 0.2],
      [0.65, 0.875],
      [1.875, 0.25],
    ]
    maps.forEach((tex, i) => {
      const uv = textureUV(tex, 0.25, 0.5)
      near(uv.x, expected[i][0])
      near(uv.y, expected[i][1])
    })
    const released = new Set()
    for (const tex of maps) tex.listen(() => released.add(tex))
    bank.dispose()
    assert.equal(released.size, 5)
  } finally {
    bank.dispose()
  }
})
test('unlit, blended and untextured materials retain their own render state', () => {
  const { bank, meshes } = layout(
    boat(doc => {
      doc.extensionsUsed = ['KHR_materials_unlit']
      const paint = doc.materials[1]
      paint.extensions = { KHR_materials_unlit: {} }
      paint.alphaMode = 'BLEND'
      paint.pbrMetallicRoughness.baseColorFactor = [0.2, 0.3, 0.4, 0.35]
      doc.materials[0].pbrMetallicRoughness.baseColorFactor[3] = 0
    }),
  )
  try {
    assert.equal(meshes[0].material.opacity, 1)
    assert.equal(meshes[1].material.kind, 'flat')
    assert.deepEqual(meshes[1].material.color.toArray(), [0.2, 0.3, 0.4])
    assert.equal(meshes[1].material.opacity, 0.35)
    assert.equal(meshes[1].material.depthWrite, false)
    assert.equal(meshes[1].material.transparent, true)
    assert.equal(meshes[2].material.map, null)
    assert.ok(meshes.every(m => m.geometry.attributes.normal.array.every(Number.isFinite)))
  } finally {
    bank.dispose()
  }
})
test('the ray picker and the texture sampler agree on a transparent pixel and a second UV set', () => {
  const { bank, group, meshes } = layout(sprite(), { width: 2, height: 2 })
  try {
    assert.ok(group instanceof Group)
    assert.equal(visiblePixel({ object: meshes[0], uv: new Vec2(0.5, 0.5) }), false)
    const texture = new Texture(new Uint8Array([0, 0, 0, 0, 0, 0, 0, 255]), 2, 1)
    texture.channel = 1
    texture.matrixAutoUpdate = false
    const mesh = new Mesh(plane(1, 1), new Flat({ map: texture, alphaTest: 0.5, side: 'both' }))
    mesh.geometry.setAttribute('uv1', mesh.geometry.attributes.uv.clone())
    const uv1 = mesh.geometry.attributes.uv1
    for (let i = 0; i < uv1.count; i++) uv1.setX(i, 1 - uv1.getX(i))
    const ray = new Raycaster(new Vec3(0.22, 0.15, 1), new Vec3(0, 0, -1))
    const hit = ray.intersectObject(mesh)[0]
    near(hit.uv.x, 0.72)
    near(hit.uv1.x, 0.28)
    assert.equal(visiblePixel(hit), false)
    texture.matrix.set(1, 0, 0.5, 0, 1, 0, 0, 0, 1)
    assert.equal(visiblePixel(hit), true)
    texture.wrapS = 'repeat'
    texture.matrix.set(1, 0, -0.51, 0, 1, 0, 0, 0, 1)
    assert.equal(visiblePixel(hit), true)
    texture.wrapS = 'mirror'
    assert.equal(visiblePixel(hit), false)
    mesh.geometry.dispose()
    mesh.material.dispose()
    texture.dispose()
  } finally {
    bank.dispose()
  }
})
test('animated geometry invalidates bounds and updates shared keys independently of the rest pose', () => {
  const source = pennant()
  const { bank, file, entry, group, meshes } = layout(source, { clip: { index: 0 } })
  try {
    const same = bank.get(file.id).instance(entry)
    const other = bank.get(file.id).instance({ ...entry, clip: { index: 1 } })
    const geometry = meshes[1].geometry
    assert.equal(same.children[0].children[1].geometry, geometry)
    assert.notEqual(other.children[0].children[1].geometry, geometry)
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    const version = geometry.attributes.position.version
    group.sampleClip(60, {})
    const pose = createPose(decodeAsset(file))
    pose.seek(0, 0.5)
    assert.deepEqual(geometry.attributes.position.array, pose.parts[1].attrs.POSITION)
    assert.equal(geometry.boundingBox, null)
    assert.equal(geometry.boundingSphere, null)
    assert.ok(geometry.attributes.position.version > version)
    const fresh = geometry.attributes.position.version
    same.sampleClip(60, {})
    assert.equal(geometry.attributes.position.version, fresh)
    const held = geometry.attributes.position.array.slice()
    other.sampleClip(120, {})
    assert.deepEqual(geometry.attributes.position.array, held)
    const released = []
    geometry.listen(() => released.push('first'))
    other.children[0].children[1].geometry.listen(() => released.push('other'))
    bank.setup({ assets: [file] }, [entry])
    assert.deepEqual(released, ['other'])
    bank.dispose()
    assert.deepEqual(released, ['other', 'first'])
  } finally {
    bank.dispose()
  }
})
