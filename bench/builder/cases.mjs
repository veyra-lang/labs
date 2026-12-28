import { readFileSync as read, mkdirSync, writeFileSync as write } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { init, parse } from 'es-module-lexer'

export const cases = [
  {
    id: 'counter',
    name: 'Checkout total',
    detail: 'Three modules compute totals for five quantities.',
  },
  {
    id: 'compiler',
    name: 'Veyra compiler',
    detail: 'The actual browser compiler builds a program and runs it on seven inputs.',
  },
  {
    id: 'channels',
    name: '256 channels',
    detail: 'A synthetic graph groups 256 calculations into 16 shared views.',
  },
]
export const digest = input => createHash('sha256').update(input).digest('hex')
const html =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Trial</title></head><body><main id="result"></main><script type="module" src="./main.js"></script></body></html>\n'
const check = `globalThis.proof = output
document.getElementById('result').textContent = JSON.stringify(output)
`
const values = [-3, 0, 1, 7, 22, 101, 300]
const rates = [0, 1, 4, 8, 41]

function counter(revision) {
  const price = 14 + revision
  const files = {
    'index.html': html,
    'prices.js': `export const price = ${price}\n`,
    'total.js': `import { price } from './prices.js'
export function total(count) { return price * count + (count > 0 && count < 5 ? 7 : 0) }
`,
    'main.js': `import { total } from './total.js'
const output = ${JSON.stringify(rates)}.map(total)
${check}`,
  }
  return { files, expected: rates.map(n => price * n + (n > 0 && n < 5 ? 7 : 0)) }
}

export async function compilerSources() {
  await init
  const base = fileURLToPath(new URL('../../src/', import.meta.url))
  const pending = new Set([resolve(base, 'index.mjs')])
  const files = {}
  for (const path of pending) {
    const rel = relative(base, path).replaceAll('\\', '/')
    const adapter = rel === '../compiler/browser.mjs'
    if ((!adapter && rel.startsWith('../')) || !rel.endsWith('.mjs'))
      throw Error('Unexpected compiler input ' + rel)
    const source = read(path, 'utf8')
    // Keep the relative path used by compiler-instance.mjs. Every tool
    // receives the same checked-in adapter and the same inlined Wasm.
    files[adapter ? 'compiler/browser.mjs' : 'language/' + rel] = source
    for (const entry of parse(source)[0]) {
      if (entry.type === 'import-meta') continue
      // The Node branch is not entered by this browser program. Keep the
      // source intact for each bundler, excluding only that platform builtin
      // from the list of files to copy.
      if (
        rel === 'flow-workers.mjs' &&
        entry.type === 'dynamic' &&
        source.slice(entry.importStart, entry.importEnd) === 'import(name)' &&
        source
          .slice(0, entry.importStart)
          .endsWith("const name = 'node:worker_threads'\n  const { Worker: NodeWorker } = await ")
      )
        continue
      if (!entry.specifier?.startsWith('.')) throw Error('Unexpected external compiler dependency')
      pending.add(resolve(dirname(path), entry.specifier))
    }
  }
  return files
}

function compiler(revision, source) {
  const scale = 27 + revision
  const files = {
    ...source,
    'index.html': html,
    'program.js': `export const program = 'pub fn main(x:int)->int = x * ${scale} - 3'\n`,
    'main.js': `import {compile,instantiate} from './language/index.mjs'
import {program} from './program.js'
const module = instantiate(compile(program))
const output = ${JSON.stringify(values)}.map(x=>module.call('main',x))
${check}`,
  }
  return { files, expected: values.map(x => x * scale - 3) }
}

function channels(revision) {
  const files = { 'index.html': html }
  const indices = n => Array.from({ length: 16 }, (_, i) => n * 16 + i)
  const expected = []
  files['math.js'] = 'export const wrap = x => ((x % 997) + 997) % 997\n'
  for (const group of indices(0)) {
    const row = indices(group)
    for (const i of row) {
      const rate = 11 + (i % 31) + (i === 37 ? revision : 0)
      files['channel' + i + '.js'] = `import { wrap } from './math.js'
export const transform = value => wrap((value + ${i}) * ${rate} - ${i % 41})
`
      const value = group * 17 + 2
      expected.push(((((value + i) * rate - (i % 41)) % 997) + 997) % 997)
    }
    const imports = row
      .map(i => 'import { transform as c' + i + " } from './channel" + i + ".js'")
      .join('\n')
    files['view' + group + '.js'] =
      imports + '\nexport const view = n => [' + row.map(i => 'c' + i + '(n)').join(',') + ']\n'
  }
  files['main.js'] =
    indices(0)
      .map(i => 'import { view as group' + i + " } from './view" + i + ".js'")
      .join('\n') +
    '\nconst output = [' +
    indices(0)
      .map(i => '...group' + i + '(' + (i * 17 + 2) + ')')
      .join(',') +
    ']\n' +
    check
  return { files, expected }
}

export function project(id, revision, corpus) {
  if (id === 'counter') return counter(revision)
  if (id === 'compiler') return compiler(revision, corpus)
  if (id === 'channels') return channels(revision)
  throw Error('Unknown project ' + id)
}

export function materialize(root, program, previous) {
  let changed = []
  for (const [name, text] of Object.entries(program.files)) {
    if (previous?.files[name] === text) continue
    changed.push(name)
    mkdirSync(dirname(join(root, name)), { recursive: true })
    write(join(root, name), text)
  }
  if (previous && changed.length !== 1) throw Error('Expected exactly one changed dependency')
  return changed
}

export function description(corpus) {
  return cases.map(item => {
    const { files, expected } = project(item.id, 0, corpus)
    const edited = project(item.id, 1, corpus)
    const changed = Object.keys(files).filter(name => files[name] !== edited.files[name])
    if (changed.length !== 1 || JSON.stringify(expected) === JSON.stringify(edited.expected))
      throw Error('Invalid edit for ' + item.id)
    return {
      ...item,
      changed: changed[0],
      checks: expected.length,
      modules: Object.keys(files).length - 1,
      bytes: Object.values(files).reduce((sum, text) => sum + Buffer.byteLength(text), 0),
      sha256: digest(JSON.stringify(files)),
    }
  })
}
