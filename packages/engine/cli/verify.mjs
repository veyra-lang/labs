// Everything a change must pass, in the order in which it fails fastest.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, writeFileSync as write } from 'node:fs'
import { join } from 'node:path'
import { instantiate } from '@veyra-lang/veyra'
import { Simulation } from '../app/simulation.mjs'
import { bundleGame } from './bundle.mjs'
import { compareReplay, drive, listReplays, readReplay, replayText, toReplay } from './play.mjs'
import { compileGame, loadProject } from './project.mjs'
import { describe, size } from './report.mjs'

/** Run each `test "..." {}` block of the rules in a fresh instance. */
export function testRules(game) {
  const artifact = compileGame(game, { tests: true, checked: true, fuel: game.fuel })
  const module = new WebAssembly.Module(artifact.bytes)
  let slow
  return artifact.manifest.tests
    .filter(t => game.paths.has(t.file) || t.file === undefined)
    .map(t => {
      const row = { title: t.title, file: game.paths.get(t.file), line: t.line, ok: true }
      try {
        instantiate(module).call(t.name)
      } catch (first) {
        row.ok = false
        // The failing test runs once more with locations and values.
        slow ??= compileGame(game, { tests: true, checked: true, debug: true, fuel: game.fuel })
        try {
          instantiate(slow).call(t.name)
          row.error = describe(first)
        } catch (error) {
          row.error = describe(error)
          if (error.locals && Object.keys(error.locals).length) row.error.locals = error.locals
        }
      }
      return row
    })
}
function testFiles(game) {
  const dir = join(game.dir, 'test')
  if (!existsSync(dir)) return null
  const files = readdirSync(dir)
    .filter(name => name.endsWith('.test.mjs'))
    .sort()
    .map(name => 'test/' + name)
  if (!files.length) return null
  const env = { ...process.env }
  // A parent test runner must not swallow the output of this one.
  delete env.NODE_TEST_CONTEXT
  const child = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], {
    cwd: game.dir,
    encoding: 'utf8',
    timeout: 120000,
    env,
  })
  const count = key =>
    Number(new RegExp('^# ' + key + ' (\\d+)$', 'm').exec(child.stdout)?.[1] ?? 0)
  const ok = child.status === 0
  return {
    ok,
    files,
    passed: count('pass'),
    failed: count('fail'),
    ...(ok ? {} : { output: (child.stdout + child.stderr).slice(-6000) }),
  }
}
export function verifyReplays(game, bytes, { update = false } = {}) {
  const module = new WebAssembly.Module(bytes)
  return listReplays(game).map(file => {
    try {
      const expected = readReplay(game, file)
      const once = () =>
        drive(
          game,
          new Simulation(game.project, module, { fuel: game.fuel }),
          i => expected.tape[i],
          {
            ticks: expected.tape.length,
          },
        )
      const run = once()
      const row = { file, ok: true, ticks: run.ticks, outcome: run.outcome, hash: run.hash }
      if (run.error) return { ...row, ok: false, error: run.error }
      if (once().hash !== run.hash)
        return { ...row, ok: false, error: { message: 'Two runs of the same buttons differ.' } }
      const result = compareReplay(expected, run)
      if (result.ok) return row
      if (update) {
        write(join(game.dir, file), replayText(toReplay(game, run)))
        return { ...row, updated: true, changes: result.changes }
      }
      return {
        ...row,
        ok: false,
        expected: expected.hash,
        changes: result.changes,
        error: {
          message: result.changes.length
            ? result.changes
                .slice(0, 6)
                .map(c => c.key + ' was ' + c.expected + ', now ' + c.actual)
                .join('. ') + '.'
            : 'The visible values match, but hidden state changed.',
          hint: 'Run veyra-engine verify --update if this change is intended.',
        },
      }
    } catch (error) {
      return { file, ok: false, error: describe(error) }
    }
  })
}

export async function verifyGame(folder, options = {}) {
  const start = performance.now()
  const game = loadProject(folder)
  const { bytes } = compileGame(game)
  const rules = testRules(game)
  const replays = verifyReplays(game, bytes, options)
  const tests = testFiles(game)
  const bundle = await bundleGame(game)
  const fits = bundle.size.html <= game.size
  return {
    ok: rules.every(t => t.ok) && replays.every(r => r.ok) && (tests?.ok ?? true) && fits,
    game: game.project.name,
    rules,
    tests,
    replays,
    size: { ok: fits, limit: game.size, ...bundle.size },
    seconds: Number(((performance.now() - start) / 1000).toFixed(2)),
  }
}
export function verifyText(report) {
  const mark = ok => (ok ? 'ok    ' : 'FAIL  ')
  const problem = row => (row.error ? '\n        ' + row.error.message : '')
  const lines = []
  for (const t of report.rules)
    lines.push(mark(t.ok) + t.title + (t.ok ? '' : ' (' + t.file + ':' + t.line + ')') + problem(t))
  if (report.tests) {
    const { ok, passed, failed, output } = report.tests
    lines.push(mark(ok) + 'test/ ' + passed + ' passed' + (failed ? ', ' + failed + ' failed' : ''))
    if (output) lines.push(output)
  }
  for (const r of report.replays)
    lines.push(
      mark(r.ok) +
        r.file +
        (r.hash ? '  ' + r.outcome + ' at tick ' + r.ticks + '  ' + r.hash : '') +
        (r.updated ? '  updated' : '') +
        problem(r),
    )
  if (!report.replays.length)
    lines.push('      No replays. Save one with veyra-engine playtest --save replays/win.json')
  const s = report.size
  lines.push(
    mark(s.ok) +
      'page ' +
      size(s.html) +
      ' (' +
      size(s.gzip) +
      ' gzipped), rules ' +
      size(s.rules) +
      ', limit ' +
      size(s.limit),
  )
  lines.push((report.ok ? 'Verified ' : 'Failed ') + report.game + ' in ' + report.seconds + ' s')
  return lines.join('\n')
}
