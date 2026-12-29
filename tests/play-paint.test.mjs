import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'
import { Game, encodeInput, gameSources, readFrame } from '../packages/engine/play/index.mjs'
import { glassProject, glassRun, createPainter } from '../packages/engine/paint/index.mjs'
import {
  caption,
  contains,
  dimensions,
  pointer,
  projectPoint,
  viewport,
} from '../packages/engine/paint/geometry.mjs'

const file = name => read(new URL('../' + name, import.meta.url), 'utf8')
const solver = file('gallery/glass/sim.vey')
const centre = k => ({ x: 92 + (k % 7) * 96, y: 92 + Math.floor(k / 7) * 96 })
const visible = (game, id) => game.frame().graphics.filter(item => item.id === id)
const idle = (game, n = 1) => {
  for (let i = 0; i < n; i++) game.step()
}
const play = (game, action) => game.step(encodeInput(game.project, { actions: [action] }))
const press = (p, index) => {
  const { x, y } = centre(index)
  return encodeInput(p, { pointer: { x: x / p.width, y: y / p.height, down: true } })
}
function withGame(p, callback) {
  const game = new Game(p)
  try {
    callback(game)
  } finally {
    game.dispose()
  }
}

test('Prism Foundry ships editable copies of the gallery solver, adapter and rules', () => {
  const p = glassProject()
  assert.equal(p.modules[0].source, solver)
  assert.equal(p.modules[1].source, file('packages/engine/paint/optics.vey'))
  assert.equal(p.source, file('packages/engine/paint/rules.vey'))
  assert.deepEqual(
    gameSources(p).map(s => s.name),
    ['bindings.vey', 'glass.vey', 'optics.vey', 'rules.vey'],
  )
  assert.deepEqual(p.grid, { size: 96, x: 92, y: 92 })
  assert.deepEqual(p, glassProject(7))
  const fresh = glassProject()
  p.objects[0].x += 10
  p.graphics.find(g => g.id === 'ray').palette[0] = '#ffffff'
  p.actions[0].keys.length = 0
  assert.deepEqual(glassProject(), fresh)
  for (const n of [0, 10, 1.5, '1', NaN]) {
    assert.throws(() => glassProject(n), RangeError)
    assert.throws(() => glassRun(n), RangeError)
  }
  assert.throws(() => createPainter(null, p), /canvas/)
})

function verifyRays(game) {
  const rays = visible(game, 'ray')
  const light = game.vm.arrays.light
  assert.equal(rays.length, light.filter(Boolean).length)
  for (const ray of rays) {
    const from = centre(ray.index >> 2)
    const dir = ray.index & 3
    assert.deepEqual({ x: ray.x, y: ray.y }, from)
    const clamp = n => Math.min(716, Math.max(44, n))
    assert.equal(ray.x2, clamp(from.x + [96, 0, -96, 0][dir]))
    assert.equal(ray.y2, clamp(from.y + [0, 96, 0, -96][dir]))
    assert.equal(ray.tint, light[ray.index])
    assert.equal(ray.width, 6)
    assert.equal(ray.glow, 12)
  }
}

test('All nine initial boards, cell colours and optimum turn counts agree with the original solver', () => {
  const raw = compile(solver)
  for (let n = 1; n <= 9; n++) {
    const original = instantiate(raw)
    original.exports.init(n - 1)
    const p = glassProject(n),
      tape = glassRun(n)
    assert.ok(tape instanceof Int32Array)
    withGame(p, g => {
      assert.equal(g.result, 'running')
      assert.equal(g.vm.exports.custom.value, 0)
      for (const field of ['kind', 'way', 'goal', 'received', 'target', 'delay']) {
        assert.deepEqual(g.vm.arrays['tile.' + field], original.arrays['tile.' + field])
      }
      assert.equal(g.vm.exports.timed.value, Number(n >= 8))
      assert.deepEqual(g.vm.arrays.light, original.arrays.light)
      assert.deepEqual(g.frame(), readFrame(p, g.vm))
      assert.equal(visible(g, 'housing').length, p.objects.length)
      assert.equal(g.values.length, 4)
      verifyRays(g)
      for (const command of tape) {
        assert.ok(g.step(command))
        if (command) verifyRays(g)
      }
      assert.equal(g.result, 'won')
      assert.equal(g.tick, tape.length)
      assert.equal(g.state.moves, original.exports.perfect.value)
      assert.equal(g.state.required, g.state.locked)
      assert.equal(g.state.turnScore, 100 * g.state.locked - 5 * g.state.moves)
      assert.equal(visible(g, 'check').length, g.state.required)
      assert.equal(visible(g, 'focus').length, 0)
      assert.ok(g.events.some(e => e.id === 'finish'))
      assert.equal(g.step(0), false)
    })
  }
})

test('Scrubbing, reloading and a standalone Veyra replay reproduce optics, input and events', () => {
  const p = glassProject()
  withGame(p, g => {
    const tape = glassRun()
    const samples = new Map()
    for (const word of tape) {
      g.step(word)
      if ([32, 100, 192, 201, tape.length].includes(g.tick)) samples.set(g.tick, g.frame())
    }
    assert.ok(samples.get(192).events.some(e => e.id === 'finish'))
    assert.equal(g.state.turnScore, 270)
    for (const [tick, frame] of samples) {
      g.seek(tick)
      assert.deepEqual(g.frame(), frame)
    }
    const clone = Game.fromReplay(JSON.parse(JSON.stringify(g.replay())))
    try {
      assert.deepEqual(clone.frame(), g.frame())
      assert.deepEqual(clone.state, g.state)
    } finally {
      clone.dispose()
    }
    const unit = compile(g.testSource(), { tests: true, fuel: 10000000 })
    assert.equal(unit.manifest.tests.length, 5)
    for (const test of unit.manifest.tests) instantiate(unit).call(test.name)
    const vm = instantiate(unit)
    for (let i = 0; i < 2; i++) {
      assert.equal(vm.call('playRecording'), tape.length)
      assert.deepEqual(readFrame(p, vm), g.frame())
    }
  })
})

test('A held input turns only once, arrow keys move the cursor, undo restores the directed rays', () => {
  const p = glassProject()
  withGame(p, g => {
    const initial = g.state,
      start = visible(g, 'ray')
    play(g, 'right')
    assert.notEqual(g.state.chosenY, initial.chosenY)
    play(g, 'left')
    assert.equal(g.state.chosenX, initial.chosenX)
    assert.equal(g.state.chosenY, initial.chosenY)
    play(g, 'turn')
    for (let i = 0; i < 8; i++) play(g, 'turn')
    assert.equal(g.state.moves, 1)
    assert.ok(g.events.some(e => e.id === 'turn'))
    play(g, 'undo')
    assert.equal(g.state.moves, 0)
    assert.deepEqual(visible(g, 'ray'), start)
    for (let i = 0; i < 5; i++) g.step(press(p, 23))
    g.step(press(p, 25))
    assert.equal(g.state.moves, 1)
    g.step()
    g.step(press(p, 25))
    assert.equal(g.state.moves, 2)
    assert.equal(g.state.chosenX, centre(25).x)
    assert.equal(g.state.chosenY, centre(25).y)
    g.step()
    g.step(encodeInput(p, { pointer: { x: 1, y: 0, down: true } }))
    assert.equal(g.state.moves, 2)
  })
})

function handMade() {
  const p = glassProject(8)
  const part = (id, tag, k, angle) => ({
    id,
    label: id,
    tag,
    ...centre(k),
    angle,
    value: 1,
    radius: 36,
    width: 63,
    height: 64,
  })
  p.objects = [part('a', 3, 0, 0), part('b', 1, 2, -Math.PI / 4), part('c', 4, 16, 0)]
  return p
}

test('Editing positions and colours changes the real solution. A custom hint leaves the board untouched', () => {
  const p = handMade()
  p.objects[1].x += 23
  p.parameters.find(v => v.id === 'pointsPerLens').value = 150
  p.parameters.find(v => v.id === 'beamWidth').value = 9.5
  withGame(p, g => {
    assert.equal(g.vm.exports.custom.value, 1)
    assert.equal(g.vm.exports.timed.value, 0)
    assert.equal(visible(g, 'untimed').length, 1)
    assert.equal(g.state.locked, 0)
    const before = visible(g, 'ray')
    assert.equal(before[0].width, 9.5)
    assert.equal(g.vm.exports.cursor.value, 2)
    const mirror = visible(g, 'mirror')[0]
    assert.equal(mirror.object, 'b')
    assert.equal(mirror.x, centre(2).x)
    assert.ok(Math.abs(mirror.width - (74 * 63) / 79) < 0.0001)
    assert.ok(Math.abs(mirror.height - (12 * 64) / 79) < 0.0001)
    assert.ok(Math.abs(visible(g, 'housing')[0].radius - (42 * 36) / 39.5) < 0.0001)
    play(g, 'hint')
    assert.equal(g.state.moves, 0)
    assert.equal(g.vm.exports.cleared.value, 0)
    assert.deepEqual(visible(g, 'ray'), before)
    assert.equal(g.events.at(-1).id, 'hint')
    play(g, 'turn')
    idle(g, 35)
    assert.equal(g.state.locked, 1)
    assert.equal(g.state.turnScore, 125)
    assert.equal(g.result, 'won')
  })
  p.objects[2].value = 4
  withGame(p, g => {
    play(g, 'hint')
    assert.equal(visible(g, 'noRoute').length, 1)
    assert.equal(g.vm.exports.help.value, 0)
    play(g, 'turn')
    idle(g, 36)
    assert.equal(g.state.locked, 0)
    assert.equal(g.result, 'running')
    assert.equal(visible(g, 'captured')[0].tint, 1)
    assert.equal(visible(g, 'targetHue')[0].tint, 4)
  })
})

test('The exhaustive custom hint respects the seven-mirror limit and never guesses', () => {
  const p = handMade()
  p.objects[2].value = 4
  for (let i = 0; i < 6; i++)
    p.objects.push({ ...p.objects[1], id: 'extra' + i, ...centre(i + 34) })
  withGame(p, g => {
    const before = visible(g, 'ray')
    play(g, 'hint')
    assert.equal(g.vm.exports.ownerCount.value, 7)
    assert.equal(visible(g, 'noRoute').length, 1)
    assert.deepEqual(visible(g, 'ray'), before)
  })
  p.objects.push({ ...p.objects[1], id: 'extra6', ...centre(40) })
  p.objects[2].value = 1
  withGame(p, g => {
    play(g, 'hint')
    assert.equal(g.vm.exports.ownerCount.value, 8)
    assert.equal(visible(g, 'noRoute').length, 1)
    assert.equal(g.state.moves, 0)
    g.step(press(p, 2))
    idle(g, 35)
    assert.equal(g.result, 'won')
  })
})

test('Missing pieces, overlapping cells and objects beyond the lattice prevent false victories', () => {
  for (const situation of ['no source', 'no receiver', 'overlap', 'outside']) {
    const p = handMade()
    if (situation === 'overlap') p.objects.push({ ...p.objects[1], id: 'duplicate' })
    if (situation === 'outside') p.objects[1].x = 0
    if (situation === 'no source') p.objects.shift()
    if (situation === 'no receiver') p.objects.pop()
    withGame(p, g => {
      assert.equal(visible(g, 'conflict').length, 1)
      if (['outside', 'overlap'].includes(situation))
        assert.equal(visible(g, 'collision').length, 1)
      play(g, 'turn')
      idle(g, 40)
      assert.equal(g.state.moves, 0)
      assert.equal(g.result, 'running')
    })
  }
})

test('Matching colours alone cannot win. A pulse timing error can be diagnosed and corrected', () => {
  const p = glassProject(8)
  withGame(p, g => {
    g.step(press(p, 10))
    assert.equal(g.state.locked, 1)
    assert.equal(visible(g, 'ready').length, 1)
    play(g, 'fire')
    assert.equal(visible(g, 'sending').length, 1)
    play(g, 'undo')
    idle(g, 155)
    assert.equal(g.result, 'running')
    assert.equal(visible(g, 'late')[0].value, 5)
    assert.equal(g.state.moves, 1)
    for (let i = 0; i < 5; i++) {
      g.step(press(p, 41))
      idle(g)
    }
    assert.equal(visible(g, 'late').length, 0)
    assert.equal(g.vm.exports.aligned.value, 1)
    play(g, 'fire')
    idle(g, 155)
    assert.equal(g.result, 'won')
  })
  p.objects.find(o => o.tag === 1).angle *= -1
  withGame(p, g => {
    assert.equal(g.vm.exports.timed.value, 1)
    assert.equal(g.vm.exports.perfect.value, 5)
    play(g, 'hint')
    assert.equal(g.vm.exports.cursor.value, 41)
  })
})

test('The project and draw transform agree through CSS scaling, letterboxing, zoom and pan', () => {
  const p = { width: 960, height: 540 },
    rect = { left: 11.2, top: 67, width: 257.5, height: 378 }
  const camera = { x: 355, y: 192, zoom: 1.75 }
  const w = 515,
    h = 756
  for (const view of [{}, camera]) {
    const box = viewport(p, w, h, 2, view)
    const project = (x, y) => projectPoint(box, rect, w, h, x, y)
    const map = (point, clamp = false) => pointer(box, p, rect, w, h, point.x, point.y, clamp)
    const c = project(view.x ?? 480, view.y ?? 270)
    assert.ok(Math.abs(c.x - (rect.left + rect.width / 2)) < 1e-8)
    assert.ok(Math.abs(c.y - (rect.top + rect.height / 2)) < 1e-8)
    for (let i = 0; i < 30; i++) {
      const x = 210 + 13 * i,
        y = 60 + 12 * i
      const result = map(project(x, y))
      assert.ok(result.inside)
      assert.ok(Math.abs(result.x - x) < 1e-8)
      assert.ok(Math.abs(result.y - y) < 1e-8)
      assert.ok(Math.abs(result.u - x / p.width) < 1e-11)
      assert.ok(Math.abs(result.v - y / p.height) < 1e-11)
    }
    const bar = { x: c.x, y: rect.top }
    assert.equal(map(bar), null)
    assert.equal(map(bar, true).inside, false)
    assert.equal(map(bar, true).v, 0)
    assert.equal(map({ x: NaN, y: 0 }), null)
    assert.equal(pointer(box, p, { ...rect, width: 0 }, w, h, 0, 0), null)
  }
  assert.equal(viewport(p, 960, 540, 2, { zoom: Infinity }).scale, 1)
  assert.equal(viewport(p, 960, 540, 2, { zoom: 1000 }).scale, 64)
})

test('Picking follows the outline, rotation, transparency and line caps of the actual geometry', () => {
  const base = { x: 0, y: 0, radius: 10, alpha: 1 }
  const hit = (kind, attrs, x, y) => contains({ ...base, kind, ...attrs }, x, y)
  assert.equal(hit('disc', { glow: 45 }, 11, 0), false)
  assert.equal(hit('disc', { alpha: 0 }, 0, 0), false)
  assert.equal(hit('disc', { stroke: '#112233', strokeWidth: 4 }, 11, 0), true)
  assert.equal(hit('ring', {}, 0, 0), false)
  assert.equal(hit('ring', { strokeWidth: 0 }, 10, 0), false)
  assert.equal(hit('ring', { strokeWidth: 0.2 }, 10.5, 0), false)
  assert.equal(hit('ring', { strokeWidth: 3 }, 9, 0), true)
  const rect = { width: 40, height: 10, radius: 4 }
  assert.equal(hit('rect', rect, 19, 4), false)
  assert.equal(hit('rect', rect, 17, 3), true)
  assert.equal(hit('rect', { ...rect, angle: Math.PI / 2 }, 0, 17), true)
  assert.equal(hit('rect', { ...rect, angle: Math.PI / 2 }, 17, 0), false)
  assert.equal(hit('polygon', { sides: 4 }, 5, 4), true)
  assert.equal(hit('polygon', { sides: 4 }, 6, 6), false)
  assert.equal(hit('kite', {}, -1, 9), true)
  assert.equal(hit('kite', {}, 8, 4), false)
  const path = { points: [-1, -1, 1, -1, 1, 1, 0, 0, -1, 1] }
  assert.equal(hit('path', path, 0, 9), false)
  assert.equal(hit('path', path, -6, 5), true)
  const line = { width: 4, x2: 20, y2: 0 }
  assert.equal(hit('line', line, 22, 0), true)
  assert.equal(hit('line', line, 18, 3), false)
  assert.equal(hit('line', { ...line, width: 0 }, 10, 0), false)
  const sprite = { ...base, kind: 'sprite', width: 20, height: 30, angle: Math.PI / 2 }
  const sample = (_, x, y) => x < 0.5 && y > 0.5
  assert.equal(contains(sprite, -2, -2, sample), true)
  assert.equal(contains(sprite, -2, 2, sample), false)
  assert.deepEqual(dimensions({ ...base, kind: 'rect', width: 8, height: 12 }), {
    w: 8,
    h: 12,
    r: 4,
  })
  assert.equal(caption('Score {value}|Legacy {value}', 17), 'Score 17')
  assert.equal(caption('⭐ {value} · 🌙', 42), '⭐ 42 · 🌙')
  assert.equal(caption('Score {value}', 0), 'Score 0')
})

test('A clockwise portrait view uses the full available height while retaining canonical coordinates', () => {
  const p = { width: 960, height: 540 }
  const w = 390,
    h = 500,
    rect = { left: 0, top: 0, width: w, height: h }
  const flat = viewport(p, w, h, 2)
  const upright = viewport(p, w, h, 2, {}, true)
  assert.equal(flat.width, 390)
  assert.equal(flat.height, 219.375)
  assert.equal(upright.width, 281.25)
  assert.ok(Math.abs(upright.height - 500) < 1e-10)
  for (const [x, y, a, b] of [
    [0, 0, 335.625, 0],
    [960, 540, 54.375, 500],
  ]) {
    const s = projectPoint(upright, rect, w, h, x, y)
    assert.ok(Math.abs(s.x - a) < 1e-10 && Math.abs(s.y - b) < 1e-10)
    const world = pointer(upright, p, rect, w, h, s.x, s.y)
    assert.equal(world.inside, true)
    assert.ok(Math.abs(world.x - x) < 1e-10 && Math.abs(world.y - y) < 1e-10)
  }
  assert.equal(pointer(upright, p, rect, w, h, 8, 200), null)
  const edge = pointer(upright, p, rect, w, h, 8, 200, true)
  assert.equal(edge.inside, false)
  assert.equal(edge.y, 540)
  assert.ok(Math.abs(edge.x - 384) < 1e-10)
  for (const cam of [{}, { x: 133, y: 220, zoom: 1.75 }]) {
    const box = viewport(p, w, h, 2, cam, true)
    const x = cam.x ?? 480,
      y = cam.y ?? 270
    const centre = projectPoint(box, rect, w, h, x, y)
    assert.ok(Math.abs(centre.x - 195) < 1e-10)
    assert.ok(Math.abs(centre.y - 250) < 1e-10)
    for (let i = 0; i < 20; i++) {
      const px = x - 85 + i * 9,
        py = y - 100 + i * 10
      const screen = projectPoint(box, rect, w, h, px, py)
      const point = pointer(box, p, rect, w, h, screen.x, screen.y)
      assert.ok(point.inside)
      assert.ok(Math.abs(point.x - px) < 1e-10)
      assert.ok(Math.abs(point.y - py) < 1e-10)
    }
  }
})
