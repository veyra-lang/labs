#!/usr/bin/env node
// One command line for people and coding agents. Every command takes
// --json, prints one object and exits with 1 when something failed.
import { mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { describe, explain, size } from './report.mjs'

const text = { type: 'string' },
  flag = { type: 'boolean' }
const source = { replay: text, bot: text, random: flag, seed: text, ticks: text }
const picture = { size: text, out: text, browser: text, 'no-ui': flag }
const commands = {
  new: {
    use: 'new <folder> [--template 2d|3d] [--name "My game"]',
    about: 'Create a game that runs at once',
    options: { template: text, name: text },
  },
  run: {
    use: 'run [folder] [--port 4173] [--open]',
    about: 'Play it. Rebuild and reload after each save',
    options: { port: text, open: flag },
  },
  playtest: {
    use: 'playtest [folder] [--replay FILE | --bot FILE | --random] [--seed N] [--runs N] [--ticks N]\n                [--expect won|lost|running] [--trace N] [--save FILE]',
    about: 'Play without a screen and report the result',
    options: { ...source, runs: text, expect: text, trace: text, save: text },
  },
  shot: {
    use: 'shot [folder] [--at 60,240] [--size 1280x720] [--out shots] [--no-ui]',
    about: 'Save PNG pictures at exact ticks',
    options: { ...source, ...picture, at: text },
  },
  record: {
    use: 'record [folder] [--from N] [--to N] [--fps 60] [--size 1280x720] [--out clips/run.mp4]\n                [--frames] [--no-ui]',
    about: 'Film a run. Smooth on any machine',
    options: { ...source, ...picture, from: text, to: text, fps: text, frames: flag },
  },
  verify: {
    use: 'verify [folder] [--update]',
    about: 'Run rule tests, test/, replays and the size check',
    options: { update: flag },
  },
  build: {
    use: 'build [folder] [--out dist/index.html]',
    about: 'Write one offline HTML file',
    options: { out: text },
  },
}
const help = () =>
  'veyra-engine <command> [folder] [options]\n\n' +
  Object.values(commands)
    .map(c => '  ' + c.use + '\n                ' + c.about)
    .join('\n') +
  '\n\nplaytest, shot and record use --replay FILE, bot.mjs with --seed N, or --random.' +
  '\nAdd --json to any command for one JSON object. Exit code 0 means success,' +
  '\n1 a failed game or check, 2 a wrong command.\n'
class Usage extends Error {}
function number(value, name, min, max) {
  if (value === undefined) return undefined
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max)
    throw new Usage('Use a whole number from ' + min + ' to ' + max + ' for --' + name + '.')
  return Number(value)
}

const args = process.argv.slice(2)
const json = args.includes('--json')
const print = (value, line) => console.log(json ? JSON.stringify(value) : line)
async function main() {
  const [name] = args.filter(a => a !== '--json')
  if (name === '--version' || name === 'version') {
    const { version } = JSON.parse(read(new URL('../package.json', import.meta.url), 'utf8'))
    return print({ version }, version)
  }
  if (!name || name === 'help' || name === '--help' || name === '-h') return console.log(help())
  const command = Object.hasOwn(commands, name) && commands[name]
  if (!command) throw new Usage('Unknown command ' + name + '.')
  let parsed
  try {
    parsed = parseArgs({
      args: args.filter((a, i) => i !== args.indexOf(name)),
      options: { ...command.options, json: flag, help: { type: 'boolean', short: 'h' } },
      allowPositionals: true,
    })
  } catch (error) {
    throw new Usage(error.message)
  }
  const { values: o, positionals } = parsed
  if (o.help) return console.log('veyra-engine ' + command.use + '\n\n' + command.about + '.')
  if (positionals.length > 1) throw new Usage('Give one folder.')
  const folder = positionals[0] ?? '.'
  const player = {
    replay: o.replay,
    bot: o.bot,
    random: o.random,
    seed: number(o.seed, 'seed', 0, 2147483647) ?? 1,
    ticks: number(o.ticks, 'ticks', 1, 36000),
  }
  const stage = { size: o.size, out: o.out, browser: o.browser, ui: !o['no-ui'] }

  if (name === 'new') {
    if (!positionals.length) throw new Usage('Name the new folder.')
    const { createGame } = await import('./create.mjs')
    const made = await createGame(folder, { template: o.template, name: o.name })
    return print(
      made,
      'Created ' +
        made.name +
        ' in ' +
        made.directory +
        ' (' +
        made.seconds +
        ' s)\n\n' +
        '  cd ' +
        folder +
        '\n  npm start            play it, edit rules.vey and save\n' +
        '  npm test             rules, tests, replays and size\n  AGENTS.md            the loop for a coding agent',
    )
  }
  if (name === 'run') return run(folder, o)
  if (name === 'playtest') return playtest(folder, o, player)
  if (name === 'shot') {
    const at = o.at?.split(',').map(t => number(t.trim(), 'at', 0, 36000))
    const { takeShots } = await import('./film.mjs')
    const made = await takeShots(folder, { ...player, ...stage, at })
    print(made, [...made.files.map(f => f.file + '  ' + f.outcome), ...made.problems].join('\n'))
    if (!made.ok) process.exitCode = 1
    return
  }
  if (name === 'record') {
    const { recordFilm } = await import('./film.mjs')
    const live = !json && process.stderr.isTTY
    const made = await recordFilm(folder, {
      ...player,
      ...stage,
      from: number(o.from, 'from', 0, 36000),
      to: number(o.to, 'to', 1, 40000),
      fps: number(o.fps, 'fps', 1, 240),
      frames: o.frames,
      progress: (n, all) => live && process.stderr.write('\r' + n + ' / ' + all + ' frames '),
    })
    if (live) process.stderr.write('\r')
    print(
      made,
      [
        made.file + '  ' + made.frames + ' frames at ' + made.fps + ' fps, ' + made.outcome,
        made.note,
        ...made.problems,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    if (!made.ok) process.exitCode = 1
    return
  }
  if (name === 'verify') {
    const { verifyGame, verifyText } = await import('./verify.mjs')
    const report = await verifyGame(folder, { update: o.update })
    print(report, verifyText(report))
    if (!report.ok) process.exitCode = 1
    return
  }
  const { bundleGame } = await import('./bundle.mjs')
  const made = await bundleGame(folder)
  const out = resolve(made.game.dir, o.out ?? 'dist/index.html')
  mkdirSync(dirname(out), { recursive: true })
  write(out, made.html)
  print(
    { ok: true, file: out, ms: made.ms, size: made.size },
    out + '  ' + size(made.size.html) + ' (' + size(made.size.gzip) + ' gzipped)',
  )
}

async function run(folder, o) {
  const { loadProject } = await import('./project.mjs')
  const { serveGame } = await import('./serve.mjs')
  loadProject(folder)
  const server = await serveGame(folder, {
    port: number(o.port, 'port', 0, 65535),
    log: e =>
      print(
        e,
        e.event === 'replay'
          ? 'Saved ' + e.file + ' (' + e.ticks + ' ticks, ' + e.outcome + ')'
          : e.ok
            ? 'Built in ' + e.ms + ' ms'
            : explain(e.error),
      ),
  })
  print(
    { event: 'ready', url: server.url },
    server.url + '\nSave a file to reload. F9 in the page saves a replay. Stop with Ctrl+C.',
  )
  if (o.open) {
    const { spawn } = await import('node:child_process')
    const [tool, ...rest] =
      process.platform === 'darwin'
        ? ['open']
        : process.platform === 'win32'
          ? ['cmd', '/c', 'start', '']
          : ['xdg-open']
    spawn(tool, [...rest, server.url], { detached: true, stdio: 'ignore' })
      .on('error', () => {})
      .unref()
  }
  const stop = () => server.close().then(() => process.exit(0))
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}

async function playtest(folder, o, options) {
  const { loadProject, compileGame, inside, ProjectError } = await import('./project.mjs')
  const { compareReplay, drive, replayText, selectPlayer, toReplay } = await import('./play.mjs')
  const { Simulation } = await import('../app/simulation.mjs')
  if (o.expect && !['won', 'lost', 'running'].includes(o.expect))
    throw new Usage('Use won, lost or running for --expect.')
  const count = number(o.runs, 'runs', 1, 1000) ?? 1
  const game = loadProject(folder)
  const module = new WebAssembly.Module(compileGame(game).bytes)
  const player = await selectPlayer(game, options)
  if (count > 1 && (player.replay || o.save))
    throw new Usage('Use --runs with a bot, without --replay and --save.')
  const ticks = options.ticks ?? player.ticks
  const runs = []
  for (let i = 0; i < count; i++) {
    const seed = (player.seed ?? 0) + i
    const sim = new Simulation(game.project, module, { fuel: game.fuel })
    const result = drive(game, sim, player.open(sim, seed), {
      ticks,
      trace: number(o.trace, 'trace', 1, 36000),
    })
    let ok = !result.error && (!o.expect || result.outcome === o.expect)
    let changes
    // A cut or different length never counts as a match.
    if (player.replay && !options.ticks) {
      const match = compareReplay(player.replay, result)
      ok &&= match.ok
      changes = match.changes
    }
    runs.push({
      ok,
      ...(player.replay ? { expected: player.replay.hash, changes } : { seed }),
      ...result,
    })
  }
  if (o.save) {
    if (runs[0].error)
      throw new ProjectError('A run with an error is not saved. ' + runs[0].error.message)
    const file = inside(game.dir, o.save)
    mkdirSync(dirname(file), { recursive: true })
    write(file, replayText(toReplay(game, runs[0])))
  }
  const ok = runs.every(r => r.ok)
  const head = {
    ok,
    game: game.project.name,
    source: player.source,
    ...(o.save ? { saved: o.save } : {}),
  }
  if (count === 1) {
    const { tape, ok: _, ...run } = runs[0]
    print({ ...head, ...run }, playText(run, player, o))
  } else {
    const tally = {}
    for (const r of runs) tally[r.outcome] = (tally[r.outcome] ?? 0) + 1
    const rows = runs.map(({ seed, ok, outcome, ticks, hash, state, error }) => ({
      seed,
      ok,
      outcome,
      ticks,
      hash,
      state,
      ...(error ? { error } : {}),
    }))
    print(
      { ...head, runs: count, outcomes: tally, results: rows },
      rows
        .map(r => 'seed ' + r.seed + '  ' + r.outcome + ' at tick ' + r.ticks + '  ' + r.hash)
        .join('\n') +
        '\n' +
        Object.entries(tally)
          .map(([k, n]) => n + ' ' + k)
          .join(', '),
    )
  }
  if (!ok) process.exitCode = 1
}
function playText(run, player, o) {
  const lines = [
    run.outcome + ' at tick ' + run.ticks + ' (' + run.seconds + ' s)  ' + run.hash,
    ...Object.entries(run.metrics.values).map(
      ([id, r]) => '  ' + id.padEnd(16) + r.last + '  (' + r.min + ' to ' + r.max + ')',
    ),
    '  step ' + run.timing.mean + ' ms mean, ' + run.timing.p95 + ' ms p95',
  ]
  if (run.error) lines.push(run.error.message)
  if (player.replay && !o.ticks)
    lines.push(
      run.hash === run.expected
        ? 'Matches ' + player.source
        : 'Differs from ' +
            player.source +
            ', which ended with ' +
            run.expected +
            run.changes
              .map(c => '\n  ' + c.key + ' was ' + c.expected + ', now ' + c.actual)
              .join(''),
    )
  if (o.expect && run.outcome !== o.expect) lines.push('Expected ' + o.expect + '.')
  if (o.save) lines.push('Saved ' + o.save)
  return lines.join('\n')
}

try {
  await main()
} catch (error) {
  const wrong = error instanceof Usage
  if (json) console.log(JSON.stringify({ ok: false, error: describe(error) }))
  else console.error(explain(error) + (wrong ? '\n\n' + help() : ''))
  process.exitCode = wrong ? 2 : 1
}
