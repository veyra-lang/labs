import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Stage,
  scene,
  node,
  readScene,
  sceneSources,
  expandInputs,
} from '../packages/engine/index.mjs'
import { Game, readGame, expandCommands, gameSources } from '../packages/engine/play/index.mjs'
import { example } from '../tools/ports-fixtures.mjs'
import { Playback } from '../web/studio/playback.mjs'
import {
  effects,
  stageSounds,
  createAudio,
  connectAudio,
  renderPCM,
  sample,
  sampleAt,
  sampleRate,
  voiceLimit,
} from '../packages/engine/audio.mjs'

const projectFor = tape => tape.scene ?? tape.project
function withSound(tape) {
  const p = projectFor(tape)
  const sounds = tape.scene
    ? stageSounds
    : {
        cues: Object.fromEntries(p.events.map((e, i) => [e.id, effects[i % effects.length]])),
      }
  return { ...p, sounds }
}
for (const id of ['orchard', 'sparks']) {
  test(
    id + ' emits each committed cue once across catch-up, silent seeks, replay and a fresh branch',
    async t => {
      const tape = example(id)
      const Type = tape.scene ? Stage : Game
      const sources = tape.scene ? sceneSources : gameSources
      const commands = (tape.scene ? expandInputs : expandCommands)(tape.commands)
      const p = withSound(tape)
      assert.deepEqual(sources(p), sources(projectFor(tape)))
      const game = new Type(p)
      t.after(() => game.dispose())
      const cues = []
      let clears = 0,
        ended = 0
      const output = {
        play: cue => cues.push(cue),
        clear() {
          clears++
        },
        dispose() {
          ended++
        },
      }
      const track = connectAudio(game, { output })
      assert.equal(track.enabled, false)
      assert.equal(await track.resume(), true)
      assert.throws(() => connectAudio(game, { output: { play() {} } }), /already/)
      const hz = game.loop.hz
      const n = game.loop.advance(0.1, tick => commands[tick])
      assert.equal(n, hz / 10)
      for (let i = n; i < commands.length; i++) assert.equal(game.step(commands[i]), true)
      assert.deepEqual(game.state, tape.state)
      const first = [...cues]
      assert.ok(first.length > 1)
      assert.equal(new Set(first.map(c => c.serial)).size, first.length)
      assert.deepEqual(
        first.map(c => c.frame),
        first.map(c => Math.round((c.tick * 24000) / hz)),
      )
      assert.equal(game.stepRecorded(), false)
      const take = game.replay()
      const silent = Type.fromReplay(take)
      t.after(() => silent.dispose())
      assert.deepEqual(silent.state, game.state)
      const playback = new Playback()
      for (const tick of [29, 1, commands.length - 1, commands.length, 0]) playback.seek(game, tick)
      assert.equal(cues.length, first.length)
      assert.ok(clears >= 6)
      for (let i = 0; i < commands.length; i++) playback.advance(game, 0)
      assert.deepEqual(cues.slice(first.length), first)
      assert.deepEqual(game.replay(), take)
      const frameCount = sampleAt(commands.length, hz) + sampleRate
      assert.deepEqual(
        renderPCM(first, frameCount),
        renderPCM(cues.slice(first.length), frameCount),
      )
      game.seek(0)
      game.step(commands[0])
      assert.equal(game.loop.latest, 1)
      assert.deepEqual(cues.at(-1), first[0])
      const seen = cues.length
      track.pause()
      game.reset()
      game.step(commands[0])
      assert.equal(cues.length, seen)
      await track.resume()
      game.reset()
      game.step(commands[0])
      assert.equal(cues.length, seen + 1)
      assert.deepEqual(cues.at(-1), first[0])
      track.dispose()
      game.dispose()
      assert.equal(ended, 1)
      assert.equal(await track.resume(), false)
    },
  )
}

test('spatial gains use the current world origin, preserve separate simultaneous events and obey volume', async t => {
  const level = scene({
    sounds: {
      distance: 4,
      stereo: 1,
      volume: 0.5,
      cues: { COLLECTED: { effect: 'spark', volume: 0.5 } },
    },
    nodes: [
      node('player'),
      node('group', { transform: { rotationY: 90, scale: 2 } }),
      node('light', { id: 'left', parent: 'group', z: -2 }),
      node('light', { id: 'right', parent: 'group', z: 2 }),
    ],
    script: `fn onStart() {}
fn onStep() {
    send(COLLECTED, 2)
    send(COLLECTED, 3)
}
fn onEvent(event: int, object: int) {}`,
  })
  const game = new Stage(level)
  t.after(() => game.dispose())
  const cues = []
  const sound = createAudio(game.level, { output: { play: c => cues.push(c) } })
  t.after(() => sound.dispose())
  await sound.resume()
  sound.sync(game.vm)
  game.step()
  for (let i = 0; i < 10; i++) sound.step(game.vm)
  assert.deepEqual(
    cues.map(c => [c.left, c.right]),
    [
      [4096, 0],
      [0, 4096],
    ],
  )
  assert.equal(cues[0].frame, 200)
  const PCM = renderPCM([cues[0]], 2000)
  assert.ok(PCM.slice(0, 400).every(n => n === 0))
  assert.ok(PCM.some((n, k) => n !== 0 && !(k & 1)))
  assert.ok(PCM.every((n, k) => n === 0 || !(k & 1)))
  sound.volume = 0
  game.step()
  sound.step(game.vm)
  assert.equal(cues.length, 2)
  assert.throws(() => {
    sound.volume = 1.1
  })
  sound.volume = 1
  game.step()
  sound.step(game.vm)
  assert.equal(cues.length, 4)
  assert.equal(cues[2].left, 8192)
})

test('overflow uses the retained event ring, never stale history after a script edit or failed step', async t => {
  const level = scene({
    nodes: [node('player')],
    sounds: stageSounds,
    script: `fn onStart() {}
fn onStep() { repeat 40 { send(JUMPED, playerId) } }
fn onEvent(event: int, object: int) {}`,
  })
  const game = new Stage(level)
  t.after(() => game.dispose())
  const cues = []
  const track = connectAudio(game, { output: { play: c => cues.push(c) } })
  await track.resume()
  game.step()
  assert.deepEqual(
    cues.map(c => c.serial),
    Array.from({ length: 32 }, (_, i) => i + 8),
  )
  game.script(level.script.replace('repeat 40', 'assert tick < 3 repeat 40'))
  assert.equal(cues.length, 32)
  game.step()
  assert.equal(cues.length, 64)
  assert.throws(() => game.step())
  assert.equal(cues.length, 64)
  game.step()
  assert.equal(cues.length, 96)
  assert.equal(new Set(cues.map(c => c.serial)).size, 96)
})

test('a late audio activation cannot unmute a paused or disposed game', async t => {
  const game = new Stage(withSound(example('orchard')))
  t.after(() => game.dispose())
  let ready
  const emitted = []
  const sound = connectAudio(game, {
    output: {
      resume() {
        return new Promise(done => {
          ready = done
        })
      },
      play(cue) {
        emitted.push(cue)
      },
    },
  })
  const first = sound.resume()
  sound.pause()
  ready(true)
  assert.equal(await first, false)
  game.step()
  assert.deepEqual(emitted, [])
  const second = sound.resume()
  sound.dispose()
  ready(true)
  assert.equal(await second, false)
  const next = connectAudio(game, { output: { play: cue => emitted.push(cue) } })
  await next.resume()
  game.step(16)
  assert.deepEqual(
    emitted.map(c => c.event),
    ['JUMPED'],
  )
})

test('broken synchronous and asynchronous audio outputs cannot fail or change a game export', async t => {
  const tape = example('orchard')
  for (const broken of [
    {
      play() {
        throw Error('voice')
      },
    },
    { play: () => Promise.reject(Error('output')) },
    { resume: () => Promise.reject(Error('device')) },
    {
      clear() {
        throw Error('flush')
      },
    },
    {
      dispose() {
        throw Error('close')
      },
    },
  ]) {
    const game = new Stage(withSound(tape))
    t.after(() => game.dispose())
    const sound = connectAudio(game, { output: { play() {}, ...broken } })
    await sound.resume()
    for (const command of expandInputs(tape.commands)) game.step(command)
    await Promise.resolve()
    sound.dispose()
    assert.ok(sound.error instanceof Error)
    const recording = game.replay()
    assert.deepEqual(recording.state, tape.state)
    assert.deepEqual(recording.commands, tape.commands)
    assert.deepEqual(recording.scene.sounds, stageSounds)
    assert.deepEqual(sceneSources(game.level), sceneSources(tape.scene))
  }
})

test('sound data is closed and optional, and the bounded mono effects have a deterministic stereo mix', () => {
  const base = example('orchard').scene
  assert.ok(!('sounds' in readScene(base)))
  for (const sounds of [
    null,
    {},
    { cues: { Typo: 'click' } },
    { volume: NaN, cues: {} },
    { cues: { JUMPED: { effect: 'click', url: 'file' } } },
    { cues: { JUMPED: 'file.wav' } },
    { stereo: 1.1, cues: {} },
    { distance: 0, cues: {} },
    { cues: { JUMPED: { effect: 'click', volume: -1 } } },
  ])
    assert.throws(() => readScene({ ...base, sounds }))
  assert.throws(() =>
    readGame({ ...example('sparks').project, sounds: { cues: { unknown: 'land' } } }),
  )
  for (const id of effects) {
    const pcm = sample(id)
    assert.deepEqual(pcm, sample(id))
    assert.ok(pcm.length <= sampleRate * 0.4)
    assert.ok(pcm.some(n => Math.abs(n) > 1000))
    assert.ok(pcm.every(n => Math.abs(n) < 16384))
    assert.equal(pcm[0], 0)
    assert.equal(pcm.at(-1), 0)
  }
  const cue = { frame: 0, effect: 'land', left: 32768, right: 32768 }
  const group = Array(voiceLimit).fill(cue)
  assert.deepEqual(renderPCM([cue, ...group], 3000), renderPCM(group, 3000))
  assert.throws(() => renderPCM([{ ...cue, frame: 2 }, cue], 16))
  assert.equal(sampleAt(11, 37), 7135)
  assert.throws(() => sampleAt(5, 0))
  assert.throws(() => sampleAt(-2, 120))
})
