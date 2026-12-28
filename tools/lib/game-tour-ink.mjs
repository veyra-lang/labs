import assert from 'node:assert/strict'
import { deflateSync, crc32 } from 'node:zlib'
import { saved, gauge } from './game-tour-files.mjs'
import { stroke } from './game-tour-input.mjs'

// Exercise the real image chooser with a tiny, generated RGB calibration card.
function card(blank) {
  const n = 96
  const pixels = Buffer.alloc((3 * n + 1) * n, 255)
  for (let y = 0; y < n; y++) {
    const row = (3 * n + 1) * y
    pixels[row] = 0
    if (blank) continue
    for (let x = 0; x < n; x++) {
      const i = row + 1 + x * 3
      if ((x - 48) ** 2 + (y - 48) ** 2 < 32 ** 2) {
        pixels[i] = x < 48 ? 16 : 224
        pixels[i + 1] = pixels[i + 2] = 32
      }
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(n, 0)
  header.writeUInt32BE(n, 4)
  header[8] = 8
  header[9] = 2
  function chunk(name, data) {
    const block = Buffer.alloc(12 + data.length)
    block.writeUInt32BE(data.length)
    block.write(name, 4)
    data.copy(block, 8)
    block.writeUInt32BE(crc32(block.subarray(4, -4)), block.length - 4)
    return block
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// Independently reconstruct every move and pen lift from the actual SVG.
// Normalise endpoint direction only while comparing multisets of marks.
function inspect(bytes) {
  const source = bytes.toString('utf8')
  assert.match(source, /width="150mm" height="150mm" viewBox="0 0 600 600"/)
  assert.doesNotMatch(source, /<script|<image|href=|url\(/)
  const marks = []
  const inks = []
  let travel = 0,
    ink = 0,
    last = null
  for (const [, colour, d] of source.matchAll(/<path stroke="(#[0-9a-f]{6})" d="([^"]+)"\/>/g)) {
    inks.push(colour)
    assert.match(d, /^(M\d+ \d+L\d+ \d+)+$/)
    for (const movement of d.matchAll(/M(\d+) (\d+)L(\d+) (\d+)/g)) {
      const [x, y, u, v] = movement.slice(1).map(Number)
      assert.ok([x, y, u, v].every(n => n >= 0 && n < 600))
      assert.ok(x !== u || y !== v, 'zero-length mark')
      if (last) travel += Math.hypot(last[0] - x, last[1] - y)
      ink += Math.hypot(x - u, y - v)
      last = [u, v]
      const points = [x + y * 600, u + v * 600].sort((a, b) => a - b)
      marks.push(colour + ' ' + points.join(' '))
    }
  }
  assert.ok(marks.length > 0)
  return { marks: marks.sort(), inks, ink: ink / 4000, travel: travel / 4000 }
}

export async function ink(ui) {
  const { el, touch, engine, tap, shot, choose, text, match, layout } = ui
  const verify = () =>
    layout([
      '#workbench',
      '#ticket',
      '#proofTitle',
      '#tripOptions',
      '#savedBox',
      '#proofs',
      '#benchControls',
      '#plotControls',
      '#workbench button',
      '#tools button',
      '#tools label',
    ])
  async function clip(kind) {
    await tap('#' + kind)
    const { name, bytes } = await saved(ui, '#svg', 'svg')
    assert.match(name, new RegExp(kind + '\\.svg$'))
    const report = inspect(bytes)
    const shown = Number((await text(kind === 'initial' ? '#regular' : '#short')).split(' ')[0])
    assert.ok(Math.abs(report.travel - shown) < 0.0051)
    return report
  }
  async function compare() {
    const a = await clip('initial')
    const b = await clip('route')
    assert.deepEqual(a.inks, b.inks)
    assert.deepEqual(a.marks, b.marks)
    assert.ok(Math.abs(a.ink - b.ink) < 1e-8)
    const savings = 100 * (1 - b.travel / a.travel)
    assert.ok(savings > 30, 'only ' + savings + ' percent saved')
    assert.ok(Math.abs(savings - parseFloat(await text('#saved'))) < 0.051)
    return {
      inks: a.inks,
      strokes: a.marks.length,
      ink: +a.ink.toFixed(3),
      initial: +a.travel.toFixed(3),
      route: +b.travel.toFixed(3),
      saved: +savings.toFixed(2),
    }
  }
  await verify()
  const crane = await compare()
  assert.equal(crane.inks.length, 2)
  await tap('#travel')
  await verify()
  await shot('travel')
  await tap('#plot')
  await ui.wait('#plot', /Pause|Пауза/)
  await ui.wait('#plotted', /\d/)
  await ui.page.waitForTimeout(540)
  await tap('#plot')
  await match('#plot', /Resume|Дальше/)
  await gauge(ui, '#scrub', 0.55)
  await verify()
  await shot('forward')
  const done = () => text('#plotted').then(x => Number(x.replace(/[^\d]/g, '')))
  const forward = await done()
  await gauge(ui, '#scrub', 0.2)
  const back = await done()
  assert.ok(back < forward)
  await tap('#compare')
  const box = await el('#plate').boundingBox()
  const p = t => [box.x + box.width * t, box.y + box.height * 0.52]
  if (touch && engine !== 'chromium') await ui.at(...p(0.66))
  else await stroke(ui, [p(0.2), p(0.41), p(0.66)])
  await shot('split')
  await tap('#compare')
  await choose('#hatch', 1)
  await choose('#pen', 2)
  await gauge(ui, '#pitch', 0.72)
  await gauge(ui, '#weight', 0.85)
  await shot('tone')
  await verify()
  const halftone = await compare()
  assert.equal(halftone.inks.length, 1)
  assert.notEqual(halftone.strokes, crane.strokes)
  async function upload(blank) {
    const [chooser] = await Promise.all([ui.page.waitForEvent('filechooser'), tap('#open')])
    await chooser.setFiles({ name: 'plate.png', mimeType: 'image/png', buffer: card(blank) })
  }
  await upload(true)
  await el('#svg:disabled').waitFor()
  await ui.wait('#plotted', /Empty|Пусто/)
  await choose('#pen', 0)
  await choose('#hatch', 0)
  await upload(false)
  await el('#svg:enabled').waitFor()
  const uploaded = await compare()
  assert.equal(uploaded.inks.length, 2)
  await verify()
  await shot('uploaded')
  return { crane, halftone, forward, back, uploaded }
}
