// Separate, local Veyra workload. The six-tool comparison in run.mjs
// deliberately uses identical JavaScript inputs for every tool.
import {
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  writeFileSync as write,
  rmSync,
} from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { load } from '../../src/index.mjs'
import { build, createBuilder } from '../../packages/build/index.mjs'
import { digest } from './cases.mjs'

const project = fileURLToPath(new URL('../../', import.meta.url))
const programs = ['traffic', 'current', 'radar']
const call = [[120, 731], [0.035], [42]]
const sources = programs.map(name => read(join(project, 'examples', name + '.vey'), 'utf8'))
const bursts = [7, 8].map(n => sources[0].replace('burst ? 7 : 0', 'burst ? ' + n + ' : 0'))
const overload = bursts.map(code => load(code).call('main', ...call[0]))
assert.notEqual(overload[0], overload[1])
const other = sources.slice(1).map((text, i) => load(text).call('main', ...call[i + 1]))
const html =
  '<!doctype html><html><head><title>Results</title></head><body><main></main><script type="module" src="./main.ts"></script></body></html>'
const script =
  programs.map(id => `import ${id} from './${id}.vey'`).join('\n') +
  `
import {revision} from './revision.ts'
export const answer = [${programs.map((id, i) => id + '.main(' + call[i].join(',') + ')').join(',')},revision]
`
function setup(root) {
  mkdirSync(root)
  for (const [index, name] of programs.entries()) write(join(root, name + '.vey'), sources[index])
  write(join(root, 'index.html'), html)
  write(join(root, 'main.ts'), script)
  write(join(root, 'revision.ts'), 'export const revision:number=0')
}
function median(values) {
  const sorted = values.toSorted((a, b) => a - b)
  return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2
}
export async function session(rounds = 12) {
  assert.ok(Number.isInteger(rounds) && rounds > 0 && rounds % 2 === 0)
  mkdirSync(join(project, '.tmp'), { recursive: true })
  const base = mkdtempSync(join(project, '.tmp', 'builder-session-'))
  let retained
  try {
    const rows = []
    const modes = ['oneShot', 'retained']
    for (const mode of modes) setup(join(base, mode))
    retained = createBuilder({ root: join(base, 'retained') })
    let serial = 0,
      edit = 0,
      revision = 0
    async function compare(kind, round) {
      if (kind === 'typescript') revision++
      if (kind === 'veyra') edit ^= 1
      const expected = [overload[edit], ...other, revision]
      let reference
      for (const mode of round % 2 ? modes.toReversed() : modes) {
        const root = join(base, mode)
        if (kind === 'typescript')
          write(join(root, 'revision.ts'), 'export const revision:number=' + revision)
        if (kind === 'veyra') write(join(root, 'traffic.vey'), bursts[edit])
        const fresh = mode === 'oneShot'
        const start = performance.now()
        const result = await (fresh ? build({ root }) : retained.rebuild())
        const ms = performance.now() - start
        const compiled = fresh || kind === 'prime' ? 3 : kind === 'veyra' ? 1 : 0
        assert.equal(result.veyra.compiled, compiled)
        assert.equal(result.veyra.reused, 3 - compiled)
        assert.equal(result.graph.modules, 6)
        const hashes = Object.fromEntries(
          result.files.map(file => [file, digest(read(join(result.outDir, file)))]),
        )
        reference ??= hashes
        assert.deepEqual(hashes, reference)
        const html = read(join(result.outDir, 'index.html'), 'utf8')
        const entry = html.match(/<script[^>]+src="\.\/([^"]+\.js)"/)[1]
        const output = await import(
          pathToFileURL(join(result.outDir, entry)).href + '?check=' + ++serial
        )
        assert.deepEqual(output.answer, expected)
        rows.push({ mode, kind, round, ms, hashes, expected, ...result.veyra })
      }
    }
    await compare('prime', 0)
    const changes = ['same', 'typescript', 'veyra']
    for (let i = 0; i < rounds; i++) for (const kind of changes) await compare(kind, i)
    const summary = changes.flatMap(kind =>
      modes.map(mode => {
        const values = rows.filter(row => row.kind === kind && row.mode === mode)
        const { compiled, reused } = values.at(-1)
        return {
          kind,
          mode,
          rounds,
          medianMs: +median(values.map(v => v.ms)).toFixed(3),
          compiled,
          reused,
        }
      }),
    )
    return { summary, rows }
  } finally {
    await retained?.close()
    rmSync(base, { recursive: true, force: true })
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = await session()
  if (process.argv.includes('--json')) console.log(JSON.stringify(result))
  else console.table(result.summary)
}
