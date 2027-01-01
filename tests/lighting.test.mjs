import test from 'node:test'
import assert from 'node:assert/strict'
import * as R from '../packages/engine/render/index.mjs'
import {
  channels,
  looks,
  qualities,
  presets,
  lightingSource,
  compileLighting,
  resolveLighting,
  lightingSize,
  bakeField,
  skyPixels,
  tile,
  strata,
  dustCloud,
} from '../packages/engine/lighting/index.mjs'
import { targetBudget, geometryBudget, gpuClock } from '../packages/engine/lighting/diagnostics.mjs'
import { surfaceControls, reflectedCamera } from '../packages/engine/lighting/surfaces.mjs'
import { lightingAddress, shareLighting } from '../web/lighting/address.mjs'
import { prompts, promptFor } from '../web/lighting/prompts.mjs'

import { effects, sections } from '../web/lighting/catalog.mjs'
import { instrument } from '../web/lighting/instrument.mjs'
import { observatory } from '../web/lighting/observatory.mjs'

test('Guide requests are independent of the playable scene', () => {
  assert.deepEqual(Object.keys(prompts).sort(), [...channels].sort())
  assert.equal(new Set(Object.values(prompts)).size, 16)
  assert.throws(() => promptFor('__proto__'), RangeError)
  for (const id of channels) {
    assert.equal(prompts[id], promptFor(id))
    assert.ok(prompts[id].length >= 50 && prompts[id].length < 190)
  }
})

test('All sixteen scene controls belong to one section and have a working deep-link format', () => {
  assert.equal(channels.length, 16)
  assert.deepEqual(sections.flatMap(([, ...ids]) => ids).sort(), [...channels].sort())
  assert.deepEqual(Object.keys(effects).sort(), [...channels].sort())
  for (const id of channels) {
    assert.equal(Object.hasOwn(effects[id], 'prompt'), false)
    assert.ok(effects[id].where && effects[id].scope && effects[id].cost)
    assert.equal(new URL(effects[id].link).protocol, 'https:')
    const state = {
      id,
      amount: 86,
      difference: true,
      preset: 'blue',
      quality: 'economy',
      compare: true,
      split: 37,
      seconds: 4.12,
    }
    assert.deepEqual(lightingAddress(shareLighting(state)), { ...state, play: false })
  }
  assert.equal(lightingAddress('?effect=shadow').id, 'shadows')
  assert.equal(lightingAddress('?effect=hdri').id, 'environment')
  assert.equal(lightingAddress('?effect=volume').id, 'shafts')
  assert.equal(
    lightingAddress('?effect=constructor&quality=__proto__&split=-9&t=NaN').id,
    'environment',
  )
  assert.equal(lightingAddress('?effect=ao&compare=1&split=0').split, 0)
  assert.equal(lightingAddress('', { reduced: true }).play, false)
  assert.equal(lightingAddress('', { mobile: true }).quality, 'economy')
})

test('All preset sources compile to WebAssembly and follow the Veyra clock, including after rewind', () => {
  for (const [preset, look] of Object.entries(looks)) {
    const source = lightingSource({ preset })
    const program = compileLighting(source)
    const first = program.sample(0.25)
    assert.ok(program.bytes > 0)
    for (const id of channels) assert.ok(Math.abs(first.values[id] - presets[preset][id]) < 1e-5)
    assert.ok(Math.abs(program.sample(12).orbit - 12 * look.speed) < 0.00001)
    assert.deepEqual(program.sample(0.25), first)
  }
  const moving = lightingSource().replace(
    'orbit = seconds',
    'bloom = .45 + .4 * sin(seconds * 2.0)\n    orbit = seconds',
  )
  const program = compileLighting(moving)
  assert.ok(Math.abs(program.sample(Math.PI / 4).values.bloom - 0.85) < 1e-5)
  assert.ok(Math.abs(program.sample(Math.PI * 0.75).values.bloom - 0.05) < 1e-5)
  const stateful = compileLighting(
    lightingSource().replace('orbit = seconds', 'grain += .01\n    orbit = seconds'),
  )
  assert.deepEqual(stateful.sample(0), stateful.sample(0))
  assert.ok(Math.abs(stateful.sample(0).values.grain - presets.honey.grain - 0.01) < 1e-5)
})

test('An invalid or unbounded program cannot silently replace a lighting preset', () => {
  const text = lightingSource()
  assert.throws(() => compileLighting(text.replace('state noise', 'state absent')), /noise/)
  assert.throws(() => compileLighting(text.replace('frame(seconds', 'typo(seconds')), /frame/)
  assert.throws(
    () => compileLighting(text.replace('orbit = seconds', 'grain = 1.1 orbit = seconds')),
    /grain/,
  )
  assert.throws(
    () =>
      compileLighting(
        text.replace('orbit = seconds', 'while seconds >= 0.0 { orbit += 1.0 } orbit = seconds'),
      ),
    /execution budget|unreachable/,
  )
  assert.throws(() => compileLighting(' '.repeat(16385)), /16,384/)
  assert.throws(() => compileLighting(text).sample(Infinity), /time/)
  assert.throws(() => resolveLighting('toString'), /preset/)
  assert.throws(() => resolveLighting('honey', { glitter: 1 }), /Unknown/)
  for (const value of [-1, 1.001, NaN, null, '0.5'])
    assert.throws(() => resolveLighting('honey', { noise: value }))
})

test('Quality tiers bound active pixels and avoid empty or oversized targets', () => {
  const area = ([w, h]) => w * h
  for (const [name, q] of Object.entries(qualities)) {
    for (const [w, h] of [
      [320, 680],
      [1920, 1080],
      [32000, 17000],
      [1, 1],
    ]) {
      const size = lightingSize(w, h, 3, name)
      assert.ok(area(size) <= q.pixels)
      assert.ok(size.every(n => n > 0 && n <= 4096))
    }
  }
  const areas = Object.keys(qualities).map(name => area(lightingSize(970, 660, 2, name)))
  assert.ok(areas[0] < areas[1] && areas[1] < areas[2])
  assert.throws(() => lightingSize(10, 0))
  assert.throws(() => lightingSize(10, 10, 1, 'constructor'))
})

test('Periodic noise is seamless, material pixels are deterministic and normal maps encode unit normals', () => {
  for (const sample of [tile, strata]) {
    const a = sample(0.343, 0.274, 6, 9)
    assert.ok(Math.abs(a - sample(-0.657, 3.274, 6, 9)) < 1e-5)
    assert.ok(Math.abs(sample(-1e-6, 0.33, 5, 8) - sample(1e-6, 0.33, 5, 8)) < 1e-5)
  }
  for (const name of ['brass', 'obsidian', 'marble', 'amber', 'ceramic', 'granite', 'leaf']) {
    const fields = bakeField(name, { size: 32 })
    const next = bakeField(name, { size: 32 })
    assert.equal(fields.map.colorSpace, 'srgb')
    assert.equal(fields.roughnessMap.colorSpace, 'linear')
    assert.equal(fields.normalMap.colorSpace, 'linear')
    const rough = new Set()
    const n = fields.normalMap.data
    for (let i = 0; i < n.length; i += 4) {
      const length = Math.hypot(n[i] / 127.5 - 1, n[i + 1] / 127.5 - 1, n[i + 2] / 127.5 - 1)
      assert.ok(Math.abs(length - 1) < 0.015)
      rough.add(fields.roughnessMap.data[i + 1])
    }
    assert.ok(rough.size > 8)
    for (const id of Object.keys(fields)) {
      assert.deepEqual(fields[id].data, next[id].data)
      fields[id].dispose()
      next[id].dispose()
    }
  }
  assert.throws(() => bakeField('brass', { size: 8192 }))
})

test('The panorama stores linear radiance above one and the three skies differ', () => {
  const skies = Object.values(looks).map(look => skyPixels(look, 192, 96))
  for (const map of skies) {
    assert.equal(map.type, 'half')
    assert.equal(map.mapping, 'equirectangular')
    assert.ok(map.data.some(x => x > 15360))
  }
  for (let i = 1; i < skies.length; i++) assert.notDeepEqual(skies[i].data, skies[0].data)
  skies.forEach(m => m.dispose())
})

test('The mirror camera preserves the screen position of points on the reflecting plane', () => {
  const camera = new R.Perspective(42, 1.5, 0.1, 65)
  camera.position.set(1, 2.4, 6)
  camera.lookAt(0, 1.4, 0)
  camera.updateMatrixWorld()
  const mirror = new R.Perspective()
  const matrix = new R.Mat4()
  reflectedCamera(camera, mirror, 0, matrix)
  assert.ok(mirror.position.distanceTo(new R.Vec3(1, -2.4, 6)) < 1e-5)
  for (const p of [
    [0, 0, 0],
    [1, 0, 1],
    [-0.63, 0, 2.24],
  ]) {
    const point = new R.Vec3(...p)
    const reflected = point.clone().applyMatrix4(matrix)
    const at = point.project(camera)
    assert.ok(Math.abs(at.x + reflected.x) < 1e-5)
    assert.ok(Math.abs(at.y - reflected.y) < 1e-5)
  }
  const above = new R.Vec3(0, 1, 0).applyMatrix4(matrix)
  const below = new R.Vec3(0, -1, 0).applyMatrix4(matrix)
  assert.ok(above.z >= -1 && below.z < -1)
})

test('A surface patch contributes the custom environment and restores the owner hooks', () => {
  const material = new R.Standard()
  let calls = 0
  material.patch = shader => {
    calls++
    return shader
  }
  const old = material.patch
  const library = surfaceControls()
  library.attach(material, { amber: true })
  const source = {
    vertex: '',
    fragment: 'void main(){\\n // surface\\n // lighting\\n}',
    uniforms: {},
  }
  material.patch(source)
  assert.equal(calls, 1)
  assert.match(source.fragment, /float chord/)
  assert.match(source.fragment, /vyReflectionLight/)
  assert.throws(() => library.attach(material), /already/)
  library.dispose()
  assert.equal(material.patch, old)
  material.dispose()
})

test('Geometry and target estimates account for shared resources, depth, mipmaps and multisampling', () => {
  const scene = new R.Scene(),
    map = new R.Texture(new Uint8Array(16), 2, 2)
  const mat = new R.Flat({ map })
  const geo = R.box()
  scene.add(new R.Mesh(geo, mat), new R.Mesh(geo, mat))
  const size = geometryBudget(scene)
  assert.equal(size.sourceTextureBytes, 16)
  assert.equal(
    size.geometryBytes,
    geo.index.array.byteLength +
      Object.values(geo.attributes).reduce((s, a) => s + a.array.byteLength, 0),
  )
  const target = new R.Target(60, 40, { samples: 2 })
  target.texture.generateMipmaps = true
  assert.equal(targetBudget(new Map([[target, 8]])), 60 * 40 * (8 + 4) * 3 + (60 * 40 * 8) / 3)
  target.dispose()
  map.dispose()
  mat.dispose()
  geo.dispose()
})

test('Absent or disjoint GPU timings are reported as unavailable', () => {
  const fallback = gpuClock({ getExtension: () => null })
  fallback.begin()
  fallback.end()
  assert.equal(fallback.read().gpuMs, null)
  let disjoint = false,
    deleted = 0
  const timer = gpuClock({
    getExtension: () => ({}),
    getParameter: () => disjoint,
    getQuery: () => null,
    createQuery: () => ({}),
    beginQuery() {},
    endQuery() {},
    QUERY_RESULT_AVAILABLE: 1,
    QUERY_RESULT: 2,
    getQueryParameter: (_, q) => (q === 1 ? true : 8500000),
    deleteQuery: () => deleted++,
  })
  timer.begin()
  timer.end()
  timer.abandon()
  assert.equal(timer.read().gpuTiming, false)
  assert.equal(deleted, 0)
  timer.restore()
  assert.equal(timer.read().gpuTiming, true)
  timer.begin()
  timer.end()
  timer.begin()
  assert.equal(timer.read().gpuMs, 8.5)
  timer.end()
  disjoint = true
  timer.begin()
  assert.equal(timer.read().gpuMs, null)
  assert.equal(deleted, 2)
})

test('The complete room is procedural, the dial rewinds and particles remain bounded', () => {
  const scene = new R.Scene()
  const materials = new Proxy(
    {},
    {
      get(t, key) {
        return t[key] ?? (t[key] = new R.Standard())
      },
    },
  )
  observatory(scene, materials)
  const clock = instrument(scene, materials)
  const pose = orbit => {
    clock.animate(orbit, orbit)
    scene.updateMatrixWorld(true)
    return clock.track.map(node => node.matrixWorld.toArray())
  }
  const start = pose(0.5)
  assert.notDeepEqual(start, pose(3))
  assert.deepEqual(start, pose(0.5))
  let calls = 0,
    triangles = 0
  scene.traverse(o => {
    if (!o.geometry) return
    for (const attr of Object.values(o.geometry.attributes))
      assert.ok(attr.array.every(Number.isFinite))
    calls++
    triangles += o.geometry.index.count / 3
    o.geometry.dispose()
  })
  assert.ok(calls < 60 && triangles > 150000 && triangles < 450000)
  for (const finish of Object.values(materials)) finish.dispose()
  const cloud = dustCloud({ max: 42 })
  cloud.update(1, 320, 1, 200, new R.RGB())
  assert.equal(cloud.object.geometry.drawRange.count, 42)
  cloud.update(1, 320, 0, 200, new R.RGB())
  assert.equal(cloud.object.visible, false)
  cloud.dispose()
})
