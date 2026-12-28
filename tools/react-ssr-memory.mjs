// Keep obsolete dispatchers and root APIs alive. Their former request data,
// host containers and portal targets must no longer be reachable through them.
import assert from 'node:assert/strict'
import { setImmediate as tick } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import * as jsx from '../packages/react/dom.mjs'

const count = 24
if (!global.gc) throw Error('Use node --expose-gc tools/react-ssr-memory.mjs')
const kept = []
const weak = []
function request(fail) {
  const payload = new Uint8Array(512 * 1024)
  const Channel = jsx.createContext(null)
  weak.push(new WeakRef(payload))
  function View() {
    const item = jsx.useContext(Channel)
    const [state, set] = jsx.useState(item)
    kept.push(set)
    if (fail) throw Error('deliberate interruption')
    return jsx.createElement('span', null, state.length)
  }
  const output = jsx.renderToString(
    jsx.createElement(Channel, { value: payload }, jsx.createElement(View)),
  )
  assert.equal(output, '<span>524288</span>')
}
for (let i = 0; i < count; i++) {
  request(false)
  assert.throws(() => request(true), /interruption/)
}
for (let i = 0; i < 8; i++) {
  await tick()
  global.gc()
}
assert.equal(weak.filter(x => x.deref()).length, 0)
assert.equal(kept.length, 2 * count)
for (const set of kept)
  set(() => {
    throw Error('a stale dispatcher ran')
  })
console.log('Node released', weak.length, 'server payloads with old setters held')
if (process.argv.includes('--browser')) {
  const result = await build({
    entryPoints: ['packages/react/dom.mjs'],
    format: 'iife',
    globalName: 'fixture',
    write: false,
    bundle: true,
    target: 'es2022',
  })
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ serviceWorkers: 'block', permissions: [] })
    const errors = []
    await page.route(/^https?:/, request => {
      errors.push('Unexpected request')
      return request.abort()
    })
    page.on('pageerror', err => errors.push(err.message))
    await page.setContent('<!doctype html><meta charset="utf-8"><body></body>')
    await page.addScriptTag({ content: result.outputFiles[0].text })
    await page.evaluate(async count => {
      const {
        createElement: h,
        renderToString,
        hydrateRoot,
        createPortal,
        useLayoutEffect,
        useState,
      } = window.fixture
      const retired = (window.retired = [])
      const savedEvents = (window.savedEvents = [])
      const nativeEvents = (window.nativeEvents = [])
      const refs = (window.references = [])
      function observe(type, o) {
        refs.push([type, new WeakRef(o)])
        return o
      }
      function Field({ data, destination }) {
        const [record, set] = useState(data)
        const [show, open] = useState(false)
        useLayoutEffect(() => {
          retired.push(set, open)
          open(true)
        }, [])
        return h(
          'section',
          {
            onClick: event => {
              if (data.length) savedEvents.push(event)
            },
          },
          h('input', { defaultValue: 'fixture' }),
          show
            ? createPortal(h('button', { onClick: () => set(data) }, record.length), destination)
            : null,
        )
      }
      async function cycle() {
        const data = observe('payload', new Uint8Array(512 * 1024))
        const host = observe('host', document.createElement('div'))
        const destination = observe('portal', document.createElement('aside'))
        document.body.append(host, destination)
        const view = h(Field, { data, destination })
        host.innerHTML = renderToString(view)
        observe('control', host.querySelector('input')).value = 'early'
        const root = hydrateRoot(host, view)
        await Promise.resolve()
        if (!destination.querySelector('button') || root.hydration.preserved !== 1)
          throw Error('Fixture did not hydrate')
        destination.querySelector('button').click()
        retired.push(root)
        root.unmount()
        if (host.firstChild || destination.firstChild) throw Error('Owned DOM was left behind')
        host.remove()
        destination.remove()
        const outer = observe('native', document.createElement('aside'))
        const inner = document.createElement('button')
        outer.append(inner)
        document.body.append(outer)
        outer.addEventListener('click', event => nativeEvents.push(event), { once: true })
        inner.click()
        inner.remove()
        outer.remove()
      }
      for (let i = 0; i < count; i++) await cycle()
      if (savedEvents.length !== count || savedEvents.some(event => event.currentTarget !== null))
        throw Error('Portal event lifetime mismatch')
    }, count)
    // A caller retaining a native event can also retain its physical path.
    // Check an ordinary DOM listener under the same conditions, then drop
    // events while still retaining the roots and obsolete dispatchers.
    await page.requestGC()
    const pinned = await page.evaluate(() => {
      const count = type =>
        window.references.filter(([tag, ref]) => tag === type && ref.deref()).length
      const totals = [count('portal'), count('native'), count('payload')]
      window.savedEvents.length = window.nativeEvents.length = 0
      return totals
    })
    console.log('Held event paths (portal, native, payload)', pinned)
    assert.equal(pinned[0], pinned[1])
    assert.equal(pinned[2], 0)
    const probes = []
    for (let i = 0; i < 3; i++) {
      await page.evaluate(
        () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))),
      )
      await page.requestGC()
      probes.push(
        await page.evaluate(() =>
          window.references.filter(([, ref]) => ref.deref()).map(([type]) => type),
        ),
      )
    }
    assert.deepEqual(errors, [])
    assert.deepEqual(probes.at(-1), [])
    assert.equal(await page.evaluate(() => window.retired.length), 3 * count)
    console.log(
      'Chromium retained across probes',
      probes.map(list => list.length),
      'of',
      count * 5,
      'tracked objects',
    )
  } finally {
    await browser.close()
  }
}
