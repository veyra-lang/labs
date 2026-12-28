// Compare an ordered flow on real browser backends, including unequal tails.
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { chromium, webkit, firefox } from 'playwright-core'
import { build } from 'esbuild'
import { createCompiler } from '../compiler/browser.mjs'
import assert from 'node:assert/strict'

const source = path => read(path, 'utf8')
const compiler = createCompiler(read('compiler/veyrac.wasm'))
const fixtures = [
  ['frame', source('examples/flow.vey'), 10],
  [
    'move',
    `field particle[8193] { x: real, y: real }
   state alpha=.8125
   buffer tail:real[8211]
   kernel fn step(gain:real) {
       each p in particle {
           p.x = alpha*p.x + gain
           tail[p.index]=p.x
           p.y = tail[p.index] + 1.0
       }
   }
   flow move() { step(.25) step(-.125) }`,
    3,
  ],
  [
    'project',
    `tensor a[137,3] tensor b[3,5] tensor c[137,5] tensor d[5,7] tensor e[137,7]
   kernel fn first(){matmul(a,b,c)}
   kernel fn second(){matmul(c,d,e)}
   flow project(){first() second()}`,
    5,
  ],
  ['advance', source('examples/compute.vey'), 5],
]
const inputs = fixtures.map(([name, program, n]) => ({
  name,
  n,
  bytes: Buffer.from(compiler.compile(program, { metadata: true }).bytes).toString('base64'),
}))
const bundle = await build({
  stdin: {
    contents: "export {instantiate,prepareFlow} from './src/index.mjs'",
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  format: 'iife',
  globalName: 'Veyra',
  platform: 'browser',
  minify: true,
})
const root = 'http://127.0.0.1:49817/'
const reports = []
for (const type of [chromium, webkit, firefox]) {
  if (process.argv[2] && process.argv[2] !== type.name()) continue
  console.log('Starting', type.name())
  const browser = await type.launch(
    type === chromium && process.platform === 'darwin'
      ? { headless: true, channel: 'chromium', args: ['--use-angle=metal'] }
      : { headless: true },
  )
  const errors = []
  try {
    const page = await browser.newPage()
    page.on('console', message => {
      if (message.text().startsWith('check ')) console.log(message.text())
      if (message.type() === 'error') console.log(message.text().slice(0, 200))
    })
    page.on('pageerror', err => errors.push(err.message))
    await page.route('**/*', route => {
      const url = route.request().url()
      if (url === root)
        return route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><meta charset="utf-8"><script src="logic.js"></script>',
          headers: {
            'Content-Security-Policy':
              "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:",
          },
        })
      if (url === root + 'logic.js')
        return route.fulfill({ contentType: 'text/javascript', body: bundle.outputFiles[0].text })
      if (url === root + 'flow.js')
        return route.fulfill({
          contentType: 'text/javascript',
          body: source('src/flow-worker.mjs'),
        })
      if (url.startsWith('blob:' + root)) return route.continue()
      errors.push('Unexpected request')
      return route.abort()
    })
    await page.goto(root)
    console.log('Loaded')
    const limit = setTimeout(() => {
      console.error('Task timeout on', type.name())
      page.close().catch(() => {})
    }, 60000)
    const result = await page
      .evaluate(async inputs => {
        const { instantiate, prepareFlow } = globalThis.Veyra
        const available = !!(await navigator.gpu?.requestAdapter())
        const rows = []
        for (const { name, n, bytes } of inputs) {
          const module = new WebAssembly.Module(Uint8Array.from(atob(bytes), c => c.charCodeAt(0)))
          function create() {
            const vm = instantiate(module)
            for (const a of Object.values(vm.arrays))
              for (let j = 0; j < a.length; ++j) a[j] = ((j % 13) - 6) / 8
            return vm
          }
          const ref = create()
          const cpu = await prepareFlow(ref, name, { backend: 'wasm' })
          await cpu.repeat(n)
          cpu.dispose()
          for (const [backend, workers, external] of [
            ['workers', 3, false],
            ['workers', 2, true],
            ['auto', undefined, false],
            ...(available ? [['webgpu', undefined, false]] : []),
          ]) {
            console.log('check ' + [name, backend, workers, external].join(' '))
            const v = create()
            const k = await prepareFlow(v, name, {
              backend,
              workers,
              workerURL: external ? new URL('flow.js', location.href) : undefined,
            }).catch(error => {
              throw Error([name, backend, external, error.message].join(' '))
            })
            const stats = await k.repeat(n)
            k.dispose()
            let checked = 0,
              maximum = 0
            for (const [key, a] of Object.entries(ref.arrays)) {
              const b = v.arrays[key]
              if (a.length !== b.length) throw Error('Different lengths')
              for (let i = 0; i < a.length; i++) {
                const diff = Math.abs(a[i] - b[i]) / Math.max(1, Math.abs(a[i]))
                if (
                  !Number.isFinite(diff) ||
                  (stats.backend === 'webgpu' ? diff > 0.00001 : !Object.is(a[i], b[i]))
                )
                  throw Error([name, stats.backend, key, i, a[i], b[i]].join(' '))
                maximum = Math.max(maximum, diff)
                checked++
              }
            }
            rows.push({ requested: backend, ...stats, checked, maximum })
          }
        }
        return { available, rows }
      }, inputs)
      .finally(() => clearTimeout(limit))
    assert.deepEqual(errors, [])
    for (const row of result.rows)
      if (row.requested !== 'auto') assert.equal(row.backend, row.requested)
    console.log(
      type.name(),
      browser.version(),
      result.available ? 'WebGPU' : 'CPU only',
      result.rows.length,
      'runs',
      result.rows.reduce((n, r) => n + r.checked, 0),
      'values',
      'max error',
      Math.max(...result.rows.map(r => r.maximum)),
    )
    reports.push({ name: type.name(), version: browser.version(), ...result })
  } finally {
    await browser.close()
  }
}
mkdirSync('.tmp', { recursive: true })
write('.tmp/flow-browsers.json', JSON.stringify(reports, null, 2))
