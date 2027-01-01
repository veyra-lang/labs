// Compare the native Quartz renderer with a direct build on every profiled
// sample. The two paths receive the very same frame, transform and options.
import './lib/studio-source.mjs'
import { cpus, release } from 'node:os'
import { createHash } from 'node:crypto'
import { readFileSync as bytes } from 'node:fs'
import { execFileSync as exec } from 'node:child_process'
import { writeFileSync as write, mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { strict as assert } from 'node:assert'
import { Game } from '../packages/engine/play/index.mjs'
import { templates } from '../web/studio/games/project.mjs'
import { parseProfile, middle } from '../web/benchmarks/profile.mjs'
const { desktopSources } = await import('../packages/studio/desktop/index.mjs')
if (process.platform !== 'darwin') throw Error('Use a Mac with command line developer tools.')
mkdirSync('.tmp', { recursive: true })
const folder = mkdtempSync(resolve('.tmp/paint-'))
const cc = process.env.CC || 'cc'
const records = []
const keep = process.argv.includes('--keep')
const timed = process.argv.includes('--timings')
try {
  for (const id of ['tidepost', 'prism', 'sparks']) {
    const dir = join(folder, id)
    const game = new Game(templates[id].create())
    for (const word of templates[id].run()) if (!game.step(word)) break
    const tape = game.replay()
    game.dispose()
    assert(tape.state.won, id)
    desktopSources(tape, dir)
    const run = (bin, args) =>
      exec(bin, args, {
        cwd: dir,
        encoding: 'utf8',
        timeout: 120000,
        stdio: ['ignore', 'pipe', 'inherit'],
      })
    const base = ['-std=c11', '-O3', '-ffp-contract=off', '-fobjc-arc', '-I.']
    const frameworks = [
      '-framework',
      'AppKit',
      '-framework',
      'CoreGraphics',
      '-framework',
      'CoreText',
      '-framework',
      'ImageIO',
      '-framework',
      'QuartzCore',
      '-framework',
      'AudioToolbox',
    ]
    run(cc, ['-std=c11', '-O3', '-ffp-contract=off', '-c', 'game.c', 'board.c'])
    run(cc, [...base, '-c', 'drawing.m', '-o', 'cached.o'])
    const symbols = [
      'VGMetadata',
      'VGTitle',
      'VGLabel',
      'VGRender',
      'VGSetReducedMotion',
      'VGSnapshot',
      'VGRenderCacheBytes',
    ].map(s => '-D' + s + '=VGDirect' + s.slice(2))
    run(cc, [...base, '-DVG_DIRECT', ...symbols, '-c', 'drawing.m', '-o', 'direct.o'])
    run(cc, [
      ...base,
      resolve('tools/lib/paint-compare.m'),
      'game.o',
      'board.o',
      'cached.o',
      'direct.o',
      ...frameworks,
      '-o',
      'compare',
    ])
    const pixels = JSON.parse(run('./compare', []))
    console.log(id, pixels)
    assert(pixels.frames >= 100 && pixels.channels > 0)
    // Evaluate premultiplied components on an 8-bit scale. Reordering
    // antialiased edge blends can round a few channels differently.
    assert(pixels.peak <= 4, id + ' changed a component by more than four levels')
    assert(pixels.gt2 / pixels.channels < 0.00002, id + ' affected too many edges')
    assert(pixels.sum / pixels.channels < 0.01, id + ' shifted the scene colours')
    const record = {
      id,
      pixels,
      width: tape.project.width,
      height: tape.project.height,
      end: tape.state.tick,
      commands: createHash('sha256').update(JSON.stringify(tape.commands)).digest('hex'),
    }
    records.push(record)
    if (!timed) continue
    for (const mode of ['cached', 'direct']) {
      const flags = mode === 'cached' ? ['cached.o'] : ['-DVG_DIRECT', 'drawing.m']
      run(cc, [
        ...base,
        'player.m',
        'audio.m',
        'game.o',
        'board.o',
        ...flags,
        ...frameworks,
        '-o',
        mode,
      ])
    }
    record.direct = []
    record.cached = []
    const rounds = 5
    for (let i = 0; i < rounds; i++) {
      for (const mode of i % 2 ? ['cached', 'direct'] : ['direct', 'cached']) {
        const r = parseProfile(JSON.parse(run('./' + mode, ['--profile'])))
        assert.deepEqual(r.state, tape.state)
        if (mode === 'direct') assert.equal(r.storage.drawingCache, 0)
        else assert(r.storage.drawingCache > 0)
        if (i) assert.deepEqual(r.storage, record[mode][0].storage)
        record[mode].push({ storage: r.storage, draw: r.samples.map(s => s.drawMs) })
      }
    }
    for (const mode of ['direct', 'cached']) {
      const values = record[mode][0].draw.map((_, i) =>
        middle(record[mode].map(row => row.draw[i])),
      )
      console.log(id, mode, 'median draw', middle(values).toFixed(4), 'ms', record[mode][0].storage)
    }
  }
  if (timed)
    write(
      join(folder, 'timings.json'),
      JSON.stringify(
        {
          when: new Date().toISOString(),
          os: release(),
          cpu: cpus()[0].model,
          drawing: createHash('sha256')
            .update(bytes('packages/studio/desktop/drawing.m'))
            .digest('hex'),
          cc: exec(cc, ['--version'], { encoding: 'utf8' }).split('\n')[0],
          games: records,
        },
        null,
        2,
      ) + '\n',
    )
} finally {
  if (keep || timed) console.log(folder)
  else rmSync(folder, { recursive: true, force: true })
}
