// Pack exactly the release file lists and type-check the published examples.
// The installed React peers are packed from node_modules, with an empty
// temporary npm cache and no lifecycle scripts or registry access.
import { execFileSync } from 'node:child_process'
import {
  mkdtempSync,
  mkdirSync,
  cpSync,
  writeFileSync as write,
  readFileSync as read,
  readdirSync as ls,
  rmSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { manifest, configs } from './npm/manifests.mjs'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
mkdirSync('.tmp', { recursive: true })
const dir = mkdtempSync(resolve('.tmp/react-package-'))
const consumer = join(dir, 'consumer')
const npm = (cwd, args) =>
  execFileSync('npm', [...args, '--cache', join(dir, 'cache'), '--loglevel=error'], {
    cwd,
    encoding: 'utf8',
    timeout: 60000,
  })
function localArchive(cwd) {
  return JSON.parse(
    npm(cwd, ['pack', '--ignore-scripts', '--offline', '--pack-destination', dir, '--json']),
  )[0]
}
function pack(id) {
  const stage = join(dir, id)
  mkdirSync(stage)
  const cfg = configs.find(c => c.id === id),
    pkg = manifest(cfg)
  const root = resolve(cfg.source ?? 'packages/' + id)
  for (const name of pkg.files) {
    if (name === 'examples/*.vey') {
      for (const file of ls('examples').filter(x => x.endsWith('.vey')))
        cpSync('examples/' + file, join(stage, 'examples', file))
    } else
      cpSync(name === 'LICENSE' ? 'LICENSE' : join(root, name), join(stage, name), {
        recursive: true,
      })
  }
  write(join(stage, 'package.json'), JSON.stringify(pkg))
  const tar = localArchive(stage)
  if (id === 'react')
    for (const path of [
      'dom.mjs',
      'dom.d.mts',
      ...ls('packages/react/renderer').map(file => 'renderer/' + file),
    ]) {
      assert.ok(
        tar.files.some(result => result.path === path),
        'Package missing ' + path,
      )
    }
  console.log(tar.name, tar.version, tar.size, 'bytes')
  return join(dir, tar.filename)
}
function sample(path, filename) {
  const text = read(path, 'utf8')
  const snippets = [...text.matchAll(/\x60{3}tsx?\n([\s\S]*?)\n\x60{3}/g)].filter(m =>
    m[1].includes('// ' + filename + '\n'),
  )
  assert.equal(snippets.length, 1, filename)
  return snippets[0][1] + '\n'
}
async function browserRun(fragment) {
  const app = await build({
    entryPoints: [join(consumer, 'out/browser.js')],
    target: 'es2022',
    write: false,
    platform: 'browser',
    format: 'iife',
    bundle: true,
  })
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ serviceWorkers: 'block', permissions: [] })
    const errors = []
    const messages = []
    await page.route(/^https?:/, request => {
      errors.push('Unexpected request')
      return request.abort()
    })
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', e => messages.push(e.text()))
    await page.setContent('<!doctype html><meta charset="utf-8"><main>' + fragment + '</main>')
    const input = page.getByLabel('Route name')
    await input.fill('Before startup')
    await page.addScriptTag({ content: app.outputFiles[0].text })
    assert.equal(await page.locator('output').textContent(), 'Before startup')
    await input.fill('Second trip')
    assert.equal(await page.locator('output').textContent(), 'Second trip')
    assert.deepEqual(errors, [])
    assert.deepEqual(messages, ['4 1'])
    console.log('The packaged browser example preserved an early edit and the second input.')
  } finally {
    await browser.close()
  }
}
try {
  mkdirSync(consumer)
  write(
    join(consumer, 'package.json'),
    JSON.stringify({ name: 'ticket-reader', type: 'module', private: true }),
  )
  const peers = ['react', 'react-dom', 'scheduler'].map(name =>
    join(dir, localArchive(resolve('node_modules', name)).filename),
  )
  npm(consumer, [
    'install',
    '--offline',
    '--no-fund',
    '--no-audit',
    '--ignore-scripts',
    ...peers,
    pack('veyra'),
    pack('react'),
  ])
  const guide = 'manual/react.md'
  for (const name of ['ticket.tsx', 'browser.ts', 'server.ts', 'notice.tsx'])
    write(join(consumer, name), sample(guide, name))
  assert.equal(sample('packages/react/README.md', 'ticket.tsx'), sample(guide, 'ticket.tsx'))
  write(
    join(consumer, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        module: 'NodeNext',
        target: 'ES2022',
        types: [],
        strict: true,
        jsx: 'react-jsx',
        outDir: 'out',
      },
    }),
  )
  for (const name of ['typescript-compat', 'typescript'])
    execFileSync(
      process.execPath,
      [resolve('node_modules/' + name + '/bin/tsc'), '-p', 'tsconfig.json'],
      { cwd: consumer, stdio: 'inherit' },
    )
  const { fragment } = await import(pathToFileURL(join(consumer, 'out/server.js')))
  const initial = 'North & <span>past</span>'
  const html = fragment(initial)
  assert.ok(
    html.includes('route-vy-0') && html.includes('North &amp; &lt;span&gt;past&lt;/span&gt;'),
  )
  assert.ok(!html.includes('<span>'))
  console.log('Offline consumer, TSX, both TypeScript compilers and escaped server output passed.')
  if (process.argv.includes('--browser')) await browserRun(html)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
