import { chromium, webkit, firefox } from 'playwright-core'
import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  mkdtempSync,
  rmSync,
  unlinkSync,
} from 'node:fs'
import { createServer as http, request } from 'node:http'
import { resolve, join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { createProject, createServer, build } from '../packages/build/index.mjs'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
mkdirSync('.tmp', { recursive: true })
const scratch = mkdtempSync(resolve('.tmp/builder-browser-'))
const text = (dir, name) => read(join(dir, name), 'utf8')
function edit(dir, name, from, to) {
  const before = text(dir, name)
  assert.ok(before.includes(from), name + ' missing ' + from)
  write(join(dir, name), before.replace(from, to))
}
async function status(url, headers) {
  return new Promise((resolve, reject) => {
    const call = request(url, { headers }, response => {
      response.resume()
      resolve(response.statusCode)
    })
    call.on('error', reject)
    call.end()
  })
}
async function production(browser, root, expected) {
  const result = await build({ root })
  const paths = new Map(result.files.map(file => ['/nested/' + file, file]))
  const site = http((req, res) => {
    const url = req.url === '/nested/' ? '/nested/index.html' : req.url
    const name = paths.get(url)
    if (!name) {
      res.writeHead(404).end()
      return
    }
    const type = {
      '.html': 'text/html',
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.svg': 'image/svg+xml',
    }[extname(name)]
    res.writeHead(200, { 'Content-Type': type ?? 'application/octet-stream' })
    res.end(read(join(result.outDir, name)))
  })
  await new Promise((ok, fail) => {
    site.once('error', fail)
    site.listen(0, '127.0.0.1', ok)
  })
  const p = await browser.newPage()
  const errors = []
  p.on('pageerror', e => errors.push(String(e)))
  p.on('response', r => {
    if (r.status() >= 400) errors.push(r.url())
  })
  try {
    await p.goto('http://127.0.0.1:' + site.address().port + '/nested/')
    p.setDefaultTimeout(6000)
    await expected(p)
    assert.deepEqual(errors, [])
  } finally {
    await p.close()
    await new Promise(done => {
      site.close(done)
      site.closeAllConnections()
    })
  }
}

async function start(browser, root, watch = false) {
  const app = await createServer({ root, port: 0, watch })
  const p = await browser.newPage()
  p.setDefaultTimeout(7000)
  const errors = []
  p.on('pageerror', e => errors.push(String(e)))
  await p.addInitScript(() => {
    window.sessionId = Math.random()
    window.events = []
    for (const kind of ['update', 'error', 'reload']) {
      addEventListener('veyra:' + kind, event => window.events.push({ kind, ...event.detail }))
    }
  })
  await p.goto(app.url)
  const initial = await p.evaluate(() => window.sessionId)
  return {
    p,
    app,
    initial,
    errors,
    async finish() {
      await p.close()
      await app.close()
      assert.deepEqual(errors, [])
    },
    async update(...files) {
      const event = await app.update(files)
      assert.equal(event.type, 'update', JSON.stringify(event))
      await p.waitForFunction(
        rev => window.events.some(event => event.kind === 'update' && event.revision === rev),
        event.revision,
      )
      assert.equal(await p.evaluate(() => window.sessionId), initial)
      return event
    },
  }
}

async function scorekeeper(browser, root) {
  createProject(root)
  await production(browser, root, async p => {
    await p.click('#add')
    assert.equal(await p.textContent('#score'), '3')
    assert.equal(
      await p.evaluate(() => getComputedStyle(document.querySelector('#score')).color),
      'rgb(197, 55, 19)',
    )
    await p.waitForFunction(() => document.querySelector('#mark').naturalWidth > 0)
  })
  const live = await start(browser, root)
  const { p, app } = live
  try {
    assert.equal(app.diagnostic, null)
    assert.equal(await status(app.url, { Host: 'example.org' }), 403)
    assert.equal(await status(app.url, { Origin: 'https://example.org' }), 403)
    assert.equal(await status(app.url + 'main.ts', {}), 404)
    assert.equal(await status(app.url + 'not-a-public-file.txt', {}), 404)
    await p.click('#add')
    await p.click('#add')
    assert.equal(await p.textContent('#score'), '6')
    edit(root, 'score.vey', '* 3', '* 7')
    await live.update('score.vey')
    assert.equal(await p.textContent('#score'), '6')
    await p.click('#add')
    assert.equal(await p.textContent('#score'), '13')
    edit(root, 'settings.ts', 'Practice round', 'Finals')
    edit(root, 'settings.ts', 'number = 1', 'number = 2')
    await live.update('settings.ts')
    assert.equal(await p.textContent('#title'), 'Finals')
    await p.click('#add')
    assert.equal(await p.textContent('#score'), '27')
    assert.equal(await p.textContent('#taps'), '4 clicks')
    edit(root, 'style.css', '#c53713', '#215489')
    await live.update('style.css')
    assert.equal(
      await p.evaluate(() => getComputedStyle(document.querySelector('#score')).color),
      'rgb(33, 84, 137)',
    )
    assert.equal(await p.locator('style').count(), 1)
    edit(root, 'score.vey', '* 7', '* missing')
    const invalid = await app.update(['score.vey'])
    assert.equal(invalid.type, 'error')
    assert.equal(invalid.diagnostic.line, 4)
    await p.waitForSelector('#veyra-build-error')
    assert.match(await p.textContent('#veyra-build-error'), /score.vey:4:.*missing/s)
    await p.click('#add')
    assert.equal(await p.textContent('#score'), '41')
    edit(root, 'score.vey', '* missing', '* 2')
    await live.update('score.vey')
    assert.equal(await p.locator('#veyra-build-error').count(), 0)
    await p.click('#add')
    assert.equal(await p.textContent('#score'), '45')
    edit(root, 'score.vey', 'state points = 0', 'state extra = 1\nstate points = 0')
    await app.update(['score.vey'])
    await p.waitForFunction(
      initial =>
        window.sessionId !== initial && document.querySelector('#taps')?.textContent === '0 clicks',
      live.initial,
    )
    assert.equal(await p.textContent('#score'), '0')
  } finally {
    await live.finish()
  }
}

async function growingState(browser, root) {
  mkdirSync(root)
  const file = (name, text) => write(join(root, name), text)
  file(
    'index.html',
    '<!doctype html><html><body><output id="proof"></output><script type="module" src="./main.js"></script></body></html>',
  )
  file(
    'main.js',
    `
    import model from './model.vey'
    const draw = current => document.querySelector('#proof').textContent = String(current.tick())
    draw(model)
    if (import.meta.hot) import.meta.hot.accept('./model.vey', next=>draw(next.default))
  `,
  )
  const source = `rng sample=42
    big total[20]=5n
    list prices:int[] limit 100000
    pub fn tick()->int{
      prices.reserve(25000)
      prices.push(3)
      total+=111n
      return int(total==338n)*1000 + prices.len*100 + prices.first()*10 + prices.last()
    }`
  file('model.vey', source)
  const live = await start(browser, root)
  const { p, app } = live
  try {
    await p.waitForFunction(() => document.querySelector('#proof')?.textContent === '133')
    const revised = source.replace('push(3)', 'push(7)').replace('111n', '222n')
    file('model.vey', revised)
    await live.update('model.vey')
    assert.equal(await p.textContent('#proof'), '1237')
    assert.equal(await p.locator('#veyra-build-error').count(), 0)
    file('model.vey', revised.replace('sample=42', 'sample=xorshift32(42)'))
    await app.update(['model.vey'])
    await p.waitForFunction(
      initial =>
        window.sessionId !== initial && document.querySelector('#proof')?.textContent === '177',
      live.initial,
    )
  } finally {
    await live.finish()
  }
}

async function framework(browser, root) {
  mkdirSync(root)
  const file = (name, value) => write(join(root, name), value)
  file(
    'index.html',
    '<!doctype html><html><head><link href="./global.css" rel="stylesheet"></head><body><main></main><script type=module src="./main.tsx"></script></body></html>',
  )
  file('global.css', '@import "./nested.css"; main { font-size: 15px }')
  file('nested.css', 'body { color: #080910 }')
  file(
    'tag.tsx',
    `import { useState } from 'react'
    export function Tag() {
      const [n,set] = useState(4)
      return <button id="inc" onClick={()=>set(x=>x+1)}>{n}</button>
    }`,
  )
  file('lazy.ts', 'export const answer: number = 42')
  file(
    'main.tsx',
    `import { createRoot } from 'react-dom/client'
    import { Tag } from './tag.tsx'
    createRoot(document.querySelector('main')!).render(<Tag />)
    import('./lazy.ts').then(m=>document.body.dataset.value=String(m.answer))
  `,
  )
  const verify = async p => {
    await p.waitForSelector('#inc')
    await p.click('#inc')
    await p.waitForFunction(
      () =>
        document.querySelector('#inc')?.textContent === '5' && document.body.dataset.value === '42',
    )
  }
  await production(browser, root, verify)
  const live = await start(browser, root)
  try {
    const { p, app } = live
    assert.equal(app.diagnostic, null)
    await verify(p)
    edit(root, 'nested.css', '#080910', '#334455')
    await live.update('nested.css')
    await p.waitForFunction(() => getComputedStyle(document.body).color === 'rgb(51, 68, 85)')
    assert.equal(await p.textContent('#inc'), '5')
    edit(root, 'tag.tsx', 'useState(4)', 'useState(9)')
    await app.update(['tag.tsx'])
    await p.waitForFunction(
      initial =>
        window.sessionId !== initial && document.querySelector('#inc')?.textContent === '9',
      live.initial,
    )
    assert.equal(await p.locator('link[rel="stylesheet"]').count(), 1)
  } finally {
    await live.finish()
  }
}

async function resolveAgain(browser, root) {
  mkdirSync(root)
  const file = name => join(root, name)
  write(
    file('index.html'),
    '<!doctype html><html><head><title>Types</title></head><body><main></main><script type="module" src="./main.js"></script></body></html>',
  )
  write(
    file('main.ts'),
    "import { rate } from './prices.js'\ndocument.querySelector('main')!.textContent = 'TS '+rate",
  )
  write(file('prices.ts'), 'export const rate:number=3')
  const live = await start(browser, root, true)
  const { p } = live
  const verify = async text => {
    await p.waitForFunction(value => document.querySelector('main')?.textContent === value, text)
    assert.equal(await p.locator('#veyra-build-error').count(), 0)
  }
  try {
    await verify('TS 3')
    write(file('prices.js'), 'export const rate=7')
    await verify('TS 7')
    unlinkSync(file('prices.js'))
    await verify('TS 3')
    write(file('main.js'), "document.querySelector('main').textContent='JS 11'")
    await verify('JS 11')
    unlinkSync(file('main.js'))
    await verify('TS 3')
  } finally {
    await live.finish()
  }
}

async function delayedHello(browser, root) {
  createProject(root)
  const app = await createServer({ root, port: 0, watch: false })
  const p = await browser.newPage()
  p.setDefaultTimeout(7000)
  let release
  const ready = new Promise(resolve => {
    release = resolve
  })
  await p.route(
    '**/@veyra/events',
    async route => {
      await ready
      await route.continue()
    },
    { times: 1 },
  )
  try {
    await Promise.all([p.waitForRequest('**/@veyra/events'), p.goto(app.url)])
    assert.equal(await p.textContent('#title'), 'Practice round')
    edit(root, 'settings.ts', 'Practice round', 'Edited during load')
    await app.update(['settings.ts'])
    release()
    await p.waitForFunction(
      () => document.querySelector('#title')?.textContent === 'Edited during load',
    )
    assert.equal(await p.locator('#veyra-build-error').count(), 0)
  } finally {
    release()
    await p.close()
    await app.close()
  }
}

async function filesystem(browser, root) {
  createProject(root)
  const live = await start(browser, root, true)
  const { p } = live
  try {
    await p.click('#add')
    edit(root, 'settings.ts', 'Practice round', 'Real file edit')
    await p.waitForFunction(
      () => document.querySelector('#title')?.textContent === 'Real file edit',
    )
    assert.equal(await p.textContent('#score'), '3')
    assert.equal(await p.evaluate(() => window.sessionId), live.initial)
    edit(root, 'index.html', 'Veyra scorekeeper', 'New title')
    await p.waitForFunction(
      initial => window.sessionId !== initial && document.title === 'New title',
      live.initial,
    )
  } finally {
    await live.finish()
  }
}

try {
  for (const engine of [chromium, webkit, firefox]) {
    const browser = await engine.launch({ headless: true })
    try {
      const path = kind => join(scratch, engine.name() + '-' + kind)
      await scorekeeper(browser, path('state'))
      await growingState(browser, path('growing'))
      await framework(browser, path('jsx'))
      await filesystem(browser, path('watch'))
      await resolveAgain(browser, path('resolution'))
      await delayedHello(browser, path('hello'))
      console.log(
        engine.name(),
        browser.version(),
        'verified production, JSX, imports, CSS, live state, errors and reloads',
      )
    } finally {
      await browser.close()
    }
  }
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
