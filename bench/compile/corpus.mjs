// Untimed compatibility work. Fail on missing workloads, refused sources,
// changed results, reordered arguments, memory drift or unverified modules.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, join } from 'node:path'
import { compile, instantiate, saveWeights } from '../../src/index.mjs'
import { buildCompilerWasm } from '../../compiler/build.mjs'
import { createCompiler } from '../../compiler/browser.mjs'
import { expandInputs, sceneSources } from '../../packages/engine/scene.mjs'
import { expandCommands, gameSources } from '../../packages/engine/play/source.mjs'
import { readers } from '../../packages/engine/play/frame.mjs'
import { sampleScene } from '../../packages/engine/templates.mjs'
import { workload } from '../../tools/lib/demo-work.mjs'
import { code as arcadeCode, sources as arcadeSources } from '../../web/arcade/compile.mjs'
import { atlas } from './cases.mjs'
import { recordHost } from './host.mjs'
import { recordedGames } from './recorded-games.mjs'
import { corpusInputs, playtests } from './corpus-inputs.mjs'
import { projects, fragments as shared, additional } from './scenarios.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const read = path => readFileSync(resolve(root, path), 'utf8')
const sha = value => createHash('sha256').update(value).digest('hex')
const paths = ['examples', 'gallery', 'packages', 'web', 'bench']
// Authored pieces use one namespace in their shipping modules. Exercise each
// complete program, including both generations of the local model adapter.
const assemblies = [
  ...Array.from(playtests, ([path, { unitNames }]) => [
    path,
    unitNames.map(name => path + '/' + name),
  ]),
  [
    'engine/character',
    ['world', 'body', 'lens', 'guide', 'pose', 'step', 'rules'].map(
      key => 'packages/engine/character/' + key + '.vey',
    ),
  ],
  [
    'engine/island',
    ['island', 'history', 'walk', 'forms', 'houses', 'flora', 'village', 'life', 'tests'].map(
      key => 'packages/engine/island/' + key + '.vey',
    ),
  ],
  ...['adapter', 'edition-2/adapter', 'edition-2/small'].map(which => [
    'bench/ledger/' + which,
    ['bench/ledger/' + which + '/shape.vey', 'examples/ledger/transformer.vey'],
  ]),
]
const fragments = [
  'gallery/bridge/puzzle.vey',
  'packages/engine/kernels/stage.vey',
  'packages/engine/kernels/rules.vey',
  'examples/ledger/shape.vey',
  'examples/ledger/transformer.vey',
  ...arcadeSources.map(n => 'web/arcade/' + n + '.vey'),
  ...assemblies.flatMap(([, parts]) => parts),
  ...shared,
]
const game = (...names) => names.map(name => read('game/' + name + '.vey')).join('\n;\n')
export function inventory() {
  const entries = []
  const games = recordedGames()
  const joined = new Map([
    ['web/studio/rollback/lantern.vey', 'engine/lantern'],
    ['packages/engine/play/arena.vey', 'engine/arena'],
    ['packages/engine/paint/optics.vey', 'engine/glass'],
    ['packages/engine/paint/rules.vey', 'engine/glass'],
  ])
  for (const directory of paths) {
    const files = readdirSync(resolve(root, directory), { recursive: true }).sort()
    for (const relative of files) {
      if (!relative.endsWith('.vey') || /(?:^|\/)(?:node_modules|dist|gen)\//.test(relative))
        continue
      const path = directory + '/' + relative
      if (fragments.includes(path)) continue
      if (joined.has(path)) {
        const entry = games.find(g => g.path === joined.get(path))
        assert.ok(entry, 'Finish the recorded project for ' + path + ' before collecting a report.')
        assert.ok(entry.source.includes(read(path).trim()), 'Rebuild the game source for ' + path)
        continue
      }
      entries.push({ path, group: directory, source: read(path) })
    }
  }
  // The bridge puzzle ships combined with its physics runtime in sim.vey.
  assert.ok(
    read('gallery/bridge/sim.vey').includes(read(fragments[0]).trim()),
    'Rebuild the combined bridge puzzle',
  )
  const level = sceneSources(sampleScene('orchard')).find(unit => unit.name === 'level.vey').source
  entries.push(
    { path: 'game/flight', group: 'joined', source: game('profile', 'flight', 'bridge', 'bot') },
    {
      path: 'game/training',
      group: 'joined',
      source: game('flight', 'bot', 'demonstrations', 'policy'),
    },
    { path: 'game/swarm', group: 'joined', source: 'const MOTES=65_536\n' + game('swarm') },
    {
      path: 'examples/ledger',
      group: 'joined',
      source: [read('examples/ledger/shape.vey'), read('examples/ledger/transformer.vey')].join(
        '\n;\n',
      ),
    },
    {
      path: 'engine/stage',
      group: 'joined',
      source: [read(fragments[1]), level, read(fragments[2])].join('\n'),
    },
    { path: 'web/arcade', group: 'joined', source: arcadeCode() },
    ...assemblies.map(([path, parts]) => ({
      path,
      group: 'joined',
      source: parts.map(name => read(name).trimEnd()).join('\n\n') + '\n',
    })),
    ...games,
    ...projects(read),
  )
  return entries
}

// The published trace hashes include the initial frame and every tick. Read
// the same exposed fields through the recorded host so native checks each one.
function playtest(path, vm, route) {
  const spec = playtests.get(path)[route]
  const project = JSON.parse(read(path + '/project.json'))
  const tape = JSON.parse(read(path + '/' + route + '.json'))
  const stage = project.format === 'veyra.scene.1'
  assert.equal(tape.format, stage ? 'veyra.replay.1' : 'veyra.game-replay.1')
  assert.deepEqual(stage ? tape.scene : tape.project, project)
  const units = stage ? sceneSources(project) : gameSources(project)
  assert.deepEqual(
    units.map(unit => unit.name),
    playtests.get(path).unitNames,
  )
  for (const { name, source } of units) assert.equal(read(path + '/' + name), source, name)
  const commands = stage ? expandInputs(tape.commands) : expandCommands(tape.commands)
  assert.equal(commands.length, spec.ticks)
  const e = vm.exports
  const booleans = new Set(vm.manifest.globals.filter(g => g.ty === 'bool').map(g => g.name))
  const state = stage
    ? () =>
        Object.fromEntries(
          Object.keys(spec.state).map(k => [k, booleans.has(k) ? !!e[k].value : e[k].value]),
        )
    : readers(project, vm).state
  const step = stage ? e.advance : e.playStep
  if (stage) e.start()
  else e.playReset()
  const frames = [state()]
  for (const command of commands) {
    const last = frames.at(-1)
    assert.ok(!last.won && !last.lost, 'Recording continues after the game ended.')
    step(command)
    frames.push(state())
  }
  assert.deepEqual(frames.at(-1), tape.state)
  assert.deepEqual(tape.state, spec.state)
  assert.equal(tape.state.won, route === 'win')
  // Board events expire. The fixture records the events still visible at the end.
  assert.equal(
    stage ? Math.min(e.messageCount.value, 32) : readers(project, vm).events().length,
    spec.events,
  )
  assert.equal(sha(JSON.stringify(frames)), spec.hash, path + ' · ' + route)
  return frames.at(-1).tick
}

// Each package kernel receives actual data and an observable operation.
// The callback's scalar, all user globals and the complete linear memory
// are compared after identical calls in two independent instances.
export function exercise(path, vm, bytes, route) {
  const { arrays: a, exports: e, manifest: m } = vm
  if (playtests.has(path)) {
    if (route) return playtest(path, vm, route)
    return playtest(path, vm, 'win') + playtest(path, instantiate(bytes), 'miss')
  }
  if (path === 'gallery/islands/raster.vey') {
    a.matrix[0] = a.matrix[5] = a.matrix[10] = 1
    assert.ok(e.camera(41, 41, 48, 12.5, 12.5, 14.5))
    a.paint[1] = 0xff60a370 | 0
    a.stream[0] = 12 | (12 << 8) | (10 << 16) | (1 << 24)
    a.stream[1] = 0x808080
    e.begin()
    e.age(0.08)
    assert.ok(e.flying(1))
    assert.ok(a.depth[840] > 0.24)
    return a.picture[840]
  }
  if (path.endsWith('/extended') || path === 'web/powder/night-mail') return additional(path, vm)
  if (path === 'bench/exam/fixtures/echo/sim.vey') return workload('echo', vm)()
  if (path.startsWith('gallery/')) return workload(path.split('/')[1], vm)()
  if (path === 'examples/dispatch') {
    const distance = vm.call('main')
    assert.equal(distance, 10)
    assert.equal(e['Depot.serial'].value, 1)
    return distance
  }
  if (e.main) {
    const params = m.functions.find(f => f.name === 'main').params
    return vm.call('main', ...params.map(p => p.default ?? 0))
  }
  switch (path) {
    case 'examples/positions/snapshot.vey':
      a.x.set([-20, 32767])
      a.z.set([513, -32768])
      a.flags.set([165, 7])
      assert.equal(e.encode(4097), -1)
      assert.equal(e.encode(2), 10)
      assert.deepEqual(
        Array.from({ length: 10 }, (_, i) => a.payload[i]),
        [236, 255, 1, 2, 165, 255, 127, 0, 128, 7],
      )
      return a.payload[4]
    case 'web/arcade':
      assert.ok(e.begin(0, 6, 1, 8, 90, 42))
      assert.ok(e.seat(0, 1, 0, 0))
      for (let n = 0; n < 42; ++n) {
        assert.ok(e.command(0, n + 1, 1, 0, 1.31, -0.02, n % 6 === 0 ? 1 : 0, 0))
        e.tick()
      }
      assert.equal(e.clock.value, 42)
      assert.ok(e.sequence.value > 0)
      return e.sequence.value
    case 'web/goldsrc/hull.vey':
      a['split.positive'][0] = -1
      a['split.negative'][0] = -2
      a['plane.z'][0] = 1
      a['plane.distance'][0] = 9
      a['solid.x1'][0] = 10
      a['solid.y0'][0] = -10
      assert.equal(e.bake(4, 3, 0, 0, 2, 0, 32, 1), 12)
      return a.spans[0]
    case 'web/goldsrc/tiles.vey':
      e.atlas()
      assert.equal(a.pixels[135], 0)
      return a.pixels[0]
    case 'packages/engine/gamepad/gamepad.vey': {
      e.reset(false)
      assert.ok(e.sample(1, 0.5, 0, 0, 0, 0, 0, 0.18, 0.04))
      assert.equal(e.pressed.value, 1)
      const steer = e.leftX.value
      assert.ok(Math.abs(steer - 0.32 / 0.82) < 1e-6)
      e.sample(0, 0, 0, 0, 0, 0, 0, 0.18, 0.04)
      assert.equal(e.pendingPress.value, 1)
      assert.equal(e.pendingRelease.value, 1)
      e.consume()
      assert.equal(e.pendingPress.value | e.pendingRelease.value, 0)
      return steer
    }
    case 'engine/character': {
      e.clearCourse()
      assert.equal(e.place(2, -1, 0, 0, 0, 18, 1, 18), 0)
      assert.equal(e.place(1, -1, 0, 0, 0, 0.6, 1.38, 0.6), 1)
      assert.ok(e.resetPilot())
      assert.equal(e.floorAt(0, 0, 5), 0)
      for (let tick = 0; tick < 36; tick++) e.advance(0, 1, 0, 0, tick === 2 ? 1 : 0)
      assert.equal(e.tick.value, 36)
      assert.ok(e.py.value > 0)
      return e.py.value
    }
    case 'engine/island': {
      e.emptyIsland(2)
      const route = () => e.planRoute(-5, 0, 5, 0)
      assert.ok(route() > 0)
      e.beginEdit()
      e.paintLine(24, 0, 24, 39, 2, 1)
      assert.ok(e.commit())
      assert.equal(route(), -1)
      e.beginEdit()
      assert.ok(e.addBridge(20, 20, 28, 20) >= 0)
      assert.ok(e.commit() && route() > 0)
      assert.ok(e.undo())
      assert.equal(route(), -1)
      assert.ok(e.redo())
      return route()
    }
    case 'packages/engine/render/space.vey': {
      a.ancestors.set([-1, 0])
      a.pose.set([5, 0, 0, 0, 0, 0, 1, 3, 1, 1])
      a.pose.set([2, 0, 0, 0, 0, 0, 1, 1, 1, 1], 16)
      e.place(2)
      assert.equal(a.models[28], 11)
      return a.models[31]
    }
    case 'packages/engine/render/quality.vey': {
      e.resetQuality()
      for (let i = 0; i < 60; i++) e.observeFrame(33.3, 5, 29, 16.67)
      assert.equal(e.pressure.value, 1)
      assert.equal(e.factor(), 1)
      for (let i = 0; i < 60; i++) e.observeFrame(33.3, 5, 23, 16.67)
      assert.equal(e.pressure.value, 2)
      return e.factor()
    }
    case 'packages/engine/render/shapes.vey': {
      const first = e.regular(8)
      assert.ok(first > 0)
      assert.equal(e.regular(8), first)
      const second = e.regular(4)
      assert.ok(second > 0 && second !== first)
      return second
    }
    case 'packages/engine/lighting/fields.vey': {
      assert.equal(e.half(1), 15360)
      assert.equal(e.half(65504), 31743)
      const value = e.tile(0.25, 0.5, 4, 5)
      assert.ok(Math.abs(value - e.tile(1.25, -0.5, 4, 5)) < 1e-5)
      return value
    }
    case 'bench/memory-lab/particles.vey': {
      assert.ok(e.emit(17, 91, 6))
      const first = e.fingerprint()
      assert.equal(e.emit(131059, 108, 6), 0)
      assert.equal(e.fingerprint(), first)
      e.advance(2, 9, 1)
      const next = e.fingerprint()
      assert.notEqual(next, first)
      e.clearPool()
      assert.equal(e.countLive(), 0)
      return next
    }
    case 'examples/ledger/query.vey': {
      a.city.set([1, 1, 1])
      a.status.set([1, 1, 1])
      a.channel.set([1, 2, 3])
      a.amount.set([10, 10, 10])
      assert.equal(e.query(3, 2, 2, 0, 0, 0, 4), 2)
      assert.equal(a.ranked[0], 2)
      assert.equal(a.ranked[1], 3)
      return a.totals[3]
    }
    case 'bench/ledger/adapter':
    case 'bench/ledger/edition-2/adapter':
    case 'bench/ledger/edition-2/small':
    case 'examples/ledger': {
      // Exercise the real scoring boundary with synthetic logits. Model
      // quality and training are checked separately with the trained weights.
      e.reset()
      const start = a.starts[1]
      assert.equal(a.widths[1], 4)
      a.logits[start + 1] = 3
      a.logits[start + 3] = 2
      const token = e.decide(1)
      assert.equal(token, a.choices[start + 1])
      assert.equal(a.plan[1], 1)
      assert.equal(a.runnerUp[1], 3)
      assert.ok(a.likelihood[1] > 0.5 && a.likelihood[1] < 1)
      e.rewind(0)
      assert.equal(e.position.value, 0)
      return token
    }
    case 'examples/debug.vey':
      return vm.call('walk')
    case 'game/flight':
      return workload('play', vm)()
    case 'game/training':
      e.Pilot_seed(812)
      e.steer(0.5, -0.4, 0.3, -0.6, 100, 180, false)
      return e.commandX.value
    case 'game/swarm':
      e.create()
      e.drift(0.016, 1, 1, 2, 20, 0.75)
      return a['spark.x'][701]
    case 'engine/stage':
      e.start()
      e.hold(2, 89)
      e.hold(18, 100)
      e.hold(2, 177)
      assert.equal(e.won.value, 1)
      return e.score.value
    case 'bench/atlas/generated/suite.vey': {
      let tested = 0
      for (const fixture of atlas.fixtures) {
        a.a.set(fixture.a)
        a.b.set(fixture.b)
        a.x.set(fixture.a.map(x => x / 256))
        a.y.set(fixture.b.map(y => y / 256))
        for (const [i, target] of fixture.results.entries()) {
          const actual = e['task' + i]()
          const tolerance = atlas.kinds[i] === 'double' ? 1e-8 * Math.max(1, Math.abs(target)) : 0
          assert.ok(Math.abs(actual - target) <= tolerance)
          tested++
        }
      }
      return tested
    }
    case 'bench/idioms/ones.vey':
      a.input.fill(-1)
      return e.scan()
    case 'bench/kernels.vey':
      a.alive.fill(0x24)
      a.near.fill(0x32)
      a.cost.fill(5)
      e.scan()
      e.move(50, 60, 0.01, 0.3)
      return e.route()
    case 'packages/build/markup.vey': {
      const page =
        '<!doctype html><html><head><title>Results</title></head><body><main id="result"></main><script type="module" src="./main.js"></script></body></html>'
      const scan = text => {
        a.source.set(new TextEncoder().encode(text))
        return e.scan(text.length)
      }
      assert.equal(scan(page), 30)
      assert.equal(e.headEnd.value, page.indexOf('</head>'))
      assert.equal(page.slice(a.marks[26], a.marks[27]), 'src')
      assert.equal(page.slice(a.marks[28], a.marks[29]), './main.js')
      assert.equal(scan(page.replace('src=', 'src="a" src=')), -1)
      assert.equal(scan(page.replace('type="module"', 'type=module')), -1)
      assert.equal(e.scan(65537), -1)
      return scan(page)
    }
    case 'packages/build/graph.vey':
      e.replace(1, true, 1)
      e.replace(2, false, 0)
      e.connect(1, 2)
      e.accept(1, 2)
      e.begin()
      e.mark(2)
      return e.plan(true)
    case 'packages/engine/physics/physics.vey':
      e.p2Reset()
      vm.call('p2Particle', 0, 1, 0)
      vm.call('p2Particle', 1, 1, 1)
      vm.call('p2Joint', 0, 1)
      e.p2Impulse(1, 0.4, 0.7)
      for (let i = 0; i < 60; i++) e.p2Step()
      return a['p2Point.y'][1]
    case 'packages/engine/tiles/tiles.vey': {
      // Collect the light, then jump one water cell to the sand gate.
      e.resetChart()
      assert.equal(e.paint(0, 8, 1, 1), 1)
      assert.equal(e.paint(1, 8, 1, 1), 1)
      assert.equal(e.paint(3, 8, 1, 2), 1)
      assert.equal(e.place(0, 8, 1), 1)
      assert.equal(e.place(1, 8, 3), 1)
      assert.equal(e.place(3, 8, 2), 1)
      assert.equal(e.rebuild(), 2)
      assert.equal(a['terrace.wide'][0], 2)
      assert.equal(a['terrace.code'][1], 17)
      assert.equal(e.plan(), 1)
      assert.equal(e.length.value, 3)
      assert.deepEqual([a.trail[0], a.trail[1], a.trail[2]], [192, 193, 195])
      assert.equal(e.steer(-18.4, 0.8, 0, 0, true), 2)
      assert.equal(e.steer(-16.8, 0.8, 0, 0, true), 0)
      assert.equal(e.steer(-16.8, 0.8, 0, 0, true), 18)
      // A two-block cliff rejects the last jump. Replan from scratch
      // after lowering the gate, including the pilot's held jump state.
      assert.equal(e.paint(3, 8, 3, 2), 1)
      assert.equal(e.rebuild(), 2)
      assert.equal(e.plan(), 0)
      assert.equal(e.reached.value, 1)
      assert.equal(e.paint(3, 8, 2, 2), 1)
      assert.equal(e.rebuild(), 2)
      assert.equal(e.plan(), 1)
      assert.equal(e.heldFrom.value, -1)
      assert.equal(e.nextPoint.value, 1)
      return e.length.value
    }
    case 'packages/typescript/compiler.vey': {
      const data = new TextEncoder().encode('export const total: number = 7 + 4')
      a.source.set(data)
      return e.check(data.length)
    }
    case 'packages/react/kernels/height.vey':
      e.init(25, 20)
      e.measure(3, 43)
      return e.offset(9)
    case 'packages/react/kernels/keys.vey':
      a.old.set([0, 5, 4, 3, -1, 8, 7])
      e.reconcile(7)
      return e.stable.value
    case 'packages/react/kernels/scene.vey':
      a['dotData.x'].set([0, 0.5, 1.5])
      a['dotData.y'].set([1, 0.3, 2])
      e.layout(3, 0, 1, 0, 1, 500, 200)
      e.pick(250, 140, 10)
      return e.visible.value
    case 'packages/relay/kernels/relay.vey':
      e.Frame_pack(1, 2, 1, 200, 3, 10)
      return e.decode(30)
    case 'packages/relay/kernels/signals.vey':
      a.trace.set([42, 123, 73, 217])
      e.process(1, 1, 4)
      return a.answers[0]
    case 'packages/relay/kernels/room.vey':
      e.start(100)
      return e.knock(102)
    case 'packages/tools/kernels/atlas.vey':
      a['sprite.w'].set([18, 30, 39, 12])
      a['sprite.h'].set([25, 20, 50, 12])
      e.pack(4, 64, 1)
      return e.height.value
    case 'packages/tools/kernels/diff.vey':
      a.left.set([1, 2, 4, 5])
      a.right.set([1, 3, 4, 5])
      e.compare(4, 4)
      return e.matches.value
    case 'packages/tools/kernels/graph.vey':
      e.link(0, 1)
      e.link(1, 2)
      e.link(2, 1)
      e.layout(3)
      return e.components.value
    case 'packages/tools/kernels/join.vey':
      a.left.set([0, 1, 0, 3])
      a.right.set([1, 0, 0, 2])
      e.join(4, 4, 4, 8)
      return e.rows.value
    case 'packages/tools/kernels/profile.vey':
      a['node.parent'].set([-1, 0, 1])
      a['sample.frame'].set([0, 1, 2, 2])
      a['sample.micros'].set([2, 4, 8, 16])
      e.ingest(4)
      e.rollup(3)
      return a['node.total'][0]
    case 'packages/tools/kernels/rig.vey':
      a.parent.set([-1, 0])
      a.a.set([1, 1, 0.2, 2, 0, 0.4])
      a.b.set([1, -3, 0.5, 5, 2, 0.8])
      e.blend(2, 0.25)
      return a.matrix[9]
    case 'packages/tools/kernels/series.vey':
      a.value.set([3, 5, 11, 7, -6, 9, 1, 4])
      e.build(8)
      e.range(3, 8)
      e.window(0, 8, 3)
      return e.low.value
    case 'packages/tools/kernels/sheet.vey':
      a['cell.value'].set([12, 5, 0])
      a['cell.op'][2] = 3
      a['cell.a'][2] = 0
      a['cell.b'][2] = 1
      e.build(3)
      a['cell.value'][0] = 7
      a.changed[0] = 0
      e.update(1)
      return a['cell.value'][2]
    case 'packages/tools/kernels/text.vey':
      a['document.size'].set([3, 8, 10])
      a['posting.doc'].set([1, 2])
      a['posting.freq'].set([2, 1])
      e.build(3, 7)
      e.begin()
      e.term(0, 2)
      e.rank(2)
      return e.found.value
    case 'packages/tools/kernels/vectors.vey':
      a.data.set([3, 4, 4, 3, 0, -1])
      a.query.set([0.75, 1])
      e.index(3, 2)
      e.search(2)
      return a['top.score'][0]
    default:
      return additional(path, vm)
  }
}

function curves(engine) {
  const sources = [
    read('examples/lift.vey'),
    'curve Gap {0s:1, 2s:3 easeIn, 4s:5 easeOut, 6s:7 hold, 8s:9, 10s:11 smoother} pub fn main()->bool=Gap.duration==10s && Gap.period==10s && Gap.keys==6',
    ...['once', 'pingpong', 'loop'].map(
      mode =>
        'curve Measure ' +
        mode +
        ' {0s:1,.123456s:2.4 smooth,.483s:-3 smoother,.567s:2 easeIn,.999s:4 easeOut,1s:3 hold,3.456s:7 linear}',
    ),
    'curve Many loop {' + Array.from({ length: 256 }, (_, i) => i + 's:' + i).join(',') + '}',
  ]
  let comparisons = 0
  for (const source of sources) {
    const a = instantiate(engine.compile(source, { metadata: true })),
      b = instantiate(compile(source))
    assert.deepEqual(a.manifest.curves, b.manifest.curves)
    for (const fn of a.manifest.functions) {
      if (!fn.params.length) continue
      for (let j = -1500; j < 1500; j++) {
        const t = Math.fround(j * 0.0141)
        assert.equal(a.call(fn.name, t), b.call(fn.name, t), fn.name + ' at ' + t)
        comparisons++
      }
    }
  }
  return comparisons
}

function compareABI(a, b) {
  for (const key of [
    'version',
    'memory',
    'arrays',
    'footprint',
    'globals',
    'functions',
    'packets',
    'streams',
    'networks',
    'collections',
    'worlds',
    'volumes',
    'curves',
    'views',
    'big',
    'growth',
  ])
    assert.deepEqual(a[key], b[key], key + ' differs')
  assert.deepEqual(a.kernels.toSorted(), b.kernels.toSorted(), 'Kernel names differ')
  // Veyrac uses a single double signature per math name. The package
  // may import that name once per precision, so compare host requirements.
  assert.deepEqual(new Set(a.imports), new Set(b.imports), 'Math import names differ')
}
function checkProgram(entry, engine, dir) {
  const { path, source } = entry
  const options = path.startsWith('bench/ledger/') ? { maxBytes: 1100000000 } : {}
  const emitted = engine.compile(source, { ...options, metadata: true, file: path })
  // Both modules expose the same trap controls. Stripping metadata also
  // removes those private globals, so exercise that ABI separately in tests.
  const normal = compile(source, {
    ...options,
    metadata: true,
    simd: false,
    optimize: false,
    file: path,
  })
  // Replay gallery and recorded workloads, including their host arguments
  // and edits. A gallery may export main and call it with a non-default
  // input, so using the signature defaults for native would test a
  // different program state.
  const replayHost =
    entry.record ||
    path.startsWith('gallery/') ||
    playtests.has(path) ||
    path === 'web/powder/night-mail'
  const main = replayHost ? undefined : normal.manifest.functions.find(f => f.name === 'main')
  const c = engine.emitC(source, { ...options, module: !main, file: path })
  const run = route => checkInstance(entry, emitted, normal, main, c, dir, route)
  if (!playtests.has(path)) return run()

  // A replay starts in a fresh instance, including globals that the game's
  // reset function does not overwrite. Each route also gets a fresh C process.
  const win = run('win'),
    miss = run('miss')
  const pair = key => sha(JSON.stringify([win[key], miss[key]]))
  return {
    ...win,
    result: win.result + miss.result,
    observations: win.observations + miss.observations,
    memoryHash: pair('memoryHash'),
    globals: pair('globals'),
    transcript: dir ? pair('transcript') : undefined,
    routes: { win: win.result, miss: miss.result },
  }
}

function checkInstance(entry, emitted, normal, main, c, dir, route) {
  const { path, source, group } = entry
  const a = instantiate(emitted),
    b = instantiate(normal)
  compareABI(a.manifest, b.manifest)
  const host = dir && !main ? recordHost(a) : null
  const replay = entry.record?.(host?.api ?? a)
  const reference = entry.record?.(b)
  assert.deepEqual(replay, reference, 'Recorded game state differs')
  const result = replay?.tick ?? exercise(path, host?.api ?? a, emitted.bytes, route)
  const expected = reference?.tick ?? exercise(path, b, normal.bytes, route)
  assert.ok(typeof result === 'boolean' || Number.isFinite(result), 'Missing or non-finite result')
  assert.equal(result, expected)
  const left = Buffer.from(a.exports.memory?.buffer ?? []),
    right = Buffer.from(b.exports.memory?.buffer ?? [])
  assert.ok(left.equals(right), 'Linear memory differs')
  const globals = a.manifest.globals.map(({ name }) => {
    const v = a.exports[name].value
    assert.equal(v, b.exports[name].value, 'Global differs: ' + name)
    return v
  })
  for (const network of a.manifest.networks)
    for (const mode of ['f32', 'int8'])
      assert.deepEqual(saveWeights(a, network.name, mode), saveWeights(b, network.name, mode))
  let native,
    observations = 0,
    transcript
  if (dir) {
    const binary = join(dir, 'program')
    const probe = host?.finish()
    // Keep source transport outside the command pipe. Some toolchain
    // launchers can stall on a large synchronous stdin while delegating.
    const translationUnit = join(dir, 'program.c')
    writeFileSync(translationUnit, c + (probe?.code ?? ''))
    execFileSync(
      'cc',
      ['-std=c11', '-ffp-contract=off', '-fno-math-errno', translationUnit, '-lm', '-o', binary],
      { encoding: 'utf8', timeout: 45000 },
    )
    if (probe) {
      assert.equal(
        execFileSync(binary, [], { input: probe.input, encoding: 'utf8', timeout: 30000 }).trim(),
        'ok',
      )
      observations = probe.checks
      transcript = sha(Buffer.concat([Buffer.from(probe.code), probe.input]))
      native = 'library'
    }
    if (main) {
      const params = main.params.map(p => String(p.default ?? 0))
      const stdout = execFileSync(binary, params, { encoding: 'utf8', timeout: 30000 }).trim()
      const v =
        main.result === 'real'
          ? Math.fround(Number(stdout))
          : main.result === 'bool'
            ? stdout === 'true'
            : Number(stdout)
      assert.equal(v, result, 'Native entry differs')
      native = 'executed'
      observations = 1
    }
  }
  return {
    path,
    group,
    kind:
      group === 'joined'
        ? 'joined'
        : path.startsWith('gallery/')
          ? 'gallery'
          : main
            ? 'main'
            : 'interface',
    source: sha(source),
    wasm: sha(emitted.bytes),
    c: sha(c),
    bytes: emitted.bytes.length,
    memory: left.length,
    memoryHash: sha(left),
    globals: sha(JSON.stringify(globals)),
    ...(replay ? { tape: entry.tape, replay } : {}),
    result,
    native,
    observations,
    transcript,
  }
}

export function corpus(bytes = buildCompilerWasm(), { native = false } = {}) {
  const engine = createCompiler(bytes)
  let dir
  if (native) {
    mkdirSync(join(root, '.tmp'), { recursive: true })
    dir = mkdtempSync(join(root, '.tmp/compile-corpus-'))
  }
  try {
    const rows = inventory().map(entry => {
      try {
        return checkProgram(entry, engine, dir)
      } catch (err) {
        throw Error(entry.path + ' · ' + err.message, { cause: err })
      }
    })
    const summary = {
      standalone: rows.filter(r => r.group !== 'joined').length,
      entries: rows.filter(r => r.kind === 'gallery' || r.kind === 'main').length,
      interfaces: rows.filter(r => r.kind === 'interface').length,
      joined: rows.filter(r => r.kind === 'joined').length,
      curves: curves(engine),
      nativeExecutables: rows.filter(r => r.native === 'executed').length,
      nativeLibraries: rows.filter(r => r.native === 'library').length,
      observations: rows.reduce((n, r) => n + r.observations, 0),
    }
    assert.equal(summary.entries + summary.interfaces, summary.standalone)
    const inputs = corpusInputs()
    return { schema: 'veyra-corpus/1', compiler: sha(bytes), inputs, summary, rows }
  } finally {
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const report = corpus(undefined, { native: process.argv.includes('--native') })
  const output = join(root, '.tmp/compile-corpus.json')
  mkdirSync(join(root, '.tmp'), { recursive: true })
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
  console.log(report.summary)
  console.log(
    'Verified every listed result and linear memory image. Local report in .tmp/compile-corpus.json',
  )
}
