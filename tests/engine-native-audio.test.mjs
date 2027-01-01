import '../tools/ports-source.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, readFileSync as read } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Stage, expandInputs } from '../packages/engine/index.mjs'
import { Game, expandCommands } from '../packages/engine/play/index.mjs'
import { example } from '../tools/ports-fixtures.mjs'
import {
  connectAudio,
  renderPCM,
  sampleAt,
  sampleRate,
  stageSounds,
} from '../packages/engine/audio.mjs'

const mac = {
  skip: process.platform === 'darwin' ? false : 'The macOS host requires AudioToolbox.',
}
const { desktopSources } = await import('../packages/studio/desktop/index.mjs')

for (const id of ['orchard', 'sparks']) {
  test(id + ' native offline sound matches every event sample without a device', mac, async t => {
    const folder = mkdtempSync(join(tmpdir(), 'veyra-audio-'))
    t.after(() => rmSync(folder, { force: true, recursive: true }))
    const tape = example(id)
    const p = tape.scene ?? tape.project
    p.sounds = tape.scene
      ? stageSounds
      : {
          volume: 0.72,
          stereo: 0.91,
          distance: 177.5,
          cues: Object.fromEntries(
            p.events.map((v, i) => [v.id, { effect: i % 2 ? 'click' : 'spark', volume: 0.83 }]),
          ),
        }
    const scene = tape.scene ? new Stage(p) : new Game(p)
    t.after(() => scene.dispose())
    const cues = []
    const audio = connectAudio(scene, { output: { play: c => cues.push(c) } })
    await audio.resume()
    for (const word of (tape.scene ? expandInputs : expandCommands)(tape.commands)) scene.step(word)
    assert.deepEqual(scene.state, tape.state)
    const dir = join(folder, 'player')
    desktopSources(tape, dir)
    const options = { cwd: dir, timeout: 120000, encoding: 'utf8' }
    execFileSync('make', ['-s', 'game'], options)
    const binary = join(dir, 'game')
    const report = JSON.parse(execFileSync(binary, ['--audio', 'sound.wav'], options))
    const frames = sampleAt(tape.state.tick, scene.loop.hz) + sampleRate
    assert.deepEqual(report, {
      tick: tape.state.tick,
      rate: sampleRate,
      frames,
      events: cues.length,
    })
    const bytes = read(join(dir, 'sound.wav'))
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
    assert.equal(bytes.toString('ascii', 8, 16), 'WAVEfmt ')
    assert.equal(bytes.readUInt16LE(22), 2)
    assert.equal(bytes.readUInt32LE(24), sampleRate)
    assert.equal(bytes.readUInt16LE(34), 16)
    assert.equal(bytes.readUInt32LE(40), frames * 4)
    const expected = Buffer.from(renderPCM(cues, frames).buffer)
    assert.equal(
      Buffer.compare(bytes.subarray(44), expected),
      0,
      'Signed 16-bit stereo PCM differs',
    )
    assert.deepEqual(JSON.parse(execFileSync(binary, ['--verify'], options)).state, tape.state)
    assert.equal(spawnSync(binary, ['--audio', 'sound.wav'], options).status, 5)
    assert.ok(read(join(dir, 'sound.wav')).equals(bytes))
  })
}
