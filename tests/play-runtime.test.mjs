import { test } from 'node:test'
import { Simulation } from '../packages/engine/app/simulation.mjs'
import assert from 'node:assert/strict'
import { compile, instantiate, load } from '../src/index.mjs'
import {
  Game,
  readGame,
  gameSources,
  gameTestSource,
  readFrame,
  encodeInput,
  compactCommands,
  expandCommands,
  gameLimits,
} from '../packages/engine/play/index.mjs'
import { compareRuns } from '../packages/engine/compare.mjs'
import { importAsset } from '../packages/engine/assets/index.mjs'
import { sprite } from '../tools/studio-assets-fixtures.mjs'

const original = `
state total = 0
state rotating = false
state stopped = false
state axisX = 0.0
state axisY = 0.0
state meter = 0.125f64

field tooth[3] { x: real, on: bool, colour: int }
buffer edge: real[3]

fn advance() { total += 99 }
fn turn(by: int) {
    total += by
    meter += 0.25f64
    stopped = total >= 30
}
`
const adapter = `
fn setup() {
    total = playObject[0].tag
    axisX = playObject[0].x
    axisY = playObject[0].y
    each t in tooth {
        t.x = real(t.index) * PLAY_WIDTH
        t.on = t.index != 1
        t.colour = t.index
        edge[t.index] = 2.0 + real(t.index)
    }
}

fn update(input: int) {
    rotating = playHeld(input, ACT_turn)
    if rotating {
        turn(reward)
        playEmit(EVT_bell, axisX, axisY, real(total), 10.0, -5.0)
    }
    if playPointer(input) {
        axisX = playX(input)
        axisY = playY(input)
    }
    if playDown(input) {
        meter -= 1.0f64
    }
}
`

function machine(changes = {}) {
  return readGame({
    format: 'veyra.game.1',
    name: 'Clock',
    width: 1023,
    height: 2046,
    hz: 60,
    surface: 'paper',
    entry: { start: 'setup', advance: 'update' },
    modules: [{ name: 'wheel.vey', source: original }],
    source: adapter,
    parameters: [
      { id: 'reward', value: 3, type: 'int', min: 1, max: 10 },
      { id: 'rimWidth', value: 2.5, type: 'real', min: 1, max: 10 },
    ],
    objects: [
      { id: 'hub', x: 10, y: 15, tag: 1 },
      { id: 'pin', x: 50, y: 45, tag: 2 },
    ],
    actions: [
      { id: 'turn', keys: ['Space', 'KeyR'] },
      { id: 'reverse', keys: ['ArrowDown'], touch: 'down' },
    ],
    values: [
      { id: 'score', read: 'total', unit: 'pts' },
      { id: 'rotating' },
      { id: 'meter', digits: 4 },
      { id: 'axisX', hidden: true, axis: 'x' },
      { id: 'axisY', hidden: true, axis: 'y' },
    ],
    outcome: { read: 'stopped' },
    graphics: [
      {
        id: 'rings',
        kind: 'ring',
        field: 'tooth',
        x: 'tooth.x',
        y: { read: 'edge', scale: 2, offset: 5 },
        active: 'tooth.on',
        radius: 4,
        strokeWidth: 'rimWidth',
        tint: 'tooth.colour',
        palette: ['#00ffff', '#000000', '#ff0000'],
      },
      { id: 'needle', kind: 'path', x: 'axisX', y: 'axisY', points: [-1, -1, 1, 0, -1, 1] },
      {
        id: 'mount',
        kind: 'polygon',
        field: 'playObject',
        x: 'playObject.x',
        y: 'playObject.y',
        when: { read: 'playObject.tag', equals: 2 },
      },
      { id: 'pins', kind: 'disc', field: 'edge', x: 'edge', limit: 1 },
    ],
    events: [{ id: 'bell', label: 'Bell', effect: 'spark', duration: 0.25 }],
    ...changes,
  })
}
function standalone(source, debug = false, which = 'recorded game') {
  const artifact = compile(source, { tests: true, fuel: 10000000, debug, simd: false })
  const entry = artifact.manifest.tests.find(t => t.title === which)
  assert.ok(entry)
  const vm = instantiate(artifact)
  vm.call(entry.name)
  return vm
}

test('an unchanged kernel connects through named entry points, scalar state, lanes, parameters and object filters', () => {
  const project = machine()
  assert.equal(gameSources(project)[1].source, original)
  const game = new Game(JSON.stringify(project))
  try {
    assert.deepEqual(game.state, {
      tick: 0,
      won: false,
      lost: false,
      score: 1,
      rotating: 0,
      meter: 0.125,
      axisX: 10,
      axisY: 15,
    })
    assert.deepEqual(
      game.values.map(item => item.id),
      ['score', 'rotating', 'meter'],
    )
    const frame = game.frame()
    assert.equal(frame.surface, 'paper')
    assert.deepEqual(
      frame.graphics.map(g => [g.id, g.index, g.x, g.y]),
      [
        ['rings', 0, 0, 9],
        ['rings', 2, 2046, 13],
        ['needle', -1, 10, 15],
        ['mount', 1, 50, 45],
        ['pins', 0, 2, 0],
      ],
    )
    assert.equal(frame.graphics[0].strokeWidth, 2.5)
    assert.equal(frame.graphics[1].color, '#ff0000')
    assert.equal(frame.graphics[3].object, 'pin')
    assert.equal(frame.graphics[3].sides, 6)
    project.objects[0].tag = 9
    game.project.modules[0].source = 'changed'
    game.project.values[0].unit = 'oops'
    frame.graphics[2].points[0] = 0
    assert.equal(game.project.objects[0].tag, 1)
    assert.equal(game.project.modules[0].source, original)
    assert.equal(game.values[0].unit, 'pts')
    assert.equal(game.frame().graphics[2].points[0], -1)
    game.step(1)
    assert.equal(game.state.score, 4)
    assert.equal(game.events[0].value, 4)
    assert.equal(game.events[0].dx, 10)
    assert.equal(game.events[0].dy, -5)
    assert.equal(game.events[0].age, 0)
    for (let i = 0; i < 15; i++) game.step(0)
    assert.deepEqual(game.events, [])
    game.seek(3)
    assert.equal(game.events[0].age, 2 / 60)
    const probe = standalone(game.testSource())
    assert.equal(probe.exports.total.value, 4)
  } finally {
    game.dispose()
  }
})

test('normalised input shares all ten actions with pointer contact, including negative command words', () => {
  const p = machine({
    actions: Array.from({ length: 10 }, (_, i) => ({ id: i ? 'a' + i : 'turn' })),
  })
  const g = new Game(p)
  try {
    for (const [x, y, down, hasAction] of [
      [1, 1, true, true],
      [0.7, 0.1, true, false],
      [0, 0, false, true],
      [0.25, 0.875, false, false],
    ]) {
      const command = encodeInput(p, {
        actions: hasAction ? p.actions.map(a => a.id) : [],
        pointer: { x, y, down },
      })
      if (x === 1 && y === 1 && down && hasAction) assert.equal(command, -1)
      const meter = g.state.meter
      g.step(command)
      assert.equal(g.state.axisX, Math.round(x * 1023))
      assert.equal(g.state.axisY, Math.round(y * 1023) * 2)
      assert.equal(g.state.rotating, +hasAction)
      assert.equal(g.state.meter, meter + (hasAction ? 0.25 : 0) - (down ? 1 : 0))
    }
    const here = g.state
    g.step(-2147483648)
    assert.equal(g.state.axisX, here.axisX)
    assert.equal(g.state.axisY, here.axisY)
    assert.equal(g.state.meter, here.meter)
    assert.equal(standalone(g.testSource(), true).exports.meter.value, g.state.meter)
    for (const pointer of [
      { x: NaN, y: 0 },
      { x: 0, y: 1.1 },
      { x: -1, y: 0 },
    ])
      assert.throws(() => encodeInput(p, { pointer }))
    assert.throws(() => encodeInput(p, { actions: ['bad'] }), /Unknown action/)
  } finally {
    g.dispose()
  }
})

test('event ring preserves deterministic serials, age, seed and state after rewind and rebranch', () => {
  const p = machine({ outcome: null, events: [{ id: 'bell', duration: 10, effect: 'burst' }] })
  const game = new Game(p)
  try {
    for (let i = 0; i < 201; i++) game.step(1)
    const expected = game.frame()
    assert.equal(expected.events.length, 128)
    assert.equal(expected.events[0].serial, 73)
    assert.equal(expected.events.at(-1).tick, 201)
    game.seek(12)
    assert.equal(game.events.length, 12)
    game.seek(201)
    assert.deepEqual(game.frame(), expected)
    const vm = load(gameSources(p), { simd: false, fuel: 300000 })
    vm.call('playReset')
    for (let i = 0; i < 201; i++) {
      vm.exports.$fuel.value = 300000
      vm.call('playStep', 1)
    }
    assert.deepEqual(readFrame(p, vm), expected)
    game.seek(123)
    game.step(0)
    assert.equal(game.loop.latest, 124)
    assert.equal(game.events.at(-1).tick, 123)
    const replay = Game.fromReplay(game.replay())
    try {
      assert.deepEqual(replay.frame(), game.frame())
    } finally {
      replay.dispose()
    }
    assert.throws(() => game.seek(201))
  } finally {
    game.dispose()
  }
})

test('compatible changes retain state, rollback traps and cannot export a partial recording', () => {
  const p = machine()
  const g = new Game(p)
  try {
    g.step(1)
    const first = g.frame()
    assert.throws(() => g.replace('fn invalid('))
    assert.deepEqual(g.frame(), first)
    assert.equal(g.loop.replayable, true)
    g.replace(adapter.replace('turn(reward)', 'turn(reward + 2)'))
    assert.deepEqual(g.frame(), first)
    assert.throws(() => g.replay(), /new run/)
    g.step(1)
    assert.equal(g.state.score, 9)
    assert.equal(g.undoScript(), true)
    assert.equal(g.undoScript(), false)
    g.step(1)
    assert.equal(g.state.score, 12)
    const before = g.frame()
    for (const statement of [
      'assert false',
      'playTick += 1',
      'playObjects = 127',
      'playEmit(77, 0.0, 0.0)',
      'while true { total += 1 }',
    ]) {
      g.replace(adapter.replace('turn(reward)', statement))
      assert.throws(
        () => g.step(1),
        e => e.reverted === true,
      )
      assert.deepEqual(g.frame(), before)
      assert.equal(g.project.source, adapter)
    }
    g.reset()
    assert.deepEqual(g.state.score, 1)
    assert.equal(g.loop.replayable, true)
    assert.equal(g.loop.canUndo, false)
  } finally {
    g.dispose()
  }
})

test('end conditions stop input, replay verifies every exposed field and stale expectations fail in standalone Veyra', () => {
  const p = machine()
  const g = new Game(p)
  try {
    for (let i = 0; i < 10; i++) assert.equal(g.step(1), true)
    assert.equal(g.step(1), false)
    assert.equal(g.result, 'won')
    assert.equal(g.tick, 10)
    const rec = g.replay()
    assert.deepEqual(rec.commands, [[1, 10]])
    for (const change of [
      r => r.commands.push([1, 1]),
      r => (r.state.meter += 1),
      r => delete r.state.axisX,
      r => (r.state.other = 1),
      r => (r.project.parameters[0].value = 2),
    ]) {
      const invalid = structuredClone(rec)
      change(invalid)
      assert.throws(() => Game.fromReplay(invalid))
    }
    const bad = gameTestSource(p, expandCommands(rec.commands), { ...rec.state, meter: 0 })
    assert.throws(() => standalone(bad, true))
    assert.throws(() => gameTestSource(p, [], { ...rec.state, score: '0\nassert true' }))
    assert.throws(() => gameTestSource(p, [], { ...rec.state, score: NaN }))
    const cmp = compareRuns(
      expandCommands(rec.commands),
      () => new Game(p),
      () => {
        const next = structuredClone(p)
        next.parameters[0].value = 4
        return new Game(next)
      },
    )
    assert.equal(cmp.first, 1)
    assert.equal(cmp.stopB, 8)
    assert.equal(cmp.stopA, null)
  } finally {
    g.dispose()
  }
})

test('limits reject invalid controls, arrays, identifiers, labels, sprite references and executable bindings', () => {
  const invalid = [
    { format: 'other' },
    { width: -1 },
    { height: 9000 },
    { hz: 0 },
    { background: 'orange' },
    { surface: 'unknown' },
    { parameters: [{ id: 'spawn\nfail', value: 1, min: 0, max: 10 }] },
    { parameters: [{ id: 'power', value: 20, min: 0, max: 10 }] },
    { entry: { start: 'main()' } },
    { actions: [{ id: 'x', keys: ['onclick'] }] },
    { actions: [{ id: 'x' }, { id: 'x' }] },
    { actions: Array(11).fill({ id: 'turn' }) },
    { objects: [{ id: 'reef', x: NaN, y: 0 }] },
    { objects: [{ id: '__proto__', x: 0, y: 0 }] },
    { values: [{ id: 'tick' }] },
    { values: [{ id: 'wrong', read: 'v + 1' }] },
    { values: [{ id: 'a', axis: 'z' }] },
    { modules: [{ name: '../unsafe.vey', source: '' }] },
    { modules: [{ name: 'rules.vey', source: '' }] },
    { source: 'x'.repeat(gameLimits.source + 1) },
    { graphics: [{ id: 'a', kind: 'path', points: [1, 1, 0, 0] }] },
    { graphics: [{ id: 'a', kind: 'polygon', sides: 13 }] },
    { graphics: [{ id: 'a', kind: 'text', x: { read: 'bad()' } }] },
    { graphics: [{ id: 'a', kind: 'ring', glow: 97 }] },
    { graphics: [{ id: 'a', kind: 'sprite' }] },
    { graphics: [{ id: 'a', kind: 'sprite', asset: 'bad' }] },
    { events: [{ id: 'x', effect: 'burst', duration: -1 }] },
    { outcome: { read: 'score', win: 1, lose: 1 } },
  ]
  for (const entry of invalid) assert.throws(() => machine(entry))
  for (const changes of [
    { values: [{ id: 'notHere' }] },
    { outcome: { read: 'axisX' } },
    { graphics: [{ id: 'test', kind: 'disc', field: 'tooth', x: 'playObject.x' }] },
    { graphics: [{ id: 'test', kind: 'disc', field: 'unknown', x: 3 }] },
    { graphics: [{ id: 'test', kind: 'disc', x: 'edge' }] },
    { graphics: [{ id: 'test', kind: 'disc', x: 'missing' }] },
    {
      source: adapter + '\nfield wide[8193] {x: real}',
      graphics: [{ id: 'big', kind: 'disc', field: 'wide' }],
    },
  ])
    assert.throws(() => new Game(machine(changes)))
  const asset = importAsset(sprite())
  const g = new Game(
    machine({ assets: [asset], graphics: [{ id: 'bell', kind: 'sprite', asset: asset.id }] }),
  )
  try {
    assert.equal(g.frame().graphics[0].asset, asset.id)
  } finally {
    g.dispose()
  }
})

test('command packing accepts the entire signed range and guards aggregate counts', () => {
  const words = Int32Array.of(0, -1, -1, -2147483648, 2147483647)
  const pairs = compactCommands(words)
  assert.deepEqual(pairs, [
    [0, 1],
    [-1, 2],
    [-2147483648, 1],
    [2147483647, 1],
  ])
  assert.deepEqual(expandCommands(pairs), words)
  assert.equal(expandCommands([[-1, 36000]]).length, 36000)
  for (const bad of [
    [[1, -1]],
    [[1, 0]],
    [
      [1, 36000],
      [1, 1],
    ],
    [[1.5, 2]],
    [[2147483648, 1]],
    [[0]],
    null,
  ]) {
    assert.throws(() => expandCommands(bad))
  }
  for (const bad of [[NaN], [2147483648], [-2147483649], new Int32Array(36001)])
    assert.throws(() => compactCommands(bad))
})

test('a changing pointer tape longer than 2,048 runs compiles into a fresh regression', () => {
  const g = new Game(machine())
  try {
    for (let i = 0; i < 2450; i++) g.step((i << 12) | 1024)
    assert.equal(g.replay().commands.length, 2450)
    assert.equal(standalone(g.testSource()).exports.playTick.value, 2450)
  } finally {
    g.dispose()
  }
})

test('portrait orientation and an editing grid preserve canonical world inputs', () => {
  const base = machine()
  assert.equal(base.portrait, 'fit')
  assert.equal(base.grid, undefined)
  const rotated = machine({ portrait: 'rotate', grid: { size: 96, x: 92, y: 92 } })
  assert.equal(rotated.portrait, 'rotate')
  assert.deepEqual(rotated.grid, { size: 96, x: 92, y: 92 })
  const input = { actions: ['turn'], pointer: { x: 0.5, y: 0.6, down: true } }
  assert.equal(encodeInput(rotated, input), encodeInput(base, input))
  assert.throws(() => machine({ portrait: 'stretch' }))
  assert.throws(() => machine({ grid: { size: 0 } }))
  assert.throws(() => machine({ grid: { size: 1, x: NaN } }))
})

test('a failed live change restores the game clock, project, frame and recorder together', () => {
  const base = 'buffer scratch:int[1]\n' + adapter
  const g = new Game(machine({ source: base }))
  try {
    g.step(1)
    const first = g.frame()
    const grown = base
      .replace('[1]', '[2]')
      .replace('turn(reward)', 'if playTick>=4 { assert false } turn(reward)')
    g.replace(grown)
    assert.equal(g.loop.undoInfo.state, 'before-edit')
    g.step(1)
    assert.equal(g.tick, 2)
    assert(g.undoScript())
    assert.equal(g.project.source, base)
    assert.deepEqual(g.frame(), first)
    g.replace(grown)
    assert.throws(
      () => {
        for (let i = 0; i < 5; i++) g.step(1)
      },
      e => e.reverted && e.progressReverted,
    )
    assert.deepEqual(g.frame(), first)
    assert.deepEqual([g.tick, g.loop.earliest, g.loop.latest], [1, 1, 1])
    assert.equal(g.project.source, base)
    assert.throws(() => g.replay(), /new run/)
    assert.equal(g.step(1), true)
    assert.equal(g.tick, 2)
  } finally {
    g.dispose()
  }
})

test('a bound step follows reset, restore and the current fuel cell', () => {
  const p = machine()
  const source = gameSources(p)
  for (const flags of [
    {},
    { fuel: true, simd: false },
    { checked: true },
    { debug: true, checked: true },
  ]) {
    const sim = new Simulation(p, compile(source, flags).bytes, { fuel: 5000 })
    const begin = sim.snapshot()
    if (sim.vm.exports.$fuel) sim.vm.exports.$fuel.value = 0
    assert.equal(sim.step(1), true)
    assert.equal(sim.tick, 1)
    assert.equal(sim.state.score, 4)
    const turn = sim.hash
    const before = sim.vm
    sim.restore(begin)
    assert.equal(sim.step(1), true)
    assert.equal(sim.hash, turn)
    sim.reset()
    assert.notEqual(sim.vm, before)
    assert.equal(sim.step(1), true)
    assert.equal(sim.hash, turn)
    assert.equal(before.exports.playTick.value, 1)
    for (let i = 0; i < 9; i++) assert.equal(sim.step(1), true)
    assert.equal(sim.state.score, 31)
    assert.equal(sim.step(1), false)
    assert.equal(sim.tick, 10)
  }
})

test('direct game commands retain clock, event, finite-value and budget checks', () => {
  for (const [replacement, message] of [
    ['playTick += 1', /reserved clock/],
    ['playCount = -2', /event count/],
    ['playObjects = 0', /object count/],
    ['playEmit(77, axisX, axisY)', /Unknown event code/],
    ['axisX = sqrt(real(input-2))', /Non-finite game value axisX/],
    ['playEmit(EVT_bell, sqrt(real(input-2)), axisY)', /Non-finite game value x/],
    ['while total < 20000 { total += 1 }', WebAssembly.RuntimeError],
  ]) {
    const p = machine({ source: adapter.replace('turn(reward)', replacement) })
    const sim = new Simulation(p, compile(gameSources(p), { fuel: true }).bytes, { fuel: 5000 })
    assert.throws(() => sim.step(1), message)
  }
  const checked = machine({ source: adapter.replace('turn(reward)', 'turn(2147483647)') })
  for (const debug of [false, true]) {
    const sim = new Simulation(
      checked,
      compile(gameSources(checked), { checked: true, debug }).bytes,
    )
    assert.throws(
      () => sim.step(1),
      error => {
        assert.equal(error.code, 'V3009')
        assert.equal(error.file, 'wheel.vey')
        assert.equal(error.left, 1)
        assert.equal(error.right, 2147483647)
        return true
      },
    )
  }
})

test('a non-standard entry retains default arguments from its manifest', () => {
  const p = machine()
  const source = gameSources(p)
  source[0].source = source[0].source
    .replace('playStep(command: int)', 'playStep(command: int, action: int = 1)')
    .replace('update(command)', 'update(command | action)')
  const sim = new Simulation(p, compile(source).bytes)
  assert.equal(sim.step(0), true)
  assert.equal(sim.state.score, 4)
})
