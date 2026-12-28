import { fork, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { cases, digest, materialize, project } from './cases.mjs'
import { names } from './versions.mjs'

const driver = fileURLToPath(new URL('./driver.mjs', import.meta.url))
const siblings = ['veyra', 'esbuild']

async function resident(name, cwd, mode, run) {
  const child = fork(driver, [name, mode], { cwd, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] })
  let log = ''
  child.stdout.on('data', data => {
    log += data
  })
  child.stderr.on('data', data => {
    log += data
  })
  const exited = once(child, 'exit')
  function request(signal) {
    return new Promise((resolve, reject) => {
      function finish(error, value) {
        child.off('message', onMessage)
        child.off('exit', onExit)
        clearTimeout(timer)
        if (error) reject(error)
        else resolve(value)
      }
      const onMessage = message => finish(message.error ? Error(message.error) : null, message)
      const onExit = () => finish(Error(name + ' worker exited early. ' + log))
      const timer = setTimeout(() => finish(Error(name + ' build timed out. ' + log)), 90000)
      child.once('message', onMessage)
      child.once('exit', onExit)
      if (signal) child.send(signal)
    })
  }
  try {
    assert.ok((await request()).ready)
    await run(async () => (await request('build')).ms)
    child.send('close')
    const [code] = await exited
    assert.equal(code, 0, log)
  } finally {
    if (child.exitCode === null) child.kill()
  }
}

// An artifact is an HTML file and a single production module. Use a fresh
// URL per artifact and disallow requests outside the current loopback server.
async function verifier(browser) {
  let files = new Map()
  let serial = 0
  const server = createServer((req, res) => {
    const data = files.get(req.url)
    if (!data) {
      res.writeHead(404).end()
      return
    }
    const type = req.url.endsWith('.html') ? 'text/html' : 'text/javascript'
    res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(data)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.url())
  })
  await page.route('**/*', route =>
    route
      .request()
      .url()
      .startsWith(base + '/')
      ? route.continue()
      : route.abort(),
  )
  return {
    async check(cwd, expected) {
      const out = join(cwd, 'dist')
      const emitted = readdirSync(out, { recursive: true })
        .filter(file => file.endsWith('.js') || file.endsWith('.html'))
        .sort()
      assert.equal(emitted.filter(file => file.endsWith('.js')).length, 1)
      assert.ok(emitted.includes('index.html'))
      const path = '/' + ++serial + '/'
      files = new Map(
        emitted.map(file => [path + file.replaceAll('\\', '/'), readFileSync(join(out, file))]),
      )
      const bytes = Buffer.concat([...files.values()])
      await page.goto(base + path + 'index.html', { timeout: 15000 })
      const values = await page.evaluate(() => [
        globalThis.proof,
        document.getElementById('result')?.textContent,
      ])
      assert.deepEqual(errors, [])
      assert.deepEqual(values, [expected, JSON.stringify(expected)])
      // Clear all output between calls, including any tool-specific marker.
      rmSync(out, { recursive: true, force: true })
      return { checks: expected.length, bytes: bytes.length, sha256: digest(bytes) }
    },
    async close() {
      await page.close()
      await new Promise(done => {
        server.close(done)
        server.closeAllConnections()
      })
    },
  }
}

function balanced(round, slot) {
  return [0, 1, 5, 2, 4, 3].map(n => names[(n + round + slot) % names.length])
}
export async function measureBuilds(browser, root, corpus, rounds) {
  const verify = await verifier(browser)
  const samples = []
  try {
    for (const [slot, { id }] of cases.entries()) {
      console.log('Checking project ' + id)
      const program = project(id, 0, corpus)
      for (let round = 0; round < rounds; round++) {
        const edited = project(id, round + 1, corpus)
        for (const mode of ['production', 'context']) {
          const order =
            mode === 'production'
              ? balanced(round, slot)
              : round % 2 === 0
                ? siblings
                : siblings.slice().reverse()
          for (const [position, tool] of order.entries()) {
            const cwd = join(root, id, mode, String(round), tool)
            mkdirSync(cwd, { recursive: true })
            materialize(cwd, program)
            async function report(phase, ms, expected) {
              const evidence = await verify.check(cwd, expected)
              samples.push({
                id,
                mode,
                tool,
                phase,
                position,
                round,
                revision: phase === 'edit' ? round + 1 : 0,
                ms,
                ...evidence,
              })
            }
            if (mode === 'production') {
              const options = { cwd, stdio: ['ignore', 'pipe', 'pipe'], timeout: 90000 }
              const args = [driver, tool, 'cold']
              const start = process.hrtime.bigint()
              execFileSync(process.execPath, args, options)
              const elapsed = Number(process.hrtime.bigint() - start) / 1e6
              await report('cold', elapsed, program.expected)
            }
            await resident(tool, cwd, mode, async rebuild => {
              await report('prime', await rebuild(), program.expected)
              await report('warm', await rebuild(), program.expected)
              materialize(cwd, edited, program)
              await report('edit', await rebuild(), edited.expected)
            })
            rmSync(cwd, { recursive: true, force: true })
          }
        }
      }
    }
  } finally {
    await verify.close()
  }
  return samples
}
