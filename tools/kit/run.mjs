// Entry point of an exported Veyra project. The exact compiler sources are
// included so the numeric test works without an install or a registry.
import {
  readFileSync as read,
  writeFileSync as write,
  readdirSync as ls,
  existsSync,
} from 'node:fs'
import { join, dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile, instantiate } from './src/index.mjs'
import { task as prepare, review } from './src/review.mjs'
import assert from 'node:assert/strict'
process.chdir(dirname(fileURLToPath(import.meta.url)))
const project = JSON.parse(read('project.json', 'utf8'))

if (project.id === 'bridge') await import('./tools/bridge-source.mjs')

function assistant(action) {
  const flags = process.argv.slice(3)
  if (flags.includes('--list')) {
    for (const [i, names] of project.inputs.entries()) console.log(i + 1, names.join(' + '))
    return
  }
  const position = flags.indexOf('--module')
  const which = position < 0 ? null : Number(flags[position + 1])
  if (which !== null && (!Number.isInteger(which) || which < 1 || which > project.inputs.length))
    throw Error('Choose a number from npm run task -- --list.')
  const prompt = flags.indexOf('--goal')
  if (prompt >= 0 && !flags[prompt + 1]) throw Error('Provide a short goal after --goal.')
  const reports = []
  for (const [i, names] of project.inputs.entries()) {
    if ((which !== null && i !== which - 1) || (which === null && action === 'task' && i !== 0))
      continue
    const source = names.map(name => read(name, 'utf8')).join('\n')
    const settings = { budget: 28000000, maxBytes: 128 * 1024 * 1024 }
    if (action === 'task') {
      const brief = read('TASK.md', 'utf8')
      const goal = prompt >= 0 ? flags[prompt + 1] : project.firstChange
      const packet = prepare(source, {
        ...settings,
        goal,
        file: names.length === 1 ? names[0] : 'combined.vey',
      })
      console.log(brief + '\n\n' + packet.prompt)
      return
    }
    const baseline = project.references[i]
    const before = read(baseline, 'utf8')
    const result = review(before, source, {
      ...settings,
      originalFile: baseline,
      candidateFile: names.length === 1 ? names[0] : 'combined.vey',
    })
    reports.push({ files: names, ...result })
    if (!flags.includes('--json')) {
      console.log(
        result.ok ? 'Passed' : 'Failed during ' + result.phase,
        names.join(' + '),
        result.checks.length + ' checks',
      )
      if (result.diagnostic) console.log(result.diagnostic.message)
      for (const row of result.checks)
        if (!row.ok) {
          console.log(row.title, row.diagnostic.message)
          if (row.replay) console.log(row.replay.summary + '\n' + row.replay.source)
        }
      for (const c of result.changes) console.log(c.kind, c.name, c.reason)
      if (result.tests?.missing.length)
        console.log('Retained only in the reference', result.tests.missing.join(', '))
    }
    if (!result.ok) process.exitCode = 1
  }
  if (flags.includes('--json')) console.log(JSON.stringify({ reports }))
}

async function check() {
  let passed = 0
  for (const entry of project.inputs) {
    const files = entry.map(name => ({ name, source: read(name, 'utf8') }))
    const { manifest, bytes } = compile(files, { tests: true })
    const module = new WebAssembly.Module(bytes)
    for (const t of manifest.tests) {
      instantiate(module).call(t.name)
      passed++
    }
    if (project.exercise && entry === project.inputs[0]) {
      const { work } = await import('./exercise.mjs')
      const a = instantiate(compile(files))
      const b = instantiate(compile(files, { simd: false, optimize: false }))
      const result = work(a)(),
        other = work(b)()
      assert.equal(result, other)
      assert.ok(Number.isFinite(result))
      const expected = project.exercise.expected
      const tolerance = Number.isInteger(expected) ? 0 : Math.max(1, Math.abs(expected)) * 1e-5
      assert.ok(
        Math.abs(result - expected) <= tolerance,
        'The reference returned ' +
          expected +
          ' but this program returned ' +
          result +
          '. Check the change before updating project.json.',
      )
      if (a.exports.memory)
        assert.deepEqual(
          new Uint8Array(a.exports.memory.buffer),
          new Uint8Array(b.exports.memory.buffer),
        )
      for (const field of a.manifest.globals)
        assert.equal(a.exports[field.name].value, b.exports[field.name].value)
      console.log(project.exercise.operation, '·', result, project.exercise.unit)
    }
  }
  console.log(project.inputs.length, 'modules,', passed, 'embedded tests passed')
}

async function build() {
  switch (project.kind) {
    case 'flight': {
      const { buildGame } = await import('./tools/build.mjs')
      await buildGame()
      break
    }
    case 'relay': {
      const { buildRelay } = await import('./web/relay/build.mjs')
      await buildRelay()
      break
    }
    case 'workshop': {
      await import('./tools/kernels.mjs')
      const { common } = await import('./web/site/base.mjs')
      const { buildWorkshop } = await import('./web/workshop/build.mjs')
      await common()
      await buildWorkshop()
      break
    }
    case 'gallery': {
      const { buildEntry } = await import('./tools/gallery-entry.mjs')
      if (['coral', 'bulb'].includes(project.id)) {
        const { buildFractalShaders } = await import('./tools/fractal-compiler.mjs')
        buildFractalShaders({ names: [project.id] })
      }
      if (project.id === 'link') {
        const { common } = await import('./web/site/base.mjs')
        const { buildNetwork } = await import('./web/network/build.mjs')
        await common()
        await buildNetwork()
      }
      const art = await buildEntry(project.meta, project.notes, false)
      write('docs/d/' + project.id + '/simulation.wasm', art.bytes)
      break
    }
    default:
      throw Error('Unknown Veyra project')
  }
  for (const path of ls('docs', { recursive: true })) {
    if (path.endsWith('.html') && path !== 'index.html') {
      const input = read(join('docs', path), 'utf8')
      write(join('docs', path), externalLinks(input, path))
    }
  }
  console.log('Run npm start to open the result.')
}
// Keep references to documentation outside this particular project working.
// The only transformed attributes are navigation links outside script text.
function externalLinks(page, path) {
  const home = 'https://veyra-lang.github.io/veyra/'
  const pieces = page.split(/(<script\b[^>]*>[\s\S]*?<\/script\s*>)/gi)
  return pieces
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(/(<a\b[^>]*\shref=")(\.\.\/[^"]*)"/gi, (all, open, target) => {
            const dest = relative('docs', resolve('docs', dirname(path), target.split('#')[0]))
            return existsSync(join('docs', dest)) && dest !== 'index.html'
              ? all
              : open + new URL(target, home + path).href + '"'
          }),
    )
    .join('')
}
if (['task', 'review'].includes(process.argv[2])) assistant(process.argv[2])
else if (process.argv[2] === 'test') await check()
else if (process.argv[2] === 'build') await build()
else throw Error('Use npm start, npm test, npm run task, npm run review or npm run build.')
