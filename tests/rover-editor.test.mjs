import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { build } from '../web/rover-pack/course/build.mjs'
import { check } from '../web/rover-pack/course/check.mjs'
import { circuit } from '../web/rover-pack/course/index.mjs'
import { KINDS } from '../web/rover-pack/course/kinds.mjs'
import { live } from '../web/rover-pack/course/live.mjs'
import { known } from '../web/rover-pack/course/plans.mjs'
import { pack as letters, unpack } from '../web/rover-pack/duel.mjs'
import * as edit from '../web/rover-pack/editor-edits.mjs'
import { LONGEST, decode, encode } from '../web/rover-pack/editor-link.mjs'
import { LIMITS, metresOf, placeOf, pose, road } from '../web/rover-pack/editor-line.mjs'
import { SHAPES } from '../web/rover-pack/editor-shapes.mjs'
import { MOST_KEPT, shelf } from '../web/rover-pack/editor-shelf.mjs'
import {
  PLACES,
  PROPS,
  SHOWN,
  TYPES,
  clean,
  copyOf,
  idOf,
  nameOf,
  planOf,
  roadOf,
} from '../web/rover-pack/editor-sketch.mjs'
import { begin } from '../web/rover-pack/editor-starts.mjs'
import { layout, tuned } from '../web/rover-pack/race.mjs'
import { game } from '../web/rover-server/game/sim.mjs'

const dice = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const SQUARE = [
  [0, 0],
  [9, 0],
  [9, 9],
  [0, 9],
].map(([x, z]) => ({ x, z }))
const bare = clean({ points: SQUARE })

const { Ns } = game()
const wasm = new WebAssembly.Module(
  readFileSync(new URL('../web/rover-server/game/rally.wasm', import.meta.url)),
)
/** One lap of the bot on a circuit, by the same rules as in the game. */
function lap(track, most = 150) {
  const kit = { skin: 0, tires: 1, motor: 0, battery: 0, gear: 0.5, springs: 0.5, bias: 0.5 }
  const options = { players: [kit], laps: 1, skill: 2, seed: 7 }
  const base = live(Ns(wasm, track, options), track, options)
  const race = tuned(base, track, { skill: 2, items: layout(track, { nuts: false }) })
  const [car] = race.cars
  let [far, since] = [car.progress, 0]
  while (!car.finished && race.tick < most * 120) {
    race.step([null])
    if (car.progress > far + 1) [far, since] = [car.progress, race.tick]
    if (race.tick - since > 1200) return { stuck: car.s }
  }
  return { time: car.finished }
}

/** Any change that the screen can make, with random numbers. Returns [name, result]. */
function anything(now, r) {
  const between = (a, b) => a + r() * (b - a)
  const whole = (a, b) => Math.floor(between(a, b + 1))
  const one = list => list[whole(0, list.length - 1)]
  const { sketch, line } = now
  const s = between(0, line.length)
  const d = between(-4, 4)
  const k = whole(0, sketch.points.length - 1)
  const p = sketch.points[k]
  const i = whole(0, sketch.items.length - 1)
  const some = sketch.items.length > 0
  const all = {
    move: () => edit.movePoint(now, k, p.x + between(-7, 7), p.z + between(-7, 7)),
    add: () => edit.addPoint(now, s, pose(line, s, between(-5, 5))),
    drop: () => edit.dropPoint(now, k),
    draw() {
      const a = pose(line, s)
      const b = pose(line, s + between(15, 60))
      const wide = between(-9, 9)
      return edit.draw(
        now,
        Array.from({ length: 20 }, (_, n) => ({
          x: a.x + ((b.x - a.x) * n) / 19 + Math.sin((n / 19) * Math.PI) * wide,
          z: a.z + ((b.z - a.z) * n) / 19 + Math.sin((n / 19) * Math.PI) * wide * 0.6,
        })),
      )
    },
    start: () => edit.moveStart(now, s),
    bridge: () => line.bridges.length && edit.swapBridge(now, whole(0, line.bridges.length - 1)),
    turn: () => edit.turnRound(now),
    lift: () => edit.lift(now, k, between(0, 6)),
    ground: () => edit.paintRoad(now, 'ground', s, between(2, 40), whole(0, 8)),
    width: () => edit.paintRoad(now, 'width', s, between(3, 40), whole(2, 5)),
    item: () => edit.addItem(now, one(TYPES), s, r() < 0.5, r() < 0.5 ? d : null),
    item2: () => edit.addItem(now, one(TYPES), s),
    shift: () => some && edit.moveItem(now, i, s, d),
    stretch: () => some && edit.stretchItem(now, i, between(1, 30)),
    set() {
      if (!some) return
      const { rows } = SHOWN[sketch.items[i].type]
      if (!rows.length) return
      const [key] = one(rows)
      const [least, most] = KINDS[sketch.items[i].type].params[key]
      return edit.setItem(now, i, key, between(least, most))
    },
    flip: () => some && edit.flipItem(now, i),
    copy: () => some && edit.copyItem(now, i),
    cut: () => some && edit.dropItem(now, i),
    thing: () => edit.addThing(now, whole(0, PROPS.length - 1), s, d),
    pad: () => edit.addPad(now, s, d),
    unpad: () => sketch.boosts.length && edit.dropPad(now, 0),
    look: () => ({
      line,
      sketch: {
        ...sketch,
        place: whole(0, PLACES.length - 1),
        time: whole(0, 4),
        sky: whole(0, 5),
      },
    }),
  }
  const name = one(Object.keys(all))
  return [name, all[name]()]
}

test('two hundred random edits never leave a circuit that cannot be driven', () => {
  const r = dice(1)
  let now = edit.drawNew(bare, SHAPES[1].line)
  let kept = 0
  let refused = 0
  let laps = 0
  for (let turn = 0; kept < 200; turn++) {
    assert.ok(turn < 600, 'too many edits are refused')
    const [name, next] = anything(now, r)
    if (!next) continue
    if (next.no) {
      assert.ok(edit.WHY[next.no], `no words for "${next.no}"`)
      refused++
      continue
    }
    const { plan, track, stop } = edit.prove(next)
    // The screen asks the same question and goes back when the answer is no.
    if (stop) {
      refused++
      continue
    }
    const { sketch, line } = next
    assert.deepEqual(line.wrong, [], name)
    assert.deepEqual(clean(sketch), sketch, name)
    assert.deepEqual(roadOf(sketch), line, name)
    const { sketch: back, best } = decode(encode(sketch, 41.234))
    assert.deepEqual(back, sketch, name)
    assert.equal(best, 41.234)
    // The plan survives JSON, and whoever builds it gets the same road.
    const sent = JSON.parse(JSON.stringify(plan))
    assert.deepEqual(sent, plan)
    assert.equal(idOf(sent), plan.id)
    assert.deepEqual(
      check(sent).filter(n => n.stop),
      [],
      name,
    )
    if (kept % 25 === 24) {
      const { time, stuck } = lap(track)
      assert.ok(time > 5 || stuck !== undefined)
      laps++
    }
    now = { sketch, line }
    kept++
  }
  assert.equal(laps, 8)
  assert.ok(refused < 200, `${refused} edits refused`)
})

test('the circuits that a new one begins with can be driven at once', () => {
  for (let k = 0; k < 4; k++) {
    const sketch = begin(k)
    const { stop, notes, track } = edit.prove(edit.open(sketch))
    assert.equal(stop, null, sketch.name)
    assert.deepEqual(notes, [], sketch.name)
    const { time } = lap(track)
    assert.ok(time > 15 && time < 80, `${sketch.name}: ${time}`)
  }
})

test('every shape makes a road', () => {
  for (const { name, line } of SHAPES) {
    const now = edit.drawNew(bare, line)
    assert.ok(!now.no, name)
    assert.ok(now.line.length > 120 && now.line.length < 320, `${name}: ${now.line.length}`)
    assert.ok(now.sketch.points.length <= 30, `${name}: ${now.sketch.points.length} points`)
  }
})

test('a road crosses itself only on a bridge with room below', () => {
  const now = edit.drawNew(bare, SHAPES.find(s => s.name === 'Eight').line)
  const [bridge] = now.line.bridges
  assert.equal(now.line.bridges.length, 1)
  const over = pose(now.line, bridge.high).y - pose(now.line, bridge.low).y
  assert.ok(over > LIMITS.clear - 0.1, `${over}`)
  const other = edit.swapBridge(now, bridge.k)
  assert.ok(!other.no)
  assert.ok(Math.abs(other.line.bridges[0].high - bridge.low) < 1)
})

test('metres and places in points belong together', () => {
  const { line } = edit.drawNew(bare, SHAPES[3].line)
  for (let s = 0; s < line.length; s += 1.7)
    assert.ok(Math.abs(metresOf(line, placeOf(line, s)) - s) < 0.05, `${s}`)
})

test('an element stays where it is when a bend far away moves', () => {
  let now = edit.drawNew(bare, SHAPES[0].line)
  now = edit.addItem(now, 'kicker', 30, true)
  const { u } = now.sketch.items[0]
  const before = pose(now.line, metresOf(now.line, u))
  const far = Math.floor(placeOf(now.line, metresOf(now.line, u) + now.line.length / 2))
  const p = now.sketch.points[far]
  const next = edit.movePoint(now, far, p.x * 1.15, p.z * 1.15)
  assert.ok(!next.no, next.no)
  const after = pose(next.line, metresOf(next.line, next.sketch.items[0].u))
  assert.ok(Math.hypot(before.x - after.x, before.z - after.z) < 1.5)
})

test('turning the lap round twice gives the same circuit', () => {
  let now = edit.open(begin(0))
  const heights = ({ line }) => line.y.reduce((a, b) => a + b, 0)
  const there = edit.turnRound(now)
  const back = edit.turnRound(there)
  assert.ok(!there.no && !back.no)
  assert.deepEqual(back.sketch.points, now.sketch.points)
  assert.equal(there.sketch.items.length, now.sketch.items.length)
  assert.ok(Math.abs(heights(back) - heights(now)) < 1)
})

test('circuits of the game open as a copy that can be driven', () => {
  let n = 0
  for (let id = 0; id < 50 && n < 12; id++) {
    if (!known(id)) continue
    const track = circuit(id)
    const sketch = copyOf(track)
    const now = edit.open(sketch)
    assert.ok(!now.no, `${track.name}: ${now.no}`)
    assert.ok(Math.abs(now.line.length - track.length) < 6, track.name)
    assert.equal(sketch.items.length, track.items.length, track.name)
    assert.equal(edit.prove(now).stop, null, track.name)
    n++
  }
  assert.ok(n > 0)
})

// ---- links ----
// A link of format 1. It must open for ever: do not change it, add new ones below.
const OLD = {
  link: 'ATIJ5KTHWD8sb_T-iX7C6opZJDXlzpmafCfFtEi5SUC5gcNd6FPV6BY7Y5MVaYXTNDT2a0F8hZnE3t3_9R2Tg9wfogw3QMyjgVYbf5WFuOA6WKrf08NEjO68GHdI',
  circuit: {
    sketch: {
      v: 1,
      name: 'Rain Loop',
      by: 'Ana',
      place: 7,
      time: 3,
      sky: 1,
      laps: 2,
      points: [
        { x: 35.5, z: 0, h: 0 },
        { x: 30, z: 9, h: 0 },
        { x: 16.75, z: 12.75, h: 0 },
        { x: 6.5, z: 15.75, h: 0 },
        { x: -3.5, z: 26.75, h: 0 },
        { x: -15, z: 29, h: 0 },
        { x: -22.5, z: 23, h: 0 },
        { x: -22.5, z: 11.25, h: 0 },
        { x: -17.5, z: -0.5, h: 0 },
        { x: -22.5, z: -11.25, h: 0 },
        { x: -22, z: -24, h: 0 },
        { x: -14, z: -29.25, h: 0 },
        { x: -2.75, z: -26.25, h: 0 },
        { x: 7.25, z: -15, h: 0 },
        { x: 17.75, z: -12.75, h: 0 },
        { x: 30.75, z: -8.5, h: 0 },
      ],
      start: 14.140625,
      over: 0,
      width: [[0, 3]],
      ground: [
        [8.890625, 4],
        [10.546875, 0],
      ],
      items: [
        {
          type: 'gap',
          u: 1.71875,
          length: 11,
          height: 0.8,
          hole: 4.5,
          depth: 1.5,
          lane: 1.7,
          side: 1,
          by: 8,
        },
        { type: 'ford', u: 7.203125, length: 12, depth: 0.35, bridge: 1.4, d: 0, ground: 8 },
        { type: 'slider', u: 11.890625, length: 2, period: 6, phase: 0, width: 2.4 },
      ],
      props: [
        [0, 4.59375, 1],
        [3, 4.765625, -1],
      ],
      boosts: [[0.296875, 0]],
    },
    best: 40.5,
  },
}

test('a circuit fits into a short link', () => {
  const sketch = begin(0)
  const link = encode(sketch, 33.5)
  assert.match(link, /^[\w-]+$/)
  assert.ok(link.length < 260, `${link.length} letters`)
  assert.deepEqual(decode(OLD.link), OLD.circuit)
})

test('the server takes a circuit of the editor and drives its lap to the same time', async () => {
  const { evening, lap } = await import('./rover-online-kit.mjs')
  const { sketch } = decode(OLD.link)
  const { plan, stop } = edit.prove(edit.open(sketch))
  assert.equal(stop, null)
  const e = evening()
  const a = e.person({ name: 'Ana' })
  await e.run(1)
  const run = lap({ track: plan.id, plan })
  const got = await a.wait(a.net.publish({ plan, run }), 60)
  assert.equal(got.ok, true, JSON.stringify(got))
  const there = await a.wait(a.net.circuit(got.id))
  assert.deepEqual(there.plan, plan)
  const { rows } = await a.wait(a.net.board({ track: got.id }))
  assert.equal(rows[0].time, run.time)
  assert.deepEqual(e.failures, [])
})

test('broken and hostile links are refused, whatever is in them', () => {
  const good = encode(begin(0), 33.5)
  for (const text of [
    '',
    'x',
    'A'.repeat(LONGEST + 1),
    '<img src=x>',
    null,
    undefined,
    {},
    good.slice(0, -4),
  ])
    assert.throws(() => decode(text), /link|version/i)
  // A wrong letter anywhere.
  for (let k = 0; k < good.length; k += 3) {
    const other = good[k] === 'A' ? 'B' : 'A'
    const bad = good.slice(0, k) + other + good.slice(k + 1)
    // The last letter has bits that nobody reads.
    if (letters(unpack(bad)) !== good) assert.throws(() => decode(bad), /link|version/i, `${k}`)
  }
  // Noise with a right sum: it ends quickly, and what comes out is a tidy circuit or an error.
  const sum = bytes => {
    let h = 2166136261
    for (const b of bytes) h = Math.imul(h ^ b, 16777619)
    return ((h >>> 16) ^ h) & 0xffff
  }
  const r = dice(5)
  let opened = 0
  for (let k = 0; k < 400; k++) {
    const body = k % 2 ? unpack(good).slice(3) : new Uint8Array(20 + r() * 300).map(() => r() * 256)
    if (k % 2) for (let n = 0; n < 3; n++) body[Math.floor(r() * body.length)] = r() * 256
    const all = new Uint8Array(body.length + 3)
    all.set([1, sum(body) >> 8, sum(body) & 255])
    all.set(body, 3)
    try {
      const { sketch, best } = decode(letters(all))
      assert.deepEqual(clean(sketch), sketch)
      assert.ok(best >= 0 && best <= 3600)
      assert.ok(sketch.points.length <= LIMITS.most)
      const now = edit.open(sketch)
      if (!now.no) edit.prove(now)
      opened++
    } catch (error) {
      assert.match(error.message, /link|version/i)
    }
  }
  assert.ok(opened < 400)
})

test('names are plain text', () => {
  assert.equal(nameOf('<b onclick=x>Hi</b>'), 'b onclickxHib')
  assert.equal(nameOf('  Ночной   круг 2 '), 'Ночной круг 2')
  assert.equal(nameOf('\u202eabc\u0000\n"&<>'), 'abc&')
  assert.equal([...nameOf('x'.repeat(99))].length, 24)
  assert.equal(nameOf({ toString: () => 'ok' }), 'ok')
})

test('road() answers for every set of points', () => {
  const r = dice(9)
  for (let k = 0; k < 200; k++) {
    const points = Array.from({ length: 4 + Math.floor(r() * 44) }, () => ({
      x: r() * 160 - 80,
      z: r() * 160 - 80,
      h: r() * 6,
    }))
    const line = road(points, { start: r() * points.length, over: Math.floor(r() * 16) })
    assert.ok(Array.isArray(line.wrong))
    assert.ok(line.x.every(Number.isFinite) && line.y.every(Number.isFinite))
  }
})

// ---- the shelf ----
const box = () => {
  const all = new Map()
  return { getItem: k => all.get(k) ?? null, setItem: (k, v) => void all.set(k, String(v)), all }
}

test('the shelf keeps circuits, and a time belongs to one road', () => {
  const store = box()
  const first = shelf(store)
  const record = first.make(begin(0))
  assert.equal(first.list.length, 0, 'looking is not keeping')
  first.keep(record)
  const id = first.numberOf(record)
  first.finish(record, id, 33.25, null)
  assert.equal(first.author(record), 33.25)
  const { sketch } = record
  const other = edit.addThing(edit.open(sketch), 0, 40, 0).sketch
  first.keep(record, other)
  assert.equal(first.author(record), 0, 'the road changed')
  first.keep(record, sketch)
  assert.equal(first.author(record), 33.25, 'the old road is back')

  const again = shelf(store)
  assert.equal(again.list.length, 1)
  assert.deepEqual(again.list[0].sketch, sketch)
  assert.equal(again.author(again.list[0]), 33.25)
  assert.equal(decode(again.codeOf(again.list[0], 'Mia')).sketch.by, 'Mia')
})

test('a circuit of the server keeps the number of its own road', () => {
  const store = box()
  const one = shelf(store)
  const own = one.make(begin(0))
  one.published(own, 1000)
  assert.equal(one.online(own), 1000)
  one.keep(own, edit.addThing(edit.open(own.sketch), 0, 40, 0).sketch)
  assert.equal(one.online(own), 0, 'another road than the published one')
  // The sketch of a stranger's circuit is a copy: its plan has another number.
  const theirs = one.make(begin(1), { mine: false, server: 1001, road: 123456789, claimed: 30 })
  one.finish(theirs, 123456789, 31.5, null)
  const kept = shelf(store).list.find(r => r.server === 1001)
  assert.equal(kept.mine, false)
  const two = shelf(store)
  assert.equal(two.numberOf(kept), 123456789)
  assert.equal(two.best(kept), 31.5)
  assert.equal(two.author(kept), 30)
  assert.equal(two.online(kept), 1001)
  two.published(own, 0)
  assert.equal(two.online(own), 0)
})

test('a broken shelf still opens and never drops a circuit by itself', () => {
  const store = box()
  const one = shelf(store)
  one.keep(one.make(begin(0)))
  const raw = JSON.parse(store.all.values().next().value)
  raw.list.unshift({ key: 'x', code: 'broken' }, null, 7)
  store.setItem(store.all.keys().next().value, JSON.stringify(raw))
  const two = shelf(store)
  assert.equal(two.list.length, 1)
  while (two.list.length < MOST_KEPT) assert.ok(two.keep(two.make(begin(0))))
  const last = two.list.at(-1)
  assert.equal(two.keep(two.make(begin(0))), false)
  assert.equal(two.full, true)
  assert.equal(two.list.at(-1), last)
})
