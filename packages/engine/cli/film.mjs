// Pictures of a running game. The page never sees the wall clock. Each
// frame sets the simulation to an exact time, draws, then takes a picture.
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import {
  accessSync,
  constants,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync as write,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Simulation } from '../app/simulation.mjs'
import { bundleGame } from './bundle.mjs'
import { drive, selectPlayer } from './play.mjs'
import { loadProject, ProjectError } from './project.mjs'

const runs = path => {
  try {
    accessSync(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}
function onPath(names) {
  for (const dir of (process.env.PATH ?? '').split(delimiter))
    for (const name of names) if (dir && runs(join(dir, name))) return join(dir, name)
}
function downloaded() {
  const roots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    join(homedir(), '.cache/ms-playwright'),
    join(homedir(), 'Library/Caches/ms-playwright'),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'ms-playwright'),
    '/opt/pw-browsers',
  ]
  const inner = [
    'chrome-linux64/chrome',
    'chrome-linux/chrome',
    'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
    'chrome-win64/chrome.exe',
    'chrome-win/chrome.exe',
  ]
  for (const root of roots) {
    if (!root || !existsSync(root)) continue
    if (runs(join(root, 'chromium')) && process.platform !== 'win32') {
      const direct = join(root, 'chromium')
      if (!readdirSafe(direct)) return direct
    }
    const found = readdirSync(root)
      .filter(name => /^chromium-\d+$/.test(name))
      .sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)))
    for (const name of found)
      for (const path of inner) if (runs(join(root, name, path))) return join(root, name, path)
  }
}
function readdirSafe(path) {
  try {
    return readdirSync(path)
  } catch {
    return null
  }
}
/** Find a Chromium that is already on this computer. Never downloads one. */
export function findBrowser(choice = process.env.VEYRA_BROWSER) {
  if (choice) {
    if (runs(choice)) return choice
    throw new ProjectError('No browser at ' + choice + '.')
  }
  const found =
    downloaded() ??
    [
      process.env.CHROME_PATH,
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    ].find(path => path && runs(path)) ??
    onPath(['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable'])
  if (found) return found
  throw new ProjectError('No Chromium browser found. Pictures and films need one.', {
    hint: 'Install Chrome or run npx playwright-core install chromium. Pass --browser PATH or set VEYRA_BROWSER to use a specific one.',
  })
}

export async function openStage(game, { width, height, ui = true, browser: choice }) {
  const executablePath = findBrowser(choice)
  let chromium
  try {
    ;({ chromium } = await import('playwright-core'))
  } catch {
    throw new ProjectError('This command needs playwright-core.', {
      hint: 'Run npm install --save-dev playwright-core in the game folder or the engine checkout.',
    })
  }
  const { html } = await bundleGame(game, { minify: false })
  const folder = mkdtempSync(join(tmpdir(), 'veyra-stage-'))
  const file = join(folder, 'index.html')
  write(file, html)
  const problems = []
  let browser
  const close = async () => {
    await browser?.close()
    rmSync(folder, { recursive: true, force: true })
  }
  try {
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--mute-audio'],
    })
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
    page.on('pageerror', e => problems.push(e.message))
    page.on('console', m => m.type() === 'error' && problems.push(m.text()))
    await page.addInitScript(o => (globalThis.veyraCapture = o), { ui })
    await page.goto(pathToFileURL(file).href)
    const ready = await page.evaluate(() => typeof globalThis.veyraGame?.seek === 'function')
    if (!ready)
      throw new ProjectError(
        'The page did not start. ' + (problems[0] ?? 'Call startGame in main.mjs.'),
      )
    const session = await page.context().newCDPSession(page)
    return {
      page,
      problems,
      close,
      async load(tape) {
        await page.evaluate(t => {
          globalThis.veyraTape = t
        }, Array.from(tape))
      },
      async frame(ticks, fast = false) {
        const at = await page.evaluate(
          t =>
            new Promise((done, fail) => {
              try {
                const result = globalThis.veyraGame.seek(t, globalThis.veyraTape)
                requestAnimationFrame(() => done(result))
              } catch (error) {
                fail(error)
              }
            }),
          ticks,
        )
        // A film takes thousands of pictures. A light PNG saves a third of
        // the time, the pixels are the same.
        const { data } = await session.send('Page.captureScreenshot', {
          format: 'png',
          optimizeForSpeed: fast,
          // Chrome on macOS keeps its window at least 500 pixels wide.
          clip: { x: 0, y: 0, width, height, scale: 1 },
        })
        return { ...at, png: Buffer.from(data, 'base64') }
      },
    }
  } catch (error) {
    await close()
    throw error
  }
}

// The tape is made in Node, then the page replays it. Equal hashes at the
// end prove that the film shows the same run.
async function prepare(folder, options) {
  const game = loadProject(folder)
  const player = await selectPlayer(game, options)
  const bundle = await bundleGame(game, { minify: false })
  const sim = new Simulation(game.project, bundle.wasm, { fuel: game.fuel })
  const ticks = Math.min(options.ticks ?? player.ticks, 36000)
  const run = drive(game, sim, player.open(sim), { ticks })
  if (run.error)
    throw new ProjectError('The run stopped at tick ' + run.error.tick + '. ' + run.error.message)
  return { game, player, run }
}
function dimensions(text = '1280x720') {
  const match = /^(\d{2,4})x(\d{2,4})$/.exec(text)
  if (!match) throw new ProjectError('Write the size as 1280x720.')
  return { width: Number(match[1]), height: Number(match[2]) }
}
function checked(run, frame) {
  if (frame.tick === run.ticks && frame.hash !== run.hash)
    throw new ProjectError(
      'The page and the headless run disagree at tick ' +
        run.ticks +
        '. ' +
        frame.hash +
        ' is not ' +
        run.hash +
        '.',
    )
}

/** Save PNG pictures at exact ticks. */
export async function takeShots(folder, options = {}) {
  const { game, player, run } = await prepare(folder, options)
  const size = dimensions(options.size)
  const at = (options.at ?? [Math.round(run.ticks / 2)]).map(t => Math.min(t, run.ticks))
  const out = resolve(game.dir, options.out ?? 'shots')
  const stage = await openStage(game, { ...size, ui: options.ui, browser: options.browser })
  try {
    await stage.load(run.tape)
    mkdirSync(out, { recursive: true })
    const files = []
    for (const tick of [...new Set(at)].sort((a, b) => a - b)) {
      const frame = await stage.frame(tick)
      checked(run, frame)
      const file = join(out, 'tick-' + String(tick).padStart(5, '0') + '.png')
      write(file, frame.png)
      files.push({ file, tick: frame.tick, outcome: frame.outcome, hash: frame.hash })
    }
    return {
      ok: !stage.problems.length,
      source: player.source,
      ...size,
      files,
      problems: stage.problems,
    }
  } finally {
    await stage.close()
  }
}

export function findEncoder() {
  for (const codec of [
    ['libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p'],
    ['mpeg4', '-q:v', '3', '-pix_fmt', 'yuv420p'],
  ]) {
    const probe = spawnSync('ffmpeg', ['-hide_banner', '-h', 'encoder=' + codec[0]], {
      encoding: 'utf8',
    })
    if (probe.error) return null
    if (probe.status === 0 && /^Encoder /m.test(probe.stdout)) return codec
  }
  return null
}
/** Film a run. Needs ffmpeg for an mp4, otherwise keeps numbered pictures. */
export async function recordFilm(folder, options = {}) {
  const { game, player, run } = await prepare(folder, options)
  const size = dimensions(options.size)
  if (size.width % 2 || size.height % 2)
    throw new ProjectError('Use an even width and height for a film.')
  const { hz } = game.project
  const fps = options.fps ?? 60
  if (!Number.isInteger(fps) || fps < 1 || fps > 240)
    throw new ProjectError('Use 1 to 240 for --fps.')
  const from = Math.min(options.from ?? 0, run.ticks)
  const hold = Math.round((options.hold ?? 1) * hz)
  const to = options.to ?? run.ticks + (run.outcome === 'running' ? 0 : hold)
  if (to <= from) throw new ProjectError('Choose --to after --from.')
  const count = Math.max(1, Math.round(((to - from) / hz) * fps))
  const encoder = options.frames ? null : findEncoder()
  const target = resolve(game.dir, options.out ?? (encoder ? 'clips/run.mp4' : 'clips/run'))
  const start = performance.now()
  const stage = await openStage(game, { ...size, ui: options.ui, browser: options.browser })
  let ffmpeg, closed
  try {
    await stage.load(run.tape)
    mkdirSync(encoder ? dirname(target) : target, { recursive: true })
    let log = ''
    if (encoder) {
      ffmpeg = spawn(
        'ffmpeg',
        [
          '-y',
          '-hide_banner',
          '-loglevel',
          'error',
          '-f',
          'image2pipe',
          '-framerate',
          String(fps),
          '-c:v',
          'png',
          '-i',
          '-',
          '-threads',
          '2',
          '-c:v',
          ...encoder,
          '-movflags',
          '+faststart',
          target,
        ],
        { stdio: ['pipe', 'ignore', 'pipe'] },
      )
      ffmpeg.stderr.on('data', part => (log += part))
      ffmpeg.stdin.on('error', () => {})
      closed = once(ffmpeg, 'close')
    }
    let last
    for (let i = 0; i < count; i++) {
      last = await stage.frame(from + (i * hz) / fps, true)
      checked(run, last)
      if (encoder) {
        if (ffmpeg.exitCode !== null) break
        if (!ffmpeg.stdin.write(last.png)) await Promise.race([once(ffmpeg.stdin, 'drain'), closed])
      } else write(join(target, String(i + 1).padStart(5, '0') + '.png'), last.png)
      options.progress?.(i + 1, count)
    }
    if (encoder) {
      ffmpeg.stdin.end()
      const [code] = await closed
      if (code !== 0) throw new ProjectError('ffmpeg could not write the film. ' + log.trim())
    }
    return {
      ok: !stage.problems.length,
      source: player.source,
      file: target,
      kind: encoder ? 'mp4' : 'frames',
      ...(encoder ? {} : { note: 'ffmpeg was not used. The folder holds numbered PNG frames.' }),
      ...size,
      fps,
      frames: count,
      from,
      to,
      outcome: last.outcome,
      hash: last.hash,
      seconds: Number(((performance.now() - start) / 1000).toFixed(1)),
      problems: stage.problems,
    }
  } finally {
    if (ffmpeg && ffmpeg.exitCode === null) ffmpeg.kill()
    await stage.close()
  }
}
