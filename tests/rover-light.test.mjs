import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { bake, COURIER, LONG, REACH, WIDE } from '../web/rover-pack/light/bake.mjs'
import { stand, surface } from '../web/rover-pack/light/stand.mjs'
import { widen } from '../web/rover-pack/light/pool.mjs'

const map = bake()
/** Hidden sky at a place beside the middle of the rover: x to the right, z to the back. */
const hidden = (x, z, channel = 0) => {
  const i = Math.round((x / REACH[0]) * (WIDE - 1))
  const j = Math.round(((z + REACH[1]) / (2 * REACH[1])) * LONG - 0.5)
  return map[(j * WIDE + i) * 4 + channel] / 255
}

test('the ground is dark under a rover and light beside it', () => {
  assert.ok(hidden(0, 0) > 0.85, 'under the belly')
  assert.ok(hidden(0.235, 0.286) > 0.9, 'under a tire')
  assert.ok(hidden(0.235, 0.286, 3) > 0.8, 'a tire hides the sky itself')
  assert.ok(hidden(0.235, 0.143, 3) < 0.6, 'between two tires')
  assert.ok(hidden(0.3, 0) > 0.3 && hidden(0.3, 0) < 0.7, 'beside a tire')
  let last = 1
  for (const x of [0.3, 0.4, 0.5, 0.6, 0.7]) {
    assert.ok(hidden(x, 0) < last, 'less and less with the distance')
    last = hidden(x, 0)
  }
  for (let j = 0; j < LONG; j++) assert.ok(map[(j * WIDE + WIDE - 1) * 4] < 6, 'no border')
})

test('a rover in the air darkens the ground less', () => {
  assert.ok(hidden(0, 0, 1) < hidden(0, 0, 0))
  assert.ok(hidden(0, 0, 2) < hidden(0, 0, 1))
})

// A straight road of ten nodes that runs along -z, with a hump that only the drawn mesh has.
const nodes = Array.from({ length: 10 }, (_, k) => ({ x: 0, z: -k, yaw: 0, width: 2 }))
const track = { nodes, length: 10, sample: s => ({ x: 0, y: 0, z: -s, yaw: 0, width: 2 }) }
function mesh(height) {
  const at = []
  const index = []
  for (let r = 0; r <= 10; r++)
    for (let c = 0; c <= 4; c++) {
      at.push(c - 2, height(c - 2, r), -r)
      if (r && c) {
        const a = r * 5 + c
        index.push(a - 6, a - 5, a, a - 6, a, a - 1)
      }
    }
  return {
    geometry: {
      attributes: { position: { array: new Float32Array(at) } },
      index: { array: index },
    },
  }
}

test('the height of the drawn road', () => {
  const at = surface(
    track,
    mesh((x, s) => 0.1 * x + 0.02 * s),
  )
  assert.ok(Math.abs(at(0.3, -4.2, 4.2, 0.3) - (0.03 + 0.084)) < 1e-6)
  assert.ok(Math.abs(at(-1.7, -8.9, 8.9, -1.7) - (-0.17 + 0.178)) < 1e-6)
  assert.ok(Number.isNaN(at(7, -4, 4, 7)))
})

class V4 {
  constructor(x, y, z, w) {
    this.set(x, y, z, w)
  }
  set(x, y, z, w) {
    Object.assign(this, { x, y, z, w })
  }
}
class Data {
  dispose() {}
}
const rover = (more = {}) => ({
  x: 0,
  y: 0,
  z: -4,
  yaw: 0,
  pitch: 0,
  roll: 0,
  s: 4,
  d: 0,
  wheels: Array.from({ length: 6 }, () => ({
    travel: 0,
    load: 1,
    surface: 0,
    contactY: 0,
    ...more,
  })),
})

test('tires touch the drawn road and sink into soft ground', () => {
  const standing = stand({ V4 }, Data)
  standing.shapesOf([COURIER])
  const height = surface(
    track,
    mesh(() => 0.02),
  )
  const bottom = car => car.wheels.map(w => car.y + w.travel + w.rest)
  const hard = rover()
  standing.place([hard], -1, track, height)
  for (const y of bottom(hard)) assert.ok(y < 0.02 && y > 0.014, 'hard ground: ' + y)
  assert.ok(hard.wheels[0].flat > 1, 'flat below')
  const soft = rover({ surface: 5 })
  standing.place([soft], -1, track, height)
  for (const y of bottom(soft)) assert.ok(y < 0.01 && y > -0.002, 'snow: ' + y)
  assert.equal(soft.wheels[0].flat, 0)
  // Placing the same picture again changes nothing.
  const first = soft.wheels[0].rest
  standing.place([soft], -1, track, height)
  assert.equal(soft.wheels[0].rest, first)
  // In the air a tire stays where the simulation has it, and the ground gets lighter.
  const air = rover({ load: 0 })
  air.y = 0.3
  standing.place([air], -1, track, height)
  for (const w of air.wheels) assert.ok(Math.abs(w.rest) < 1e-9)
  assert.ok(Math.abs(standing.uniforms.standAt.value[0].w - 0.28) < 0.001)
})

test('the mirror sees more than the camera', () => {
  const matrix = { elements: [1, 0, 0, 0, 0, 2] }
  widen(matrix, 50, 10)
  const fov =
    (2 * Math.atan((1 / matrix.elements[5]) * 2 * Math.tan(Math.PI / 7.2)) * 180) / Math.PI
  assert.ok(fov > 60 && fov < 63, 'field ' + fov)
  assert.ok(Math.abs(matrix.elements[0] * 2 - matrix.elements[5]) < 1e-12)
})

test('every part of the light that a file calls is imported there', () => {
  const root = new URL('../web/rover-pack/', import.meta.url)
  const names = fs.readdirSync(new URL('light/', root)).map(name => 'light/' + name)
  const text = Object.fromEntries(
    ['light.mjs', 'post.mjs', ...names].map(name => [
      name,
      fs.readFileSync(new URL(name, root), 'utf8').replace(/`[^`]*`|\/\/.*|\/\*[^]*?\*\//g, ''),
    ]),
  )
  const parts = names.flatMap(name =>
    [...text[name].matchAll(/export (?:function|const) (\w+)/g)].map(m => m[1]),
  )
  for (const [name, code] of Object.entries(text))
    for (const part of parts) {
      if (!new RegExp(`(?<![.\\w])${part}\\(`).test(code)) continue
      const known =
        new RegExp(`import \\{[^}]*\\b${part}\\b[^}]*\\}`).test(code) ||
        new RegExp(`(?:function|const|let) ${part}\\b|\\b${part}\\([^)]*\\) \\{`).test(code)
      assert.ok(known, `${name} calls ${part}`)
    }
})
