import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { createHash } from 'node:crypto'
import { createCompiler } from '@veyra-lang/veyra/compiler'
import { runtime } from '../web/powder/runtime.mjs'
import { archive, restore, recordLimit } from '../web/powder/record.mjs'
import { compileGame, names } from '../web/powder/kit.mjs'
import { labels } from '../web/powder/labels.mjs'
import { couriers, carryMail } from '../web/powder/couriers.mjs'
import { dailyLegs, dailyMarks, judgeNight } from '../web/powder/rounds.mjs'
import { nightKits, nightMarks, planNight } from '../web/powder/rounds.mjs'

const source = read('web/powder/last-light.vey', 'utf8')
const identity = createHash('sha256').update(source).digest('hex')
const compiler = createCompiler(read('compiler/veyrac.wasm'))
const binary = new WebAssembly.Module(
  compiler.compile(source, { metadata: true, maxBytes: 16 << 20 }).bytes,
)
const fresh = () => runtime(binary)
// The page compiles both rule files into one module.
const night = read('web/powder/night-mail.vey', 'utf8')
const whole = new WebAssembly.Module(
  compiler.compile(source + '\n' + night, { metadata: true, maxBytes: 16 << 20 }).bytes,
)

test('the offline viewer embeds source excerpts and every control has one label', () => {
  const files = Object.fromEntries(names.map(name => [name, read('web/powder/' + name, 'utf8')]))
  const page = Object.values(files).join('\n')
  assert.doesNotMatch(page, /\p{Script=Cyrillic}|navigator\.(?:language|clipboard)|:lang\(/u)
  assert.doesNotMatch(page, /\b(?:AI|agent|prompt)\b/i)
  for (const [, id] of files['screen.html'].matchAll(/data-t="([^"]+)"/g))
    assert.ok(typeof labels[id] === 'string' && labels[id].trim(), id)
  const bundle = compileGame(compiler, files, false)
  assert.deepEqual(Object.keys(bundle).sort(), ['program', 'rules', 'snippets', 'source'])
  assert.equal(bundle.rules, identity)
  const topics = [...files['screen.html'].matchAll(/<option value="([^"]+)"/g)].map(m => m[1])
  assert.deepEqual(Object.keys(bundle.snippets), topics)
  for (const [fn, text] of Object.entries(bundle.snippets)) {
    assert.ok(source.includes(text) && text.includes('fn ' + fn + '('), fn)
    assert.ok(labels[fn === 'pilot' ? 'pilot-help' : fn].length > 45)
  }
})

test('Last Light tests run in independent scalar and optimized WebAssembly instances', () => {
  for (const optimize of [false, true]) {
    const bytes = compiler.compile(source + '\n' + night, {
      metadata: true,
      tests: true,
      budget: 10000000,
      optimize,
      simd: optimize,
      maxBytes: 16 << 20,
    }).bytes
    const mod = new WebAssembly.Module(bytes)
    const info = JSON.parse(
      new TextDecoder().decode(WebAssembly.Module.customSections(mod, 'veyra')[0]),
    )
    assert.ok(info.tests.length >= 13)
    for (const entry of info.tests) {
      const e = new WebAssembly.Instance(mod, { math: Math }).exports
      assert.doesNotThrow(() => e[entry.name](), entry.title)
    }
  }
})

test('the mountain is deterministic after other courses, and both cameras supply finite geometry', () => {
  const { api: e, state: s, data: d } = fresh()
  const shelves = []
  assert.ok(e.memory.buffer.byteLength <= 10 * 1024 * 1024)
  const digest = n =>
    createHash('sha256')
      .update(d.mesh.subarray(0, n * 6))
      .digest('hex')
  for (const route of [0, 1, 2, 0]) {
    assert.ok(e.explore(route))
    const triangles = e.bake()
    assert.ok(triangles >= 100000 && triangles < d.mesh.length / 6)
    const written = d.mesh.subarray(0, triangles * 6)
    assert.ok(written.every(Number.isFinite))
    const hash = digest(triangles)
    if (shelves[route]) assert.equal(hash, shelves[route])
    else shelves.push(hash)
    assert.equal(d.offsets[s.sections], triangles)
    assert.equal(d.offsets[0], s.distant)
    for (let i = 0; i < s.sections; i++) assert.ok(d.offsets[i] < d.offsets[i + 1])
    e.inspectHill(0.52)
    assert.equal(e.draw(0.6, false, 0), 0)
    assert.ok(s.firstPoint > s.distant && s.stopPoint <= triangles)
    assert.ok(e.depart(1, false))
    for (let i = 0; i < 630; i++) {
      assert.ok(e.step(e.pilot()))
      if (i % 42 !== 0) continue
      const n = e.draw(i % 84 ? 1.6 : 0.55, i % 84 === 0, 0)
      assert.ok(n > 500 && n < 20000)
      assert.ok(d.mesh.subarray(0, n * 6).every(Number.isFinite))
      assert.ok(d.camera.every(Number.isFinite))
      assert.ok(s.stopPoint <= triangles && s.firstPoint < s.stopPoint)
      assert.equal(s.exhausted, false)
    }
    const frame = digest(e.draw(0.65, false, 0))
    e.seek(520)
    e.draw(0.65, false, 11)
    e.seek(630)
    assert.equal(digest(e.draw(0.65, false, 20)), frame, 'pose, scarf, snow and tracks restored')
  }
  assert.equal(new Set(shelves).size, 3)
})

test('the clock pauses, pulses survive short frames and repeated previews never change the tape', () => {
  const game = fresh()
  const { api: e, state: s } = game
  e.explore(0)
  e.inspectHill(0.72)
  for (let i = 0; i < 500; i++) e.advance(0.1, 1, true, false, true)
  assert.equal(s.tick, 0)
  assert.equal(s.tip, 0)
  e.depart(0, false)
  for (let i = 0; i < 90; i++) e.advance(1 / 60, 0, true, false, false)
  assert.equal(s.phase, 1)
  assert.equal(s.tick, 0)
  for (let i = 0; i < 50; i++) e.advance(1 / 60, 0, true, false, false)
  e.hop()
  e.advance(0.001, 0, true, false, false)
  e.advance(0.016, 0, true, false, false)
  assert.equal(s.launch, 51)
  assert.ok(s.height > 0)
  for (let i = 0; i < 225; i++) e.advance(1 / 60, 0, true, false, false)
  e.pause()
  const unchanged = archive(game, identity)
  for (const i of [25, 251, 0, 45, 177]) {
    assert.ok(e.seek(i))
    assert.equal(archive(game, identity), unchanged)
  }
  assert.ok(e.watchFrom(12))
  while (s.phase === 4) e.advance(0.05, 1, true, false, false)
  assert.equal(archive(game, identity), unchanged)
  assert.equal(s.phase, 2)
  e.seek(42)
  assert.ok(e.takeOver())
  for (let i = 0; i < 83; i++) e.advance(1 / 60, -1, true, false, false)
  assert.equal(s.otherLast, 276)
  assert.equal(s.forkTick, 42)
  assert.equal(s.branched, true)
  const ghost = e.draw(1.6, false, 0)
  e.showRival(false)
  assert.ok(e.draw(1.6, false, 0) < ghost)
  const fork = archive(game, identity)
  const restored = restore(binary, fork, identity)
  assert.equal(archive(restored, identity), fork)
  assert.equal(restored.state.branched, true)
  assert.equal(restored.state.guideEnd, 0)
})

test('recorded inputs are checked against the selected course and final state before replacing a live run', () => {
  const game = fresh()
  for (const route of [0, 1, 2]) {
    assert.equal(game.api.main(route), 8 + 2 * route)
    const raw = archive(game, identity)
    const take = JSON.parse(raw)
    assert.ok(Buffer.byteLength(raw) < recordLimit)
    for (const patch of [
      { rules: 'other' },
      { mode: 2 },
      { guide: -5 },
      { course: 4 },
      { course: 1.75 },
      { branch: 9000 },
      { commands: [-1] },
      { commands: [512] },
      { commands: [1.5] },
      { commands: [3] },
      { commands: new Array(8101).fill(0) },
      { commands: [...take.commands, 0] },
      { result: 2 },
      { design: 0 },
      { collisions: 12 },
      { receipt: take.receipt + 1 },
      { script: 'unexpected' },
    ])
      assert.throws(() => restore(binary, JSON.stringify({ ...take, ...patch }), identity))
    assert.throws(() => restore(binary, ' '.repeat(recordLimit + 1), identity))
    assert.throws(() => restore(binary, '{', identity))
    assert.equal(archive(game, identity), raw)
    const rebuilt = restore(binary, raw, identity)
    assert.equal(rebuilt.state.assisted, true)
    assert.equal(rebuilt.state.mode, 1)
    assert.equal(archive(rebuilt, identity), raw)
    rebuilt.api.seek(300)
    rebuilt.api.takeOver()
    for (let i = 0; i < 40; i++) rebuilt.api.step(4)
    const changed = restore(binary, archive(rebuilt, identity), identity).state
    assert.equal(changed.guideEnd, 300)
    assert.equal(changed.forkTick, 300)
    assert.equal(changed.mode, 0)
    assert.equal(changed.assisted, true)
  }
})

test('a keyboard rider using the visible direction cue can finish each course without the pilot', () => {
  const game = fresh()
  const { api: e, state: s } = game
  for (const route of [0, 1, 2]) {
    e.prepare(route, 0)
    while (!s.outcome) {
      e.guidance()
      const pressed = e.keys(s.advice, true, false, false)
      for (let i = 0; i < 9 && !s.outcome; i++) assert.ok(e.step(pressed))
    }
    assert.equal(s.outcome, 1, 'course ' + route)
    assert.equal(s.captured, s.arches)
    assert.equal(s.guideEnd, 0)
    assert.equal(s.branched, false)
    const raw = archive(game, identity)
    assert.equal(archive(restore(binary, raw, identity), identity), raw)
  }
})

// Timings vary outside the game. The rider sees a single left/straight/right
// cue and cannot inspect the next gate, state buffers, or pilot commands.
test('the visible cue remains useful across delayed input on all three slopes', () => {
  const { api: e, state: s } = fresh()
  for (const route of [0, 1, 2]) {
    for (const onset of [6, 10, 14]) {
      for (let trial = 1; trial <= 36; trial++) {
        e.prepare(route, 0)
        let seed = trial
        function draw() {
          seed = (Math.imul(seed, 1664525) + 1013904223) | 0
          return (seed >>> 8) / 16777216
        }
        while (!s.outcome) {
          e.guidance()
          const action = e.keys(s.advice, true, false, false)
          const delay = Math.ceil(onset + draw() * 7) + (draw() < 0.027 ? 10 : 0)
          for (let done = 0; done < delay && e.step(action); done++) {}
        }
        const note = route + ' / ' + onset + ' / ' + trial
        assert.equal(s.outcome, 1, note)
        assert.equal(s.captured, s.arches, note)
        assert.ok(s.hits <= route, note)
      }
    }
  }
})

// The project exercise from TASK.md is a real one-function change.
// Run it against the current game without writing an edited source file.
test('the practice exercise keeps races unchanged and a new test distinguishes its penalty', async () => {
  const { focus, patchFunction } = await import('@veyra-lang/veyra/context')
  const options = {
    compiler,
    target: 'crossGate',
    file: 'last-light.vey',
    goal: 'Reduce the penalty in practice.',
  }
  const context = await focus(source, options)
  assert.equal(context.ok, true)
  assert.match(context.prompt, /field gate/)
  assert.doesNotMatch(context.prompt, /fn mountains/)
  const reply = await patchFunction(source, {
    ...options,
    revision: context.revision,
    find: 'speed * .5',
    replacement: 'speed * (mode == TRAIN ? .75 : .5)',
    tests: `test "gentler practice, identical race" {
    for k in 0..3 {
        assert prepare(0, k)
        speed = 12.0
        z = gate[0].z
        x = gate[0].x + gate[0].span + 1.0
        crossGate(x,z - .1)
        assert speed == (k == TRAIN ? 9.0 : 6.0)
    }
}`,
  })
  assert.equal(reply.ok, true, JSON.stringify(reply.diagnostic))
  assert.equal(reply.checks.distinguished, 1)
  assert.equal(reply.checks.original, 7)
  assert.equal(read('web/powder/last-light.vey', 'utf8'), source)
})

test('Night mail leaves the trails and their recordings as they were', () => {
  const old = fresh(),
    now = runtime(whole)
  for (const route of [0, 1, 2]) {
    // A night in between must not leak into the next trail.
    now.api.nightStart(88 + route, 2)
    carryMail(now, couriers.regular, { seed: 5, until: 2 })
    now.api.nightStop()
    old.api.main(route)
    now.api.main(route)
    const raw = archive(old, identity)
    assert.equal(archive(now, identity), raw)
    assert.equal(archive(restore(whole, raw, identity), identity), raw)
    assert.equal(now.api.gatherPools() >= 0, true)
  }
})

test('a newcomer clears the first legs of Night mail and nobody clears them all', () => {
  const game = runtime(whole)
  const middle = list => list.toSorted((a, b) => a - b)[list.length >> 1]
  const legs = Object.fromEntries(
    Object.entries(couriers).map(([name, skill]) => [
      name,
      Array.from({ length: 16 }, (_, i) => {
        assert.ok(game.api.nightStart(500 + i * 7919, 1))
        const run = carryMail(game, skill, { seed: i + 1 })
        assert.equal(game.state.nightPhase, 2)
        assert.ok([game.state.x, game.state.z, game.state.front60].every(Number.isFinite))
        return run.cleared
      }),
    ]),
  )
  assert.ok(legs.newcomer.every(n => n >= 2))
  assert.ok(middle(legs.newcomer) >= nightMarks[0])
  assert.ok(middle(legs.newcomer) < middle(legs.regular))
  assert.ok(middle(legs.regular) < middle(legs.skilled))
  assert.ok(legs.skilled.every(n => n < 40))
})

test('a daily post has fixed boxes and marks that a good round can reach', () => {
  const game = runtime(whole)
  const gold = []
  for (let day = 20817; day < 20825; day++) {
    const plan = { kind: 'daily', seed: planNight('daily', { day }).seed }
    const marks = dailyMarks(game.api, plan.seed)
    assert.ok(marks[0] > 0 && marks[0] < marks[1] && marks[1] < marks[2])
    assert.equal(game.state.nightLeg, 0)
    const seen = ['newcomer', 'skilled'].map(name => {
      game.api.nightStart(plan.seed, 1)
      const boxes = Array.from(game.data['post.z'].slice(0, game.state.boxes))
      carryMail(game, couriers[name], { seed: 9, until: dailyLegs })
      if (name === 'skilled') gold.push(judgeNight(plan, game.state, marks).medal)
      return boxes
    })
    assert.deepEqual(seen[0], seen[1])
  }
  assert.ok(gold.filter(medal => medal === 3).length >= 5)
  assert.equal(nightKits.length, game.data.kit.length)
})

test('every frame of a night has finite geometry, lamps and soft snow', () => {
  const game = runtime(whole)
  const { api: e, state: s, data: d } = game
  for (const leg of [1, 4, 9]) {
    assert.ok(e.nightStart(31 * leg, leg))
    assert.ok(e.bake() > 100000 && e.furnish() > 0)
    for (let i = 0; i < 700 && s.nightPhase === 0; i++) {
      if (s.phase === 5) e.nightRide(1 / 60, 0, false, false)
      else {
        e.nightStep(e.pilot())
        if (s.cueReady) e.nightToss()
      }
      if (i % 35) continue
      const n = e.nightPresent(i % 70 ? 1.6 : 0.5, false, i / 60, false)
      assert.ok(n > 500 && n < 60000)
      assert.ok(d.mesh.subarray(0, n * 6).every(Number.isFinite))
      assert.ok(d.camera.every(Number.isFinite))
      const lamps = e.gatherPools()
      assert.ok(lamps >= 1 && lamps <= 8)
      const air = e.nightAir()
      assert.ok(air > 300 && d.mesh.subarray(0, air * 6).every(Number.isFinite))
      assert.equal(s.exhausted, false)
    }
  }
})
