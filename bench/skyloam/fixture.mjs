// Load the exact authored project and its intact path stream.
// No frame-time or simulation logic in this CPU fixture substitutes for the browser check.
import { readFileSync as read } from 'node:fs'
import { createHash } from 'node:crypto'
import { instantiate } from '../../src/index.mjs'
import { compilerInstance } from '../../src/compiler-instance.mjs'
import { colors } from '../../gallery/islands/scene.mjs'
import * as R from '../../packages/engine/render/index.mjs'
import assert from 'node:assert/strict'
export const hash = data => createHash('sha256').update(data).digest('hex')
export function launch(key = 902) {
  const sim = read('gallery/islands/sim.vey', 'utf8')
  const program = compilerInstance().compile(sim, { file: 'islands.vey', metadata: true })
  const { arrays: a, exports: e } = instantiate(program)
  e.init(key, false)
  const blocks = e.Land_solid.value
  if (key === 902) assert.equal(blocks, 78263)
  const world = hash(a.Land_cells)
  assert.ok(e.beginBlast())
  while (!e.prepareBlast(6)) {}
  const count = e.crustCount.value,
    step = e.crustStep.value
  const waves = []
  assert.ok(e.shatter(80, Math.max(0, e.Land_top(80, 80)), 80))
  while (!e.waveReady.value) e.primeWave(64)
  for (let i = 0; i < 910; i++) {
    e.blastStep(1 / 120, 3200)
    if (e.blastAge.value >= 0)
      waves.push({
        age: e.blastAge.value,
        count: e.birthCount.value,
        active: e.moving.value,
        ring: e.blastRadius.value,
        terrain: !!e.blastActive.value,
      })
    if (!e.blastActive.value && !e.moving.value) break
  }
  assert.equal(e.birthCount.value, blocks)
  assert.equal(e.Land_solid.value, 0)
  assert.equal(e.fallen.value, blocks)
  return {
    a,
    e,
    blocks,
    count,
    step,
    waves,
    world,
    sim: hash(program.bytes),
    paths: hash(a._seq_paths_data.subarray(0, blocks * 2)),
  }
}
export function assembly(src) {
  const artifact = compilerInstance().compile(src, {
    file: 'gallery/islands/raster.vey',
    metadata: true,
  })
  return { artifact, hash: hash(artifact.bytes) }
}
export function makeRaster(source, ctx) {
  const { artifact, hash: wasm } = assembly(source)
  const { arrays: b, exports: api } = instantiate(artifact)
  b.paint.set(
    colors.map(c => {
      const hex = parseInt(c.slice(1), 16)
      return 0xff000000 | ((hex & 255) << 16) | (hex & 0xff00) | ((hex >>> 16) & 255)
    }),
  )
  b.stream.set(ctx.a._seq_paths_data.subarray(0, Math.min(ctx.blocks * 2, b.stream.length)))
  b.faces.set(ctx.a.crust.subarray(0, ctx.count))
  b.peaks.set(ctx.a.skyline)
  b.ticks.set(ctx.a.departure)
  assert.ok(api.ground(ctx.count, ctx.step))
  let dimensions = 0
  function pose(aerial, w, h, phone, angle = 0, zoom = 1) {
    const c = new R.Perspective(44, w / h, 0.4, 560)
    const pitch = aerial ? 0.59 : 0.134,
      yaw = (aerial ? 0.54 : 0.68) + angle,
      r = (phone ? 239 : 139) * zoom
    if (aerial)
      c.position.set(
        80 + r * Math.cos(pitch) * Math.sin(yaw),
        31 + r * Math.sin(pitch),
        80 + r * Math.cos(pitch) * Math.cos(yaw),
      )
    else c.position.set(77.8, 38.2, 81.4)
    c.rotation.set(-pitch, yaw, 0, 'YXZ')
    c.fov = aerial ? (phone ? 63 : 51) : phone ? 79 : 66
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    b.matrix.set(c.matrixWorldInverse.elements)
    const { x, y, z } = c.position
    assert.ok(api.camera(w, h, h * c.projectionMatrix.elements[5] * 0.5, x, y, z))
    dimensions = w * h
  }
  function frame(wave, clock = false) {
    b.picture.fill(0xff6a4b36, 0, dimensions)
    const t0 = clock ? performance.now() : 0
    api.begin()
    const t1 = clock ? performance.now() : 0
    if (wave.terrain) api.terrain(wave.ring, -1, 0, 0, 0, 0)
    const t2 = clock ? performance.now() : 0
    api.age(wave.age)
    if (wave.active) api.flying(wave.count)
    if (!clock) return
    const t3 = performance.now()
    const info = { clear: t1 - t0, terrain: t2 - t1, flying: t3 - t2, frame: t3 - t0 }
    for (const k of ['visible', 'retired', 'solid', 'tiny', 'occluded', 'submitted'])
      info[k] = api[k].value
    return info
  }
  return { wasm, b, api, pose, frame, bytes: artifact.bytes.length, headers: b }
}
export const scenarios = [
  { tag: 'wide-aerial', args: [true, 915, 572, false] },
  { tag: 'wide-close', args: [false, 915, 572, false] },
  { tag: 'portrait-aerial', args: [true, 360, 690, true] },
  { tag: 'portrait-close', args: [false, 360, 690, true] },
]
export const controlSource = () => read('.tmp/skyloam-order/original.vey', 'utf8')
export const draftSource = () => read('.tmp/skyloam-order/candidate.vey', 'utf8')
