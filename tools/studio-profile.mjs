// Build and record the six shipped games. Keep asset generation, setup,
// visual checks and the timed pass in separate commands.
import './lib/studio-source.mjs'
import { execFileSync as exec, spawnSync } from 'node:child_process'
import { cpus, release } from 'node:os'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  writeFileSync as write,
  copyFileSync as copy,
  readdirSync as ls,
  rmSync,
} from 'node:fs'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { templates } from '../web/studio/games/project.mjs'
import { courses } from '../web/studio/courses.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { Game } from '../packages/engine/play/index.mjs'
import { sampleScene } from '../packages/engine/templates.mjs'
import { expandInputs } from '../packages/engine/scene.mjs'
import { version } from '../src/index.mjs'
import { parseProfile } from '../web/benchmarks/profile.mjs'
const { buildDesktop } = await import('../packages/studio/desktop/index.mjs')
const [mode, folder, ffmpeg = 'ffmpeg'] = process.argv.slice(2)
if (!['build', 'film', 'record'].includes(mode) || !folder || ffmpeg.startsWith('-'))
  throw Error('Use node tools/studio-profile.mjs build|film|record DIR [ffmpeg]')
const output = resolve(folder)
const root = fileURLToPath(new URL('../', import.meta.url))
const media = join(root, 'web/static/assets/frames')
const controls = {
  orchard: 'Orchard run',
  tidepost: 'Tidepost',
  prism: 'Prism Foundry',
  midnight: 'Night ferry',
  crossing: 'Signal crossing',
  sparks: 'Five sparks',
}
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const run = (file, args) =>
  exec(file, args, { timeout: 180000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
const json = (name, data) => write(name, JSON.stringify(data, null, 2) + '\n')
function makeReplay(id) {
  const board = templates[id]
  const game = board ? new Game(board.create()) : new Stage(sampleScene(id))
  for (const n of board ? board.run() : expandInputs(courses[id])) if (!game.step(n)) break
  const tape = game.replay()
  game.dispose()
  assert(tape.state.won, id)
  return tape
}
if (mode === 'build') {
  mkdirSync(output)
  mkdirSync(join(output, 'Replays'))
  copy(join(root, 'LICENSE'), join(output, 'LICENSE.txt'))
  write(
    join(output, 'Readme.txt'),
    [
      'Veyra Studio · Six games for macOS',
      '',
      'Open any app on this Mac to play. No npm installation is required.',
      'Press Play or a movement key. Escape pauses. Option-R restarts.',
      'The screen-shaped button plays the original attempt. Drag the timeline to rewind.',
      'Use your own controls to take over and replace the rest of the run.',
      'Command-S saves the inputs. Open them with the same project in Studio.',
      '',
      'The Replays directory contains the complete game and input for each app.',
      'Open its JSON file in one of these editors to change the rules.',
      '',
      'https://veyra-lang.github.io/veyra/studio/ for orchard, midnight and crossing',
      'https://veyra-lang.github.io/veyra/studio/play.html for tidepost, prism and sparks',
      '',
      'These apps were built for local use on Apple Silicon. They are not notarised.',
      'The engine is distributed under MITNC. Read LICENSE.txt before redistribution.',
      '',
      ...Object.entries(controls).map(([id, name]) => name + ' · Replays/' + id + '.json'),
    ].join('\n') + '\n',
  )
}
if (mode === 'film') mkdirSync(media, { recursive: true })
const report = {
  version,
  when: new Date().toISOString(),
  os: 'macOS ' + process.arch + ' · Darwin ' + release(),
  cpu: cpus()[0].model,
  rounds: 5,
  games: [],
}
for (const [id, title] of Object.entries(controls)) {
  const replay = join(output, 'Replays', id + '.json')
  const bundle = join(output, title + '.app'),
    file = join(bundle, 'Contents/MacOS/Game')
  const film = join(media, id + '.mp4')
  if (mode === 'build') {
    const tape = makeReplay(id)
    json(replay, tape)
    const result = buildDesktop(tape, bundle)
    assert.equal(result.binary, file)
    const test = JSON.parse(run(file, ['--verify']))
    assert.deepEqual(test.state, tape.state)
    run('plutil', ['-lint', join(bundle, 'Contents/Info.plist')])
    console.log(id, result.bytes, 'bytes', test.state.tick, 'ticks, verified')
  } else if (mode === 'film') {
    const tape = JSON.parse(read(replay))
    const path = mkdtempSync(join(root, '.tmp/film-'))
    const frames = join(path, 'png')
    const clip = join(path, 'frames.mp4')
    try {
      run(file, ['--frames', frames])
      const files = ls(frames).sort()
      const stride = Math.ceil(tape.state.tick / 180)
      assert.equal(files.length, Math.ceil(tape.state.tick / stride))
      for (const [i, name] of files.entries()) {
        const tick = Math.min((i + 1) * stride, tape.state.tick)
        assert.equal(name, String(tick).padStart(6, '0') + '.png')
        const bytes = read(join(frames, name))
        assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
      }
      run(ffmpeg, [
        '-hide_banner',
        '-v',
        'error',
        '-framerate',
        '30',
        '-pattern_type',
        'glob',
        '-i',
        join(frames, '*.png'),
        '-an',
        '-map_metadata',
        '-1',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-preset',
        'fast',
        '-crf',
        '17',
        '-g',
        '6',
        '-bf',
        '0',
        '-movflags',
        '+faststart',
        clip,
      ])
      const decoded = run(ffmpeg, [
        '-v',
        'error',
        '-i',
        clip,
        '-map',
        '0:v:0',
        '-f',
        'framemd5',
        '-',
      ])
      assert.equal(decoded.split('\n').filter(line => /^\d+,/.test(line)).length, files.length)
      const audio = spawnSync(
        ffmpeg,
        ['-hide_banner', '-v', 'error', '-i', clip, '-map', '0:a', '-f', 'null', '-'],
        { encoding: 'utf8' },
      )
      assert.notEqual(audio.status, 0)
      assert.match(audio.stderr, /matches no streams/i)
      copy(clip, film)
      console.log(id, files.length, 'native frames, no audio', read(film).length, 'bytes')
    } finally {
      rmSync(path, { recursive: true, force: true })
    }
  } else {
    const tape = JSON.parse(read(replay))
    const current = makeReplay(id)
    assert.deepEqual(current, tape)
    const data = {
      id,
      title,
      binary: sha(read(file)),
      commands: sha(JSON.stringify(tape.commands)),
      film: sha(read(film)),
      runs: [],
    }
    for (let i = 0; i < report.rounds; i++) {
      const profile = parseProfile(JSON.parse(run(file, ['--profile'])))
      assert.deepEqual(profile.state, tape.state)
      assert.equal(profile.samples.at(-1).tick, tape.state.tick)
      data.runs.push(profile)
    }
    report.games.push(data)
    console.log(id, report.rounds, 'verified runs', data.runs[0].samples.length, 'samples each')
  }
}
if (mode === 'record') json(join(root, 'results/game-frames.json'), report)
