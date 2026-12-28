// Compare the two public renderers through the same form and the same user
// actions. All scripts come from this checkout. Reject every network request.
import { readFileSync as read } from 'node:fs'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium, webkit, firefox } from 'playwright-core'
import * as jsx from '../packages/react/dom.mjs'
import * as react from 'react'
import { renderToString as reactString } from 'react-dom/server'
import { activity, application, profile, notices } from '../tests/react-server-sample.mjs'
import { additional } from '../tests/react-server-dom.mjs'

const cli = process.argv.slice(2)
const script = (
  await build({
    entryPoints: ['tests/react-server-client.mjs'],
    bundle: true,
    format: 'iife',
    target: 'es2022',
    platform: 'browser',
    write: false,
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
  })
).outputFiles[0].text
const axe = read('node_modules/axe-core/axe.min.js', 'utf8')
const early = 'Passenger <4 & "two" ' + 'm'.repeat(48)
const examples = {}
for (const mode of ['veyra', 'react']) {
  const runtime = mode === 'react' ? react : jsx
  const toString = mode === 'react' ? reactString : jsx.renderToString
  const log = activity()
  const App = application(runtime, log)
  const html = toString(runtime.createElement(App, { data: profile }), {
    identifierPrefix: 'trip-',
  })
  assert.equal(log.calls, 1)
  assert.equal(log.layouts + log.effects, 0)
  assert.match(html, /Stations for /)
  assert.match(html, /Mina &amp; Sol/)
  examples[mode] =
    '<!doctype html><html lang="en"><meta charset="utf-8">' +
    '<title>Trip planner</title><style>body{font:18px system-ui;color:#222} label{display:block;margin:8px}button{min-height:42px}output{overflow-wrap:anywhere;display:block}</style>' +
    '<body><main><h1>Trip planner</h1><div id="sample">' +
    html +
    '</div></main></body></html>'
}
function describe() {
  const host = document.querySelector('#sample')
  const field = s => host.querySelector('[name="' + s + '"]')
  const labelled = [...host.querySelectorAll('input,textarea,select')].map(e =>
    [...e.labels]
      .map(l => (l.firstChild.nodeType === 3 ? l.firstChild.data : l.textContent))
      .join(' '),
  )
  return {
    heading: host.querySelector('h2').textContent,
    link: host.querySelector('a').getAttribute('href'),
    label: host.querySelector('label').control === field('who'),
    labels: labelled,
    chart: host.querySelector('svg').namespaceURI,
    stroke: host.querySelector('path').getAttribute('stroke-width'),
    name: field('who').value,
    notes: field('notes').value,
    priority: field('pass').checked,
    zone: field('zone').value,
    seats: [...field('seats').selectedOptions].map(x => x.value),
    ticket: host.querySelector('input[type=radio]:checked')?.value,
    receipt: host.querySelector('output').textContent,
    stations: [...host.querySelectorAll('li')].map(row => [row.textContent, row.firstChild.title]),
  }
}
async function safety(page) {
  const problems = await page.evaluate(async () =>
    (
      await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })
    ).violations.map(v => [v.id, v.nodes.slice(0, 4).map(n => n.target)]),
  )
  assert.deepEqual(problems, [])
}
async function exercise(browser, mode, damaged = false) {
  const page = await browser.newPage({
    viewport: { width: 840, height: 960 },
    permissions: [],
    serviceWorkers: 'block',
  })
  const errors = []
  page.setDefaultTimeout(7500)
  await page.route(/^https?:/, request => {
    errors.push('outbound request')
    return request.abort()
  })
  page.on('pageerror', err => errors.push(err.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text().slice(0, 150))
  })
  try {
    await page.setContent(examples[mode])
    const plain = await page.evaluate(describe)
    assert.equal(plain.heading, 'Stations for Mina & Sol')
    assert.deepEqual(plain.seats, ['A', 'C'])
    assert.equal(plain.notes, '\nOne\nTwo')
    assert.equal(plain.zone, 'south')
    assert.equal(plain.ticket, 'single')
    assert.equal(plain.label, true)
    assert.equal(plain.stroke, '2')
    assert.equal(plain.link, '#stations')
    const name = page.getByLabel('Passenger')
    if (!damaged) {
      await page.addScriptTag({ content: axe })
      await safety(page)
      await page.getByLabel('Notes').fill('Window seat')
      await page.getByLabel('Priority').uncheck()
      await page.getByLabel('Zone').selectOption('north')
      await page.getByLabel('Seats').selectOption(['B', 'C'])
      await page.getByLabel('return').check()
      await name.fill(early)
    } else {
      await page.locator('h2').evaluate(el => {
        el.textContent = 'Earlier trip'
      })
    }
    const before = await page.evaluate(() => {
      const sample = document.querySelector('#sample')
      window.priorElements = [...sample.querySelectorAll('*')]
      window.priorText = sample.querySelector('h2').firstChild
      window.priorInput = sample.querySelector('input')
      const box = window.priorInput
      box.focus()
      box.setSelectionRange(3, 12, 'backward')
      return [box.selectionStart, box.selectionEnd, box.selectionDirection]
    })
    await page.addScriptTag({ content: script })
    await page.evaluate(key => window.harness.start(key), mode)
    await page.waitForFunction(() => window.harness.log.effects === 1)
    if (!damaged)
      await page.waitForFunction(
        text => document.querySelector('output').textContent.includes(text),
        early,
      )
    const result = await page.evaluate(() => {
      const host = document.querySelector('#sample')
      const form = [...host.querySelectorAll('*')]
      const box = host.querySelector('input')
      return {
        all: window.priorElements.every((el, i) => form[i] === el),
        heading: window.priorText === host.querySelector('h2').firstChild,
        field: box === window.priorInput,
        active: document.activeElement === box,
        selection: [box.selectionStart, box.selectionEnd, box.selectionDirection],
        count: form.length,
        issues: harness.problems.length,
        report: harness.report(),
        log: harness.log,
      }
    })
    const after = await page.evaluate(describe)
    assert.equal(after.heading, plain.heading)
    if (damaged) {
      assert.ok(result.issues > 0)
      if (mode === 'veyra') {
        assert.equal(result.field, true)
        assert.ok(result.report.mismatches > 0)
      }
      await page.evaluate(() => harness.release())
      assert.deepEqual(errors, [])
      return { retained: result.field, issues: result.issues }
    }
    assert.ok(result.all && result.heading && result.field && result.active, JSON.stringify(result))
    assert.deepEqual(result.selection, before)
    assert.equal(result.issues, 0)
    if (result.report) {
      assert.equal(result.report.reused, result.count)
      assert.equal(result.report.created, 0)
      assert.equal(result.report.mismatches, 0)
      assert.equal(result.report.preserved, 7)
    }
    assert.equal(after.name, early)
    if (mode === 'veyra') assert.equal(after.notes, 'Window seat')
    else assert.ok(['Window seat', plain.notes].includes(after.notes))
    assert.equal(after.priority, false)
    assert.equal(after.zone, 'north')
    assert.equal(after.ticket, 'return')
    assert.deepEqual(after.seats, ['B', 'C'])
    assert.equal(after.receipt, 'For ' + early + ' · 5 stops')
    await page.getByLabel('Notes').fill('Window seat, again')
    await name.focus()
    await name.evaluate(el => el.setSelectionRange(el.value.length, el.value.length))
    await page.keyboard.insertText('!')
    await page.waitForFunction(
      text => document.querySelector('output').textContent.includes(text),
      early + '!',
    )
    const a = page.getByRole('button', { name: 'A · 0' })
    await a.focus()
    await page.keyboard.press('Space')
    await page.getByRole('button', { name: 'A · 1' }).waitFor()
    await page.locator('#rotate').click()
    await page.waitForFunction(() => document.querySelector('ol').lastChild.textContent === 'A · 1')
    assert.ok(
      await page.evaluate(() =>
        window.priorElements.includes(document.querySelector('ol').lastChild.firstChild),
      ),
    )
    await page.locator('#wrapper').click()
    await page.locator('b[data-part]').waitFor()
    await safety(page)
    const final = await page.evaluate(describe)
    await page.evaluate(() => harness.release())
    await page.waitForFunction(() => harness.log.disposals === 1)
    assert.equal(await page.locator('#sample>*').count(), 0)
    assert.equal(await page.evaluate(() => harness.log.unlayouts), 1)
    if (mode === 'veyra') console.log(browser.browserType().name(), await page.evaluate(additional))
    assert.deepEqual(errors, [])
    assert.equal(final.notes, 'Window seat, again')
    return { plain, after, final }
  } finally {
    await page.close()
  }
}
async function checkPortal(browser, mode) {
  const runtime = mode === 'react' ? react : jsx
  const toString = mode === 'react' ? reactString : jsx.renderToString
  const App = notices(
    runtime,
    () => {
      throw Error('server tried to create a portal')
    },
    activity(),
  )
  const server = toString(runtime.createElement(App))
  const page = await browser.newPage({ permissions: [], serviceWorkers: 'block' })
  const errors = []
  page.setDefaultTimeout(7500)
  page.on('pageerror', err => errors.push(err.message))
  await page.route(/^https?:/, request => {
    errors.push('Unexpected request')
    return request.abort()
  })
  try {
    await page.setContent(
      '<!doctype html><meta charset="utf-8"><main id="sample">' +
        server +
        '</main><aside id="overlay"><span>Other</span></aside>',
    )
    await page.addScriptTag({ content: script })
    await page.evaluate(key => harness.notice(key), mode)
    await page.getByRole('button', { name: 'Ready 0' }).click()
    await page.getByRole('button', { name: 'Ready 1' }).waitFor()
    const report = await page.evaluate(() => harness.log)
    assert.equal(report.hostEvents, 1)
    assert.equal(report.parentEvents, 1)
    await page.locator('#change-label').click()
    await page.getByRole('button', { name: 'Open 1' }).waitFor()
    assert.equal(await page.evaluate(() => harness.log.layouts), 1)
    await page.evaluate(() => harness.release())
    assert.equal(await page.locator('#overlay').innerHTML(), '<span>Other</span>')
    assert.equal(await page.evaluate(() => harness.log.unlayouts), 1)
    assert.deepEqual(await page.evaluate(() => harness.problems), [])
    assert.deepEqual(errors, [])
    return report.parentEvents
  } finally {
    await page.close()
  }
}
for (const engine of [chromium, webkit, firefox]) {
  if (
    cli.some(x => ['--chromium', '--webkit', '--firefox'].includes(x)) &&
    !cli.includes('--' + engine.name())
  )
    continue
  const browser = await engine.launch({ headless: true })
  try {
    const veyra = await exercise(browser, 'veyra')
    const reference = await exercise(browser, 'react')
    assert.deepEqual(veyra.plain, reference.plain)
    assert.deepEqual(veyra.final, reference.final)
    const { notes: veyraNote, ...current } = veyra.after
    const { notes: reactNote, ...baseline } = reference.after
    assert.deepEqual(current, baseline)
    const repaired = await exercise(browser, 'veyra', true)
    const replaced = await exercise(browser, 'react', true)
    const parentEvents = {
      veyra: await checkPortal(browser, 'veyra'),
      react: await checkPortal(browser, 'react'),
    }
    console.log(
      engine.name(),
      'server content, post-hydration edits, selection, context, keys, effects and axe matched React',
      react.version,
      { earlyTextarea: { veyra: veyraNote, react: reactNote }, repaired, replaced, parentEvents },
    )
  } finally {
    await browser.close()
  }
}
