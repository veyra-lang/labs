import assert from 'node:assert/strict'
import validator from 'gltf-validator'
import { numericFile } from '../tests/sound-window-data.mjs'
const csv = data =>
  data
    .toString('utf8')
    .trim()
    .split(/\r?\n/)
    .map(line => line.split(','))
const png = data => {
  assert.equal(data.readUInt32BE(0), 0x89504e47)
  assert.equal(data.readUInt32BE(4), 0x0d0a1a0a)
  return [data.readUInt32BE(16), data.readUInt32BE(20)]
}
async function fractal({ id, click, download, upload, proof, pause, reveal, loc }) {
  await click(id === 'coral' ? '#ca-julia' : '#fb-p6')
  await pause(450)
  const first = await download('#fr-save')
  const parsed = JSON.parse(first)
  assert.equal(parsed.scene, id)
  await click('#restart')
  await pause(380)
  assert(!first.equals(await download('#fr-save')))
  await upload('#fr-open', 'preset.json', 'application/json', first)
  const last = await download('#fr-save')
  assert.deepEqual(JSON.parse(last), parsed)
  proof.roundtrip = true
  await loc('#fr-png:enabled').waitFor()
  proof.png = png(await download('#fr-png'))
}
export const demoPaths = {
  async network({ click, reveal, loc, upload, download, proof }) {
    const press = async sel => {
      await reveal(sel)
      await click(sel)
    }
    await press('#example-loss')
    await press('#retry')
    await press('button#skip')
    await press('#check-trace')
    await loc('#trace-state')
      .filter({ hasText: /Verified/ })
      .waitFor()
    await reveal('#save-trace')
    const data = await download('#save-trace')
    const log = JSON.parse(data)
    assert.equal(log.state.tick, 24)
    assert.equal(log.events[4].status, 'stale')
    assert.equal(log.events[4].retry, 9)
    await reveal('#import-trace')
    await upload('#import-trace', 'kite.json', 'application/json', data)
    await reveal('#save-trace')
    assert(data.equals(await download('#save-trace')))
    proof.roundtrip = true
  },
  async rpc({ click, reveal, loc, download, proof }) {
    await loc('body[data-phase="ready"]').waitFor()
    await reveal('#sample2')
    await click('#sample2')
    await reveal('#volume')
    await loc('#volume').selectOption('256')
    await reveal('#transport')
    await loc('#transport').selectOption('worker')
    await reveal('#run')
    await click('#run')
    await loc('body[data-phase="verified"]').waitFor({ timeout: 18000 })
    await reveal('#save')
    const report = JSON.parse(await download('#save'))
    assert.equal(report.rows.length, 2)
    for (const row of report.rows)
      assert.equal(row.verified, 3 * report.config.calls * report.config.count)
    proof.verifiedEach = report.rows[0].verified
  },
  async meet({ page, click, reveal, loc, proof, shot, pause, mobile }) {
    // Isolated local tabs. No physical input devices or external participants.
    await loc('#alias').fill('Frame')
    await click('#join')
    await loc('body[data-step="room"]').waitFor()
    await click('#invite')
    await loc('#invites[open]').waitFor()
    const url = new URL(await loc('#room-link').inputValue())
    assert(url.origin === new URL(page.url()).origin && url.hash.startsWith('#room=tab-'))
    await click('#invites [data-close]')
    const guest = await page.context().newPage()
    guest.setDefaultTimeout(7500)
    try {
      await guest.goto(url.href)
      const act = sel => (mobile ? guest.locator(sel).tap() : guest.locator(sel).click())
      await guest.locator('#alias').fill('Harbor')
      await act('#join')
      await guest.locator('body[data-step="waiting"]').waitFor()
      await page.bringToFront()
      await loc('#requests button[data-op=admit]').waitFor({ state: 'attached' })
      if (!(await loc('#requests button[data-op=admit]').isVisible())) await click('#review')
      await click('#requests button[data-op=admit]')
      await guest.locator('body[data-step="room"]').waitFor()
      if (await loc('#close-side').isVisible()) await click('#close-side')
      await act('#hand')
      await loc('.tile:not(.self) .raised:visible').waitFor()
      proof.guests = await loc('.tile:not(.self)').count()
      assert.equal(proof.guests, 1)
      for (const tab of [page, guest])
        for (const id of ['mic', 'camera', 'share'])
          assert.equal(await tab.locator('#' + id).getAttribute('aria-pressed'), 'false')
      await shot('admitted')
      await act('#leave')
      await loc('.tile:not(.self)').waitFor({ state: 'detached' })
      await click('#leave')
      await click('#confirm-action')
      await loc('body[data-step="entry"]').waitFor()
      proof.ended = true
    } finally {
      await guest.close()
    }
  },
  async sound({
    page,
    mobile,
    click,
    inspect,
    loc,
    upload,
    download,
    proof,
    shot,
    pause,
    reveal,
    swipe,
  }) {
    // Existing parser test fixture. It contains numeric sample codes and no recording.
    const fixture = numericFile()
    const { bytes, frames, sr, offset, align, value } = fixture
    await upload('#track', 'numeric.wav', 'audio/wav', bytes)
    await loc('#save:enabled').waitFor()
    assert.match(await loc('#recordFormat').textContent(), /44100/)
    await click('#windowEnd')
    await loc('#bounds').filter({ hasText: /3\.00/ }).waitFor()
    await pause(500)
    const pane = await loc('#extra').boundingBox()
    let b = await loc('#timePlot').boundingBox()
    if (b.y + b.height > pane.y + pane.height) {
      await swipe(pane.x + 6, pane.y + pane.height * 0.85, pane.x + 6, pane.y + pane.height * 0.27)
      b = await loc('#timePlot').boundingBox()
    }
    for (const seconds of [8, 10.5]) {
      const x = b.x + (b.width * seconds) / 12,
        y = b.y + (b.height * (360 - 60)) / 340
      assert(
        await page.evaluate(
          ([x, y]) => document.getElementById('timePlot').contains(document.elementFromPoint(x, y)),
          [x, y],
        ),
        'The spectrum must receive the input',
      )
      if (mobile) await page.touchscreen.tap(x, y)
      else await page.mouse.click(x, y)
      await pause(100)
    }
    await shot('selected')
    const get = async mode => {
      await reveal('#save', '#extra')
      await loc('#audition').selectOption(mode)
      await loc('#save:enabled').waitFor()
      return download('#save')
    }
    const source = await get('input')
    assert(source.equals(bytes))
    const result = await get('clean'),
      removed = await get('removed')
    assert.equal(result.length, bytes.length)
    assert.equal(removed.length, bytes.length)
    const lo = sr * 10,
      hi = sr * 14
    assert(result.subarray(0, offset + lo * align).equals(bytes.subarray(0, offset + lo * align)))
    assert(result.subarray(offset + hi * align).equals(bytes.subarray(offset + hi * align)))
    proof.channels = []
    for (let ch = 0; ch < 2; ch++) {
      let first = -1,
        last = -1,
        changed = 0
      for (let i = 0; i < frames; i++) {
        const original = value(bytes, i, ch),
          clean = value(result, i, ch)
        assert.equal(original, clean + value(removed, i, ch))
        if (clean !== original) {
          if (first < 0) first = i
          last = i
          changed++
        }
      }
      assert(changed > 1000 && first >= lo && last < hi)
      proof.channels.push({ first, last, changed })
    }
    proof.sampleRate = sr
    proof.bits = fixture.bits
    proof.reconstructedFrames = frames
  },
  async voice({ page, click, loc, upload, download, proof, shot, pause, reveal }) {
    const show = sel => reveal('#v-' + sel, sel.endsWith('-book') ? '#v-book-dialog' : '#extra')
    const tap = async sel => {
      await show(sel)
      await click('#v-' + sel)
    }
    const edit = async (sel, text) => {
      await tap(sel)
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.insertText(text)
      assert.equal(await loc('#v-' + sel).inputValue(), text)
    }
    const ready = async () => {
      await pause(220)
      await loc('#v-clip0:enabled').waitFor({ timeout: 8000 })
    }
    assert.equal(await loc('#v-word').textContent(), 'map')
    await tap('personal')
    for (const [clip, word, language] of [
      ['clip0', 'Stone', 'English'],
      ['clip1', '\u4eac\u90fd', 'Japanese'],
    ]) {
      await tap(clip)
      await show('slot')
      await loc('#v-slot').selectOption('-1')
      await edit('name', word)
      await edit('lang', language)
      for (let i = 0; i < 2; i++) {
        await tap('train')
        await ready()
        assert.equal(await loc('#v-word').textContent(), word)
      }
    }
    await tap('clip0')
    await show('slot')
    await loc('#v-slot').selectOption('0')
    await tap('examine')
    await ready()
    proof.decision = await loc('#v-result-title').textContent()
    assert.equal(await loc('#v-word').textContent(), 'Stone')
    await tap('library')
    await show('save-book')
    const book = await download('#v-save-book')
    const parsed = JSON.parse(book)
    assert.deepEqual(
      parsed.words.map(v => [v.word, v.examples.length]),
      [
        ['Stone', 2],
        ['\u4eac\u90fd', 2],
      ],
    )
    for (const row of parsed.words) for (const trace of row.examples) assert.equal(trace.length, 96)
    await page.reload()
    await loc('body[data-ready=true]').waitFor()
    await tap('library')
    await show('open-book')
    await upload('#v-open-book', 'words.json', 'application/json', book)
    await tap('accept-book')
    await tap('library')
    await show('save-book')
    assert(book.equals(await download('#v-save-book')))
    proof.roundtrip = true
  },
  async rows({ click, upload, download, proof }) {
    const fixture =
      'Hours,Power,Note\r\n1,2,"A, B"\r\n3,8,"1\n2"\r\n5,10,=not-formula\r\n7,0,\u4eac\u90fd\r\n'
    await upload('#open', 'sample.csv', 'text/csv', Buffer.from(fixture))
    await click('#clear')
    const result = (await download('#export')).toString('utf8')
    assert.equal(result, fixture.replace('=not-formula', "'=not-formula"))
    proof.rows = 4
    proof.formulaEscaped = true
  },
  async routes({ click, download, proof }) {
    await click('#jump')
    await click('#jump')
    await click('#minute')
    await click('#minute')
    const actual = rows => rows.filter(r => r[4] === 'actual')
    const order = async () => csv(await download('#export')).slice(1)
    const trace = async () => csv(await download('#track')).slice(1)
    const before = await order(),
      earlier = await trace()
    assert.equal(before.length, 9)
    const done = before.filter(r => r[8] === 'delivered')
    assert.equal(done.length, 4)
    await click('#bridge1')
    const after = await order(),
      revised = await trace()
    assert.deepEqual(
      after.filter(r => r[8] === 'delivered'),
      done,
    )
    assert.deepEqual(actual(revised), actual(earlier))
    assert.equal(actual(earlier).length, 26)
    for (const [, x, y, due, rider, , arrival, complete, phase] of after) {
      if (phase === 'unassigned') continue
      assert.equal(+arrival + 1, +complete)
      assert(+complete <= +due)
      for (const minute of [arrival, complete]) {
        const position = revised.find(([t, r]) => t === minute && r === rider)
        assert.deepEqual(position.slice(2, 4), [x, y])
      }
    }
    proof.completed = done.length
    proof.stablePositions = actual(revised).length
  },
  async orbit({ click, pause, download, proof }) {
    await click('#core')
    await pause(800)
    await click('#pause')
    const records = csv(await download('#orbit-csv')).slice(1)
    const stars = new Set()
    let maxDistance = 0
    for (const row of records) {
      const [, time, index, x, y, z, u, v, w, d, , , , t] = row.map(Number)
      assert(time >= t && Math.abs(Math.hypot(x - u, y - v, z - w) - d) < 1e-8)
      maxDistance = Math.max(maxDistance, d)
      stars.add(index)
    }
    assert(maxDistance > 0 && stars.size > 0)
    proof.stars = stars.size
    proof.rows = records.length
    proof.separation = maxDistance
    proof.png = png(await download('#save'))
  },
  async attention({ loc, download, proof }) {
    const table = async () =>
      csv(await download('#save'))
        .slice(1)
        .map(row => row.slice(1).map(Number))
    const masked = await table()
    await loc('#mask').selectOption('0')
    const unmasked = await table()
    for (const m of [masked, unmasked]) {
      assert.equal(m.length, 8)
      for (const r of m) {
        assert.equal(r.length, 8)
        assert(Math.abs(1 - r.reduce((a, b) => a + b, 0)) < 1e-6)
      }
    }
    assert(masked.every((r, i) => r.slice(i + 1).every(v => v === 0)))
    assert(unmasked.every(r => r.every(v => v > 0)))
    proof.normalized = 16
    proof.futureBlocked = true
  },
  async loom({ click, download, proof }) {
    const a = await download('#csv')
    await click('#invert')
    const b = await download('#csv')
    const bits = f => csv(f).flat().map(Number)
    const old = bits(a),
      updated = bits(b)
    assert.equal(old.length, 256)
    assert(updated.every((v, i) => v === 1 - old[i]))
    proof.inverted = updated.length
    proof.png = png(await download('#png'))
    await click('#undo')
    assert(a.equals(await download('#csv')))
  },
  async link({ click, reveal, loc, inspect, download, upload, pause, proof }) {
    await click('#probe')
    await loc('#message').filter({ hasText: /#41/ }).waitFor()
    await loc('#transport').selectOption('tab')
    await click('#connect')
    await pause(600)
    await reveal('#timeline', '#tools')
    await click('#timeline')
    const save = async () => {
      await reveal('#echo-save', '#echo-log')
      return download('#echo-save')
    }
    const local = JSON.parse(await save())
    assert.equal(local.transport, 'MessageChannel')
    proof.echoed = local.samples.filter(row => Number.isFinite(row.elapsed)).length
    assert(proof.echoed > 4)
    await reveal('#echo-reorder', '#echo-log')
    await click('#echo-reorder')
    assert.equal(await loc('#echo-log .stale').count(), 2)
    const trace = await save()
    assert.equal(JSON.parse(trace).samples.length, 12)
    await reveal('#echo-order', '#echo-log')
    await click('#echo-order')
    assert.equal(await loc('#echo-log .stale').count(), 0)
    await reveal('#echo-import', '#echo-log')
    await upload('#echo-import', 'trace.json', 'application/json', trace)
    assert.equal(await loc('#echo-log .stale').count(), 2)
    assert(trace.equals(await save()))
    proof.roundtrip = true
  },
  async draw({ click, loc, download, upload, proof, reveal }) {
    const save = async () => {
      await click('#sheet-file')
      await reveal('#save-sheet', '#project-dialog')
      return download('#save-sheet')
    }
    const original = await save()
    proof.blocks = JSON.parse(original).items.length
    assert(proof.blocks > 0)
    await click('#blank')
    await click('#sheet-file')
    await reveal('#open-sheet', '#project-dialog')
    await upload('#open-sheet', 'sheet.json', 'application/json', original)
    await reveal('#accept-sheet', '#project-dialog')
    await click('#accept-sheet')
    assert(original.equals(await save()))
    proof.roundtrip = true
    const svg = (await download('#export')).toString()
    assert.match(svg, /^<svg/)
    proof.shapes = (svg.match(/id="shape\d+"/g) ?? []).length
    assert.equal(proof.shapes, proof.blocks)
    const model = await download('#weights')
    assert.equal(model.subarray(0, 4).toString(), 'VYN1')
  },
  async ink({ click, loc, download, proof }) {
    const recover = data => {
      let lastX = 0,
        lastY = 0,
        distance = 0
      const strokes = []
      for (const group of data.toString().matchAll(/<path stroke="([^"]*)" d="([^"]*)"/g)) {
        for (const entry of group[2].matchAll(/M(-?\d+) (-?\d+)L(-?\d+) (-?\d+)/g)) {
          const [x, y, u, v] = entry.slice(1).map(Number)
          assert(x !== u || y !== v)
          if (strokes.length) distance += Math.hypot(x - lastX, y - lastY)
          strokes.push(
            group[1] +
              ':' +
              [
                [x, y],
                [u, v],
              ]
                .sort()
                .join(';'),
          )
          lastX = u
          lastY = v
        }
      }
      return { strokes: strokes.sort(), distance: distance / 4000 }
    }
    await click('#initial')
    const first = recover(await download('#svg'))
    await click('#route')
    const short = recover(await download('#svg'))
    assert(first.strokes.length > 100)
    assert.deepEqual(short.strokes, first.strokes)
    const saved = 100 * (1 - short.distance / first.distance)
    assert(saved > 30)
    proof.route = {
      count: short.strokes.length,
      first: first.distance,
      short: short.distance,
      saved,
      text: await loc('#saved').textContent(),
    }
  },
  async islet({ click, loc, pause, download, proof }) {
    const variants = []
    for (const mode of [0, 1, 2]) {
      await click('[data-coast-mode="' + mode + '"]')
      await pause(220)
      await loc('#coast-glb:enabled').waitFor()
      const mesh = await download('#coast-glb')
      assert.equal(mesh.readUInt32LE(0), 0x46546c67)
      const report = await validator.validateBytes(new Uint8Array(mesh))
      assert.equal(report.issues.numErrors, 0)
      assert.equal(report.issues.numWarnings, 0)
      variants.push([report.info.totalTriangleCount, report.info.totalVertexCount])
    }
    const [block, coarse, smooth] = variants
    // Equal surfaces have the same triangle count. Smooth mode shares
    // vertices along normals, whereas block mode emits a vertex per corner.
    assert.equal(block[0], smooth[0])
    assert.equal(block[1], 3 * block[0])
    assert(smooth[1] < block[1] && coarse[0] < smooth[0])
    proof.geometry = variants
  },
  coral: fractal,
  bulb: fractal,

  async wind({ click, loc, inspect, reveal, proof, download, shot, pause }) {
    await reveal('#compare', '#tools')
    await click('#compare')
    await loc('#wind-csv:visible').waitFor({ timeout: 35000 })
    await reveal('#wind-csv', '#tools')
    await pause(140)
    await shot('comparison')
    const rows = csv(await download('#wind-csv')).slice(1)
    assert.equal(rows.length, 24)
    const totals = {}
    for (const [i, row] of rows.entries()) {
      assert.equal(row[0], i < 12 ? 'A' : 'B')
      assert.equal(+row[1], i < 12 ? 0 : 401)
      assert.equal(+row[9], 750 + (i % 12) * 30)
      assert(+row[10] <= +row[11] && +row[12] === 0)
      const t = (totals[row[0]] ??= { sum: 0, peak: 0 })
      t.sum += +row[10]
      t.peak = Math.max(t.peak, +row[11])
    }
    const change = k => ((totals.B[k] / totals.A[k] - 1) * 100).toFixed(1)
    proof.delta = { average: change('sum'), peak: change('peak') }
    proof.numbers = await loc('.comparison:visible').innerText()
    assert(proof.numbers.includes(proof.delta.average + '%'))
    assert(proof.numbers.includes(proof.delta.peak + '%'))
    await reveal('#save', '#tools')
    proof.png = png(await download('#save'))
  },
  async stack({ click, loc, inspect, proof, download, shot, pause }) {
    const summary = () => loc('.stack-summary').textContent()
    proof.before = await summary()
    const base = await download('#save')
    for (let i = 1; i <= 8; i++) await click('.exposure:nth-of-type(' + i + ')')
    await click('#show-mask')
    await shot('mask')
    const mask = await download('#mask-png')
    await click('#show-mask')
    const moved = await download('#save')
    assert(!base.equals(moved))
    assert(!mask.equals(moved))
    assert.deepEqual(png(base), [720, 405])
    assert.deepEqual(png(mask), [720, 405])
    proof.after = await summary()
    assert.notEqual(proof.before, proof.after)
    await click('.exposure:nth-of-type(5)')
    assert(base.equals(await download('#save')))
    proof.roundtrip = true
  },
}
