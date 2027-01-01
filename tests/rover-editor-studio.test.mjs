import assert from 'node:assert/strict'
import test from 'node:test'
import { known, plan as stock } from '../web/rover-pack/course/plans.mjs'
import { check } from '../web/rover-pack/course/check.mjs'
import { issue } from '../web/rover-pack/course/limits.mjs'
import { prepare } from '../web/rover-pack/course/pilot.mjs'
import { KINDS, yardOf } from '../web/rover-pack/props.mjs'
import { unpack } from '../web/rover-pack/duel.mjs'
import { PROPS, clean, roadOf, planOf, halfAt } from '../web/rover-pack/editor-sketch.mjs'
import { SHAPES } from '../web/rover-pack/editor-shapes.mjs'
import { begin } from '../web/rover-pack/editor-starts.mjs'
import * as edit from '../web/rover-pack/editor-edits.mjs'
import { metresOf } from '../web/rover-pack/editor-line.mjs'
import { encode, decode } from '../web/rover-pack/editor-link.mjs'
import { readRoutes, MAX_ROUTE_BYTES } from '../web/rover-pack/editor-import.mjs'
import { buildRoute, defaults, csvOf } from '../web/rover-pack/editor-route.mjs'
import { paper, plot } from '../web/rover-pack/editor-ink.mjs'
import { evening, lap } from './rover-online-kit.mjs'

// A width of 4.6m and the first new prop, rotated 95° to the left.
const v2 =
  'ApTs6JDHb51623pQr1ziZJhaJVc9j9dRtja5acq68zMThKF6GjtOuIpgv0z8mptpVu7nPrO8ASlaKZNctYqMdqLRCFMcLfPesuJATxSXFtkTIBsLfgeiWwM'
const outline = () => edit.drawNew(begin(0), SHAPES[0].line)
const native = () => decode(v2)
const nodes = [
  [0, 0, 0, 4],
  [70, 0, 1, 6],
  [70, 40, 2, 8],
  [0, 40, 1, 6],
]
const decal = { name: 'North', class: 'DecalRoad', nodes }

test('the fields that v1 can represent keep their compact links. Transforms and decimal widths require v2', () => {
  const legacy = encode(begin(0))
  assert.equal(unpack(legacy)[0], 1)
  assert.equal(encode(decode(legacy).sketch), legacy)
  const { sketch, best } = native()
  assert.equal(best, 42.543)
  assert.deepEqual(sketch.props, [[12, 9.015625, 1, -95, 1.3]])
  assert.ok(sketch.width.some(k => k[1] === 2.3))
  assert.equal(encode(sketch, best), v2)
  assert.equal(planOf(sketch).id, 630749960)
  const file = readRoutes(JSON.stringify({ type: 'Rover Rally', code: v2 }))[0]
  assert.equal(buildRoute(file).proof.track.id, 630749960)
  assert.equal(file.best, undefined)
  assert.deepEqual(readRoutes('#circuit=' + v2)[0].sketch, sketch)
})

test('the same smooth shoulders drive the map, navigation, signed plan and physics, including at the lap seam', () => {
  let now = outline()
  now = edit.paintRoad(now, 'width', 0, now.line.length, 4.7)
  now = edit.paintRoad(now, 'width', now.line.length - 12, 30, 2.1)
  const { plan, track, stop } = edit.prove(now)
  assert.equal(stop, null)
  const { sketch, line } = now
  assert.ok(track.sample(0).width < 2.11)
  assert.ok(track.sample(track.length - 3).width < 2.11)
  assert.ok(track.nodes.some(p => p.width > 4.6))
  for (const [i, node] of track.nodes.entries()) {
    assert.ok(Math.abs(track.nodes.at(i - 1).width - node.width) <= 0.300001 * track.step)
    assert.ok(Math.abs(halfAt(sketch, line, node.s) - node.width) < 1e-8)
  }
  for (const path of prepare(track)) {
    for (let i = 0; i < path.count; i++)
      assert.ok(Math.abs(path.d[i]) < track.sample(i * path.step).width - 0.15)
  }
  const reopened = decode(encode(now.sketch)).sketch
  assert.deepEqual(planOf(reopened, roadOf(reopened)), plan)
  assert.ok(lap({ track: plan.id, plan }).time > 5)
})

test('every object survives transform, drag, duplication, narrowing, insertion, reversing and the simulation yard', () => {
  assert.deepEqual(new Set(PROPS.map(v => v[0])), new Set(Object.keys(KINDS)))
  const original = outline()
  for (const [type, [name, , radius]] of PROPS.entries()) {
    let now = edit.addThing(original, type, 32, 2.6)
    now = edit.transformThing(now, now.pick, { angle: 65, size: 1.5 })
    now = edit.setThing(now, now.pick, 40, 2.6)
    now = edit.copyThing(now, now.pick)
    assert.equal(now.sketch.props.length, 2)
    now = edit.paintRoad(now, 'width', 0, now.line.length, 2.1)
    now = edit.addPoint(now, 82)
    now = edit.turnRound(now)
    assert.ok(!now.no, name)
    const { sketch } = decode(encode(now.sketch))
    assert.deepEqual(sketch, now.sketch)
    assert.deepEqual(clean(sketch), sketch)
    const { track } = edit.prove(now)
    for (const p of yardOf(track)) {
      assert.equal(p.kind, name)
      assert.ok(Math.abs(p.d) + radius * p.scale <= track.sample(p.s).width)
      assert.equal(p.scale, 1.5)
      assert.ok(Math.abs(p.turn - (65 * Math.PI) / 180) < 1 / 512)
    }
  }
})
test('a good starting line stays clear of objects and elements', () => {
  let now = edit.addThing(outline(), 0, 0, 0)
  const s = metresOf(now.line, now.sketch.props[0][1])
  assert.ok(s > 3.8 && s < 5)
  assert.equal(edit.moveStart(now, s).no, 'start')
  now = edit.addItem(now, 'gate', 70, true)
  assert.equal(edit.moveStart(now, 70).no, 'start')
  const good = edit.bestStart(now)
  assert.ok(!good.no)
  assert.equal(edit.prove(good).stop, null)
  assert.equal(
    edit.draw(
      now,
      [
        { x: 0, z: 0 },
        { x: 3, z: 1 },
        { x: 6, z: 3 },
      ],
      true,
    ).no,
    'section',
  )
})

test('auto-closing and smoothing use a separate drawing until accepted', () => {
  const now = outline()
  const original = encode(now.sketch)
  const draft = paper()
  draft.strokes.push([{ x: 10, z: 10 }])
  assert.match(plot(draft, now), /drawing/i)
  assert.equal(draft.ready, null)
  draft.strokes = [SHAPES[2].line]
  plot(draft, now)
  assert.equal(draft.ready.line.bridges.length, 1)
  draft.smooth = 10
  plot(draft, now)
  assert.equal(edit.prove(draft.ready).stop, null)
  assert.equal(encode(now.sketch), original)
})

test('Tiled paths and independent DecalRoad or MeshRoad entries have selectable, valid plans', () => {
  const file = [
    decal,
    { class: 'TSStatic', filename: 'ignore' },
    { ...decal, name: 'Hill', class: 'MeshRoad', nodes: nodes.map(p => [...p, 0.25, 0, 0, 1]) },
  ]
    .map(x => JSON.stringify(x))
    .join('\n')
  const roads = readRoutes(file)
  assert.equal(roads.length, 2)
  assert.equal(roads[1].name, 'Hill')
  for (const choice of roads) {
    const { sketch, proof } = buildRoute(choice)
    assert.ok(sketch.width.length > 2)
    assert.ok(Math.max(...sketch.points.map(p => p.h)) > 1)
    assert.equal(proof.stop, null)
    const opts = {
      ...defaults(choice),
      metres: 260,
      angle: 90,
      reverse: true,
      widths: false,
      terrain: false,
    }
    const rotated = buildRoute(choice, opts)
    assert.ok(rotated.line.length > 250)
    assert.deepEqual(rotated.sketch.width, [[0, 3]])
    assert.ok(rotated.sketch.points.every(p => p.h === 0))
  }
  const polyline = nodes.map(([x, y]) => ({ x, y }))
  const tiled = readRoutes(
    JSON.stringify({
      type: 'map',
      layers: [
        {
          layers: [
            {
              type: 'objectgroup',
              objects: [
                { name: 'First', polyline },
                { name: 'Second', polygon: polyline, rotation: 90 },
              ],
            },
          ],
        },
      ],
    }),
  )
  assert.equal(tiled.length, 2)
  assert.ok(Math.abs(tiled[1].points[1].z - 70) < 1e-8)
  assert.ok(buildRoute(tiled[1]).metres > 200)
})

test('GPS routes drop names and location. CSV round trips the geometry of all six templates', () => {
  const geo = readRoutes(
    JSON.stringify({
      type: 'Feature',
      properties: { name: 'Do not keep' },
      geometry: {
        type: 'LineString',
        coordinates: [
          [179.9998, 32],
          [-179.9997, 32],
          [-179.9997, 32.0004],
          [179.9998, 32.0004],
        ],
      },
    }),
  )[0]
  assert.equal(geo.name, 'Imported lap')
  assert.deepEqual(geo.points[0], { x: 0, z: 0 })
  assert.ok(geo.points[1].x > 40 && geo.points[1].x < 60)
  assert.ok(buildRoute(geo).metres > 150)
  for (const shape of SHAPES) {
    const now = buildRoute({ name: shape.name, points: shape.line })
    const csv = csvOf(now.proof.track)
    const next = buildRoute(readRoutes(csv)[0])
    assert.ok(Math.abs(next.metres - now.metres) < 3, shape.name)
  }
  assert.equal(readRoutes('x;z;height;width\n0;0;1;6\n55;0;0;4\n0;50;0;4')[0].points[1].width, 4)
})

test('oversized, non-finite or malformed imports never become circuits', () => {
  for (const data of [
    '',
    'x'.repeat(MAX_ROUTE_BYTES + 1),
    'https://invalid.example/map.json',
    '<!DOCTYPE xml [<!ENTITY t "x">]><gpx/>',
    '1,2\nInfinity,3\n5,6',
    'x,z\n0,0\n1e9999,2\n1,0',
    'x,z\n0,0\n0,0\n0,0',
    '{}',
    '{"type":"LineString","coordinates":[[1,1000],[5,1],[60,5]]}',
    JSON.stringify({ type: 'Rover Rally', code: 'aa' }),
  ]) {
    assert.throws(() => readRoutes(data))
  }
})

test('public plans are bounded before building while the old samples and stock paths remain valid', () => {
  for (let i = 0; i < 71; i++) if (known(i)) assert.equal(issue(structuredClone(stock(i))), null)
  const plan = planOf(native().sketch)
  assert.equal(issue(plan), null)
  assert.equal(issue({ ...plan, line: plan.line.map(([x, z]) => ({ x, z })) }), null)
  for (const changed of [
    { width: [[1, 0]] },
    { width: [] },
    { props: [['unknown', 0, 0]] },
    { props: [['tree', 3, 0, 99, 1]] },
    { props: [['bin', 4, 0, 0, 7]] },
    { line: [...plan.line, [Number.NaN, 0]] },
    { line: Array(1800).fill([0, 0]) },
    { items: [{ type: 'kicker', s: 1e12 }] },
    { items: 42 },
    { height: [[0, Infinity]] },
    { ground: [[0, 999]] },
    { boosts: [[0, 999]] },
  ]) {
    assert.ok(check({ ...plan, ...changed }).some(p => p.stop))
  }
})

test('the production server verifies an author lap on a v2 circuit and returns the same plan to the other player', async () => {
  const e = evening()
  const a = e.person({ name: 'Edit' }),
    b = e.person({ name: 'Drive' })
  await e.run(1)
  const plan = { ...planOf(native().sketch), code: v2 }
  const run = lap({ track: plan.id, plan })
  const published = await a.wait(a.net.publish({ plan, run }), 60)
  assert.equal(published.ok, true, JSON.stringify(published))
  const fetched = await b.wait(b.net.circuit(published.id))
  assert.deepEqual(fetched.plan, plan)
  assert.equal(lap({ track: published.id, plan: fetched.plan }).time, run.time)
  const bad = await a.wait(a.net.publish({ plan: { ...plan, width: [[0, 0]] }, run }))
  assert.equal(bad.why, 'plan')
  assert.deepEqual(e.failures, [])
})
