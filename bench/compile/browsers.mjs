import { buildSync } from 'esbuild'
import { chromium, firefox, webkit } from 'playwright-core'
import { fileURLToPath } from 'node:url'
import { atlas, cases, checkWasm, project } from './cases.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const engines = { chromium, webkit, firefox }
export const batchSizes = { price: 2048, route: 512, atlas: 6 }

function workerSource(fast, sourceDirectory) {
  const initialize = fast
    ? `import { createCompiler } from ${JSON.stringify(sourceDirectory + '/../compiler/browser.mjs')}
       let engine
       const build = files => engine.compile(files.map(f => f.source).join('\\n;\\n'))`
    : `import { compile } from ${JSON.stringify(sourceDirectory + '/index.mjs')}
       const build = files => compile(files, { metadata: false })`
  const contents = `${initialize}
    self.onmessage = ({ data }) => {
      try {
        const { inputs, batch, wasm } = data
        const outputs = []
        const start = performance.now()
        ${fast ? 'if (wasm) engine = createCompiler(wasm)' : ''}
        for (let j = 0; j < batch; ++j) outputs.push(build(inputs[j % inputs.length]).bytes)
        const elapsed = performance.now() - start
        self.postMessage({ elapsed, outputs }, outputs.map(x => x.buffer))
      } catch (error) {
        self.postMessage({ error: String(error) })
      }
    }`
  return buildSync({
    stdin: { contents, resolveDir: root },
    bundle: true,
    minify: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
  }).outputFiles[0].text
}

function browserInputs(id, batch) {
  return Array.from({ length: batch + 1 }, (_, revision) => {
    const { veyra, checks } = project(id, revision, 'wasm')
    return { id, revision, veyra, checks }
  })
}

async function measure(page, id, rounds) {
  const batch = batchSizes[id]
  const programs = browserInputs(id, batch)
  return page.evaluate(
    async ({ id, rounds, batch, programs }) => {
      const samples = []
      const { code, wasm, data, check } = window.compileTrial
      const base = [programs[0].veyra]
      const edits = programs.slice(1).map(p => p.veyra)
      for (let round = 0; round < rounds; ++round) {
        const first = {}
        const sequence = round % 2 === 0 ? ['veyrac', 'package'] : ['package', 'veyrac']
        for (const [position, compiler] of sequence.entries()) {
          const url = URL.createObjectURL(new Blob([code[compiler]], { type: 'text/javascript' }))
          let worker
          try {
            for (const phase of ['cold', 'warm', 'edit']) {
              const cold = phase === 'cold'
              const count = cold ? 1 : batch
              const payload = {
                inputs: phase === 'edit' ? edits : base,
                batch: count,
                wasm: cold && compiler === 'veyrac' ? wasm : null,
              }
              const started = performance.now()
              if (cold) worker = new Worker(url)
              const message = await new Promise((resolve, reject) => {
                const timer = setTimeout(() => reject(Error('Worker timeout')), 120000)
                worker.onerror = event => {
                  clearTimeout(timer)
                  reject(Error(event.message || 'Worker failed'))
                }
                worker.onmessage = ({ data }) => {
                  clearTimeout(timer)
                  if (data.error) reject(Error(data.error))
                  else resolve(data)
                }
                worker.postMessage(payload)
              })
              const elapsed = cold ? performance.now() - started : message.elapsed
              if (elapsed <= 0 || message.outputs.length !== count)
                throw Error('Invalid browser sample')
              let checks = 0,
                bytes = 0
              for (const [j, output] of message.outputs.entries()) {
                const program = programs[phase === 'edit' ? j + 1 : 0]
                if (position) {
                  const saved = first[phase][j]
                  if (
                    output.length !== saved.length ||
                    output.some((value, at) => value !== saved[at])
                  )
                    throw Error(
                      'The two hosts returned different Wasm bytes for ' +
                        id +
                        ' / ' +
                        phase +
                        ' / ' +
                        j,
                    )
                }
                checks += check(output, program, data)
                bytes += output.byteLength
              }
              if (!position) first[phase] = message.outputs
              samples.push({
                id,
                compiler,
                phase,
                round,
                position,
                batch: count,
                elapsed,
                ms: elapsed / count,
                checks,
                bytes,
              })
            }
          } finally {
            worker?.terminate()
            URL.revokeObjectURL(url)
          }
        }
      }
      return samples
    },
    { id, rounds, batch, programs },
  )
}

export async function browserRuns(bytes, rounds, sourceDirectory, select = Object.keys(engines)) {
  const code = {
    veyrac: workerSource(true, sourceDirectory),
    package: workerSource(false, sourceDirectory),
  }
  const versions = {}
  const samples = []
  for (const name of select) {
    const engine = engines[name]
    if (!engine) throw Error('Unknown browser engine ' + name)
    const browser = await engine.launch({ headless: true })
    try {
      versions[name] = browser.version()
      const page = await browser.newPage()
      // Keep assets local. No site navigation, fetch, server or network dependency.
      await page.evaluate(
        ({ code, data, binary }) => {
          window.compileTrial = {
            code,
            data,
            wasm: Uint8Array.from(atob(binary), c => c.charCodeAt(0)),
          }
        },
        { code, data: atlas, binary: Buffer.from(bytes).toString('base64') },
      )
      await page.addScriptTag({ content: 'window.compileTrial.check = ' + checkWasm.toString() })
      for (const { id } of cases) {
        console.log('Measuring ' + name + '/' + id)
        const results = await measure(page, id, rounds)
        samples.push(...results.map(row => ({ browser: name, ...row })))
      }
    } finally {
      await browser.close()
    }
  }
  return {
    versions,
    workerBytes: {
      veyrac: Buffer.byteLength(code.veyrac),
      package: Buffer.byteLength(code.package),
      wasm: bytes.length,
    },
    samples,
  }
}
