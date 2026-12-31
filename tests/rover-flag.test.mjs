// The pennant: what a player may choose, how its light beats, its shapes.
//   node --test tests/rover-flag.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as flag from '../web/rover-pack/flag.mjs'
import { clockOf, light, phase } from '../web/rover-pack/flag/beat.mjs'
import { flags, rainbow, wind } from '../web/rover-pack/flag/hang.mjs'
import { REGION, shape } from '../web/rover-pack/flag/shapes.mjs'
import { equal, loadout, rival } from '../web/rover-pack/arena.mjs'
import '../web/rover-pack/rules.mjs'
import { circuit } from '../web/rover-pack/course/index.mjs'
import { blank, revive } from '../web/rover-pack/driver.mjs'
import { rovers } from '../web/rover-pack/shop.mjs'

const { BEATS, INKS, PARTS, SHAPES, STANDARD } = flag

test('only known pennants pass, and the standard is not written down', () => {
  assert.equal(flag.tidy(undefined), undefined)
  assert.equal(flag.tidy(STANDARD), undefined)
  for (const odd of [
    null,
    7,
    'duck',
    [],
    { shape: 'gun' },
    { ink: ['red'] },
    { beat: '__proto__' },
  ])
    assert.equal(flag.tidy(odd), undefined, JSON.stringify(odd))
  assert.deepEqual(flag.tidy({ shape: 'duck', ink: 'pink', beat: 'strobe', text: '<b>' }), {
    shape: 'duck',
    ink: 'pink',
  })
  assert.deepEqual(flag.full({ shape: 'duck', glow: 3 }), { ...STANDARD, shape: 'duck' })
})

test('a pennant travels with the loadout, also into rooms with equal parts', () => {
  const wears = { shape: 'bolt', ink: 'blue' }
  assert.deepEqual(loadout({ skin: 3, flag: wears }).flag, wears)
  assert.ok(!('flag' in loadout({ skin: 3 })), 'an old save sends what it always sent')
  assert.ok(!('flag' in loadout({ skin: 3, flag: { shape: 'nothing' } })))
  assert.deepEqual(equal({ skin: 3, flag: wears }, circuit(0)).flag, wears)
})

test('bots wear various pennants, the same ones on every machine', () => {
  const all = Array.from({ length: 200 }, (_, i) => flag.rival((i % 30) + 1, 5 + (i / 30) * 9))
  assert.deepEqual(all[7], flag.rival(8, 5 + (7 / 30) * 9))
  const seen = key => new Set(all.map(f => flag.full(f)[key])).size
  assert.equal(seen('shape'), SHAPES.length)
  assert.ok(seen('ink') > 8)
  for (const f of all) assert.deepEqual(flag.tidy(f), f)
  const dressed = Array.from({ length: 12 }, (_, i) =>
    rival({ region: 0, skill: 1, k: i + 1, seed: 7, track: circuit(0) }),
  )
  assert.ok(new Set(dressed.map(r => JSON.stringify(r.loadout.flag))).size > 6)
})

test('the save keeps a pennant for every rover and what was bought', () => {
  const save = {
    v: 2,
    kind: 'pip',
    fleet: { pip: { flag: { shape: 'kite', ink: 'zebra' } }, loaf: {} },
  }
  const back = rovers(JSON.parse(JSON.stringify(save)), 'courier')
  assert.deepEqual(back.fleet.pip.flag, { shape: 'kite' })
  assert.equal(back.fleet.loaf.flag, undefined)
  const p = blank()
  p.flags['shape:duck'] = 1
  assert.deepEqual(revive(JSON.stringify(p)).flags, { 'shape:duck': 1 })
  assert.deepEqual(revive('{"xp":3}').flags, {})
})

test('some are free, some are bought, one is won', () => {
  const free = SHAPES.filter(x => !x.price && !x.prize)
  assert.ok(free.length >= 3)
  assert.ok(flag.open('shape', 'leaf', {}))
  assert.ok(!flag.open('shape', 'duck', {}))
  assert.ok(flag.open('shape', 'duck', { 'shape:duck': 1 }))
  assert.ok(!flag.open('shape', 'checks', { 'shape:checks': 1 }))
  assert.ok(flag.open('shape', 'checks', {}, id => id === 'win'))
  assert.ok(!flag.open('shape', 'gun', { 'shape:gun': 1 }))
  for (const list of Object.values(PARTS)) {
    assert.equal(new Set(list.map(x => x.id)).size, list.length)
    for (const x of list) assert.ok(!(x.price > 200), x.id)
  }
})

test('every pennant has two colours, the light can have its own', () => {
  for (const { id } of INKS)
    for (let skin = 0; skin < 8; skin++)
      for (const c of Object.values(flag.colours({ ink: id }, skin)))
        assert.match(c, /^#[0-9a-f]{6}$/)
  assert.notDeepEqual(flag.colours({ ink: 'livery' }, 0), flag.colours({ ink: 'livery' }, 2))
  const c = flag.colours({ ink: 'white', glow: 'blue' })
  assert.equal(c.ink, flag.item('ink', 'white').ink)
  assert.equal(c.glow, flag.item('ink', 'blue').glow)
})

test('the lamp: half a second on, half a second off, never sudden and never dark', () => {
  const step = 1 / 240
  const list = Array.from({ length: 240 * 4 }, (_, k) => light('blink', k * step))
  const on = list.map(v => v > 0.5)
  assert.equal(on.filter((v, k) => k && v !== on[k - 1]).length, 8)
  assert.ok(Math.abs(on.filter(Boolean).length / on.length - 0.5) < 0.05)
  assert.ok(Math.min(...list) > 0.02 && Math.max(...list) <= 1)
  const jump = Math.max(...list.map((v, k) => (k ? Math.abs(v - list[k - 1]) : 0)))
  assert.ok(jump < 0.08, `a jump of ${jump.toFixed(3)} in 4 ms`)
  // It glows on: a tenth of a second later more is left than after a third.
  assert.ok(light('blink', 0.6) > 3 * light('blink', 0.85))
})

test('nobody is hurt by a flashing pennant', () => {
  for (const { id } of BEATS) {
    let flashes = 0
    let up = false
    for (let t = 0; t < 10; t += 1 / 120) {
      const v = light(id, t)
      assert.ok(v >= 0 && v <= 1)
      if (v > 0.6 && !up) flashes++
      up = v > 0.6 || (up && v > 0.4)
    }
    assert.ok(flashes <= 11, `${id}: ${flashes} flashes in ten seconds`)
    // Reduced motion: a steady light, whatever was chosen.
    assert.equal(light(id, 0.2, true), light(id, 0.8, true))
  }
})

test('the light is a function of the clock alone and every rover has its own beat', () => {
  assert.equal(light('blink', 3.21), light('blink', 3.21))
  assert.equal(light('pulse', -1.5), light('pulse', -1.5))
  const beats = Array.from({ length: 30 }, (_, i) => phase(i))
  assert.equal(new Set(beats.map(b => b.toFixed(3))).size, 30)
  // The lights at the start and the race are one line of time.
  assert.equal(clockOf(0, 3), -3)
  assert.equal(clockOf(0, 0), 0 * -1)
  assert.equal(clockOf(1.5, -1.5), 1.5)
})

test('shapes: whole meshes, light for rovers far away, normals to the outside', () => {
  const outlines = new Set()
  for (const { id } of SHAPES) {
    const [far, race, near] = [0, 1, 2].map(d => shape(id, d))
    for (const s of [far, race, near]) {
      const n = s.position.length / 3
      assert.equal(s.normal.length, n * 3)
      assert.equal(s.color.length, n * 3)
      assert.equal(s.finish.length, n * 4)
      assert.equal(s.uv.length, n * 2)
      for (const list of [s.position, s.normal, s.color, s.finish, s.uv])
        assert.ok(list.every(Number.isFinite), id)
      assert.ok(s.index.every(v => v < n))
      let wrong = 0
      const p = k => s.position.subarray(k * 3, k * 3 + 3)
      for (let i = 0; i < s.index.length; i += 3) {
        const [a, b, c] = [p(s.index[i]), p(s.index[i + 1]), p(s.index[i + 2])]
        const [u, v] = [b.map((q, k) => q - a[k]), c.map((q, k) => q - a[k])]
        const out = [
          u[1] * v[2] - u[2] * v[1],
          u[2] * v[0] - u[0] * v[2],
          u[0] * v[1] - u[1] * v[0],
        ]
        let facing = 0
        for (const k of s.index.subarray(i, i + 3))
          for (let q = 0; q < 3; q++) facing += out[q] * s.normal[k * 3 + q]
        // At a sharp point a normal stands between two faces.
        if (facing < -Math.hypot(...out)) wrong++
      }
      assert.equal(wrong, 0, `${id} shows ${wrong} faces from inside`)
      const high = Math.max(...s.position.filter((_, k) => k % 3 === 1))
      assert.ok(high > 0.1 && high < 0.26, `${id} is ${high} high`)
      for (let k = 3; k < s.finish.length; k += 4) assert.ok([REGION, 6].includes(s.finish[k]))
    }
    const size = s => s.index.length / 3
    assert.ok(size(far) <= 330 && size(race) <= 950 && size(near) <= 3300, id)
    assert.ok(size(far) < size(race) && size(race) < size(near))
    outlines.add([...race.position].map(v => v.toFixed(3)).join())
  }
  assert.equal(outlines.size, SHAPES.length)
  assert.equal(shape('gun', 1), shape('leaf', 1))
})

test('wind: cloth gives way more than plastic, and calm pictures hardly move', () => {
  const at = (v, cloth, calm = false) => wind(v, cloth, calm, {})
  assert.ok(at(9, 1).lean > at(9, 0).lean)
  assert.ok(at(9, 1).high > at(0, 1).high)
  assert.ok(at(9, 1, true).high < 0.03)
  assert.ok(at(1e6, 1).lean < 0.5, 'it never turns its edge to the camera')
  assert.ok(Number.isFinite(at(undefined, 1).lean))
  for (let h = -2; h < 2; h += 0.13) for (const c of rainbow(h, [])) assert.ok(c > 0 && c < 1.1)
})
