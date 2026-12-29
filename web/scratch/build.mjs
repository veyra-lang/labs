import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { buildSync } from 'esbuild'
import { compile } from '../../src/index.mjs'
import { protect } from '../../tools/policy.mjs'
import { veyraCode } from '../lab/highlight.mjs'

const source = read('examples/targets.vey', 'utf8').split('\n\ntest')[0].trim()
// Trace at statement boundaries in the compiled program, without reading the
// caller's local region behind its back. One pass records all seven snapshots.
function trace(persistent) {
  const local = '    buffer hit: bool[4]\n'
  if (!source.includes(local)) throw Error('Refresh the target lesson')
  const declaration = persistent ? 'buffer hit: bool[4]\n' : ''
  const body = (persistent ? source.replace(local, '') : source)
    .replace('    for i in 0..shots.len {', '    record(0, score)\n    for i in 0..shots.len {')
    .replace('    }\n    return score', '        record(i + 1, score)\n    }\n    return score')
    .replaceAll(/record\((.*?), score\)/g, 'record($1, score, hit[0], hit[1], hit[2], hit[3])')
  const instrument = `
buffer rows: int[35]

fn record(step: int, points: int, a: bool, b: bool, c: bool, d: bool) {
    let i = step * 5
    rows[i] = points
    rows[i + 1] = int(a)
    rows[i + 2] = int(b)
    rows[i + 3] = int(c)
    rows[i + 4] = int(d)
}

pub fn setShot(at: int, value: int) { shots[at] = value }
pub fn readStep(step: int, col: int) -> int = rows[step * 5 + col]
`
  const program = declaration + body + '\n' + instrument
  const bytes = compile(program, { metadata: false }).bytes
  const module = new WebAssembly.Module(bytes)
  const e = new WebAssembly.Instance(module, { math: Math }).exports
  if (e.main() !== 3 || e.main() !== (persistent ? 0 : 3)) throw Error('Unexpected repeated score')
  return Buffer.from(bytes).toString('base64')
}
export function buildScratch(folder = 'docs') {
  const script = buildSync({
    entryPoints: ['web/scratch/app.mjs'],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    minify: true,
    write: false,
    target: 'es2022',
  }).outputFiles[0].text
  const html = read('web/scratch/index.html', 'utf8')
    .replace('<!--SOURCE-->', () => veyraCode(source))
    .replace('/*DATA*/', () => JSON.stringify([trace(false), trace(true)]))
    .replace('/*APP*/', () => script.replace(/<\/script/gi, '<\\/script'))
    .replace(
      '/*STYLE*/',
      () => read('web/scratch/style.css', 'utf8') + '\n' + read('web/site/term-help.css', 'utf8'),
    )
  mkdirSync(resolve(folder, 'scratch'), { recursive: true })
  write(resolve(folder, 'scratch/index.html'), protect(html))
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  buildScratch(process.argv[2] ?? 'docs')
