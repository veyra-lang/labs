import { mkdirSync, writeFileSync as write } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as pace } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { createServer } from '../../packages/build/index.mjs'
import { modulePath } from './versions.mjs'

const source = `import { rate } from './rule.js'
let total = 0, value = rate
const doc = Math.random()
const button = document.querySelector('button')
function render() {
  button.textContent = total + (total===1?' click / ':' clicks / ') + (total * value) + ' points'
  window.committed({ doc, total, value, text: button.textContent })
}
button.onclick = () => { total++; render() }
render()
if (import.meta.hot) {
  import.meta.hot.accept('./rule.js', next => { value = next.rate; render() })
}
`

async function session(browser, root, tool) {
  const vite = tool === 'vite'
  mkdirSync(root, { recursive: true })
  const file = join(root, 'rule.js')
  const save = n => write(file, 'export const rate = ' + n + '\n')
  save(1)
  write(
    join(root, 'index.html'),
    '<!doctype html><html><button>Start</button><script type="module" src="./main.js"></script></html>',
  )
  write(join(root, 'main.js'), source)
  const app = vite
    ? await (
        await import(modulePath('vite'))
      ).createServer({
        root,
        configFile: false,
        publicDir: false,
        cacheDir: join(root, '.cache'),
        clearScreen: false,
        logLevel: 'silent',
        optimizeDeps: { noDiscovery: true, include: [] },
        server: { host: '127.0.0.1', port: 0 },
      })
    : await createServer({ root, port: 0 })
  const page = await browser.newPage()
  let waiting
  function observation(label) {
    return new Promise((ok, fail) => {
      const timer = setTimeout(() => {
        waiting = undefined
        fail(Error('No browser acknowledgement from ' + tool + ' during ' + label))
      }, 15000)
      waiting = event => {
        clearTimeout(timer)
        ok({ event, end: process.hrtime.bigint() })
      }
    })
  }
  async function close() {
    await page.close()
    await app.close()
  }
  try {
    if (vite) await app.listen()
    const base = vite ? 'http://127.0.0.1:' + app.httpServer.address().port + '/' : app.url
    await page.exposeFunction('committed', event => {
      const callback = waiting
      waiting = undefined
      if (callback) callback(event)
    })
    let start
    const connected = new Promise(ok => {
      start = ok
    })
    page.on('websocket', socket => {
      socket.on('framereceived', ({ payload }) => {
        if (String(payload).includes('"connected"')) start()
      })
    })
    page.on('response', res => {
      if (res.url().endsWith('/@veyra/events')) start()
    })
    const initial = observation('page load')
    await page.goto(base)
    const {
      event: { doc },
    } = await initial
    let timeout
    try {
      await Promise.race([
        connected,
        new Promise((_, fail) => {
          timeout = setTimeout(() => fail(Error('No update stream for ' + tool)), 10000)
        }),
      ])
    } finally {
      clearTimeout(timeout)
    }
    const clicked = observation('button click')
    await page.click('button')
    assert.equal((await clicked).event.total, 1)
    async function edit(rate, pause = 0) {
      await page.bringToFront()
      assert.equal(await page.evaluate(() => document.visibilityState), 'visible')
      // A second workload gives the file observer time to coalesce events.
      // This pause is deliberately outside every measurement.
      if (pause) await pace(pause)
      const complete = observation('file edit')
      const begin = process.hrtime.bigint()
      save(rate)
      const { event, end } = await complete
      const text = '1 click / ' + rate + ' points'
      assert.deepEqual(event, { doc, total: 1, value: rate, text })
      assert.equal(await page.textContent('button'), text)
      return Number(end - begin) / 1e6
    }
    await edit(2)
    return { edit, close }
  } catch (error) {
    await close()
    throw error
  }
}

export async function measureEdits(browser, root, rounds) {
  const trials = {}
  const samples = []
  try {
    for (const tool of ['veyra', 'vite'])
      trials[tool] = await session(browser, join(root, 'live', tool), tool)
    for (const [series, cadence] of ['rapid', 'paced'].entries()) {
      for (let round = 0; round < rounds; round++) {
        const order = round % 2 === 0 ? ['veyra', 'vite'] : ['vite', 'veyra']
        for (const [position, tool] of order.entries()) {
          const rate = 3 + round + series * rounds
          const ms = await trials[tool].edit(rate, cadence === 'paced' ? 250 : 0)
          samples.push({ tool, cadence, round, position, rate, ms, clicks: 1, points: rate })
        }
      }
    }
  } finally {
    for (const trial of Object.values(trials)) await trial.close()
  }
  return samples
}
