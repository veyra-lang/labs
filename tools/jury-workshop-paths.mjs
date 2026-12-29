import assert from 'node:assert/strict'
import { entries, route } from '../web/workshop/entries.mjs'

const rows = data =>
  data
    .toString('utf8')
    .trimEnd()
    .split(/\r?\n/)
    .map(line => line.split(','))
const sum = items => items.reduce((a, b) => a + b, 0)
const number = text => Number(text.replace(/[^\d.-]/g, ''))

// Use the public labels on each standalone page. Inspect exports in a
// separate JS process. These checks do not import the algorithms under test.
const actions = {
  async sheet({ save, tap, metric }) {
    const was = number(await metric('Batch total'))
    await tap('Raise batch price by $1')
    const after = number(await metric('Batch total'))
    const prices = rows(await save('Save batch CSV'))
      .slice(1)
      .map(row => row.map(Number))
    assert.equal(prices.length, 128)
    for (const [, rate, count, subtotal, total] of prices) {
      assert.equal(subtotal, rate * count)
      assert.equal(total, subtotal + rate)
    }
    assert.equal(sum(prices.map(r => r[4])), after)
    assert.equal(after - was, sum(prices.map(r => r[2] + 1)))
    return { was, after, quotes: prices.length }
  },
  async series({ expand, tap, sample, save, metric }) {
    await expand('Use your own frame times')
    await sample.locator('textarea').fill('7, 17, -, 12, 17')
    await tap('Load trace')
    assert.equal(await metric('Index'), '1')
    assert.equal(await metric('Missing'), '1')
    const bins = rows(await save('Save visible bins')).slice(1)
    assert.equal(bins.length, 5)
    assert.equal(bins[2].at(-1), '1')
    assert.equal(+bins[1][3], 17)
    assert.equal(+bins[4][3], 17)
    return { peak: 17, earliest: 1, gaps: 1 }
  },
  async graph({ expand, tap, sample, json, metric }) {
    await expand('Map your own imports')
    await sample
      .locator('textarea')
      .fill('North -> Delta\nDelta -> East\nEast -> Delta\nEast -> South')
    await tap('Apply links')
    await sample.getByLabel('Changed module', { exact: true }).selectOption({ label: 'Delta' })
    const graph = await json('Save graph JSON')
    assert.equal(await metric('Cyclic modules'), '2')
    assert.deepEqual(graph.cycles.flat().sort(), ['Delta', 'East'])
    assert.equal(graph.affected.length, 2)
    return { cycles: graph.cycles, downstream: graph.affected.length }
  },
  async vectors({ tap, save }) {
    const first = rows(await save('Save ranking CSV')).slice(1)
    await tap('Double all features')
    const second = rows(await save('Save ranking CSV')).slice(1)
    assert.equal(second.length, 10)
    for (const [i, row] of second.entries()) {
      const features = row.slice(3, 7).map(Number),
        request = row.slice(7).map(Number)
      const score =
        sum(features.map((x, j) => x * request[j])) /
        (Math.hypot(...features) * Math.hypot(...request))
      assert(Math.abs(+row[2] - score) < 1e-6)
      assert.deepEqual(row.slice(0, 3), first[i].slice(0, 3))
    }
    return { ranks: second.length, scaleInvariant: true }
  },
  async text({ tap, expand, sample, json }) {
    await expand('Replace the corpus')
    await sample.locator('textarea').fill('Αβγδε λ κλμν\nΑβγδεζ πρτ ωψχφυ\nΚλμν κλμν')
    await tap('Index documents')
    await sample.locator('input[type="search"]').fill('κλμν')
    const log = await json('Save matches JSON')
    assert.equal(log.documents, 3)
    assert.equal(log.matches.length, 2)
    assert.equal(log.matches[0].text, 'Κλμν κλμν')
    assert(log.matches[0].score > log.matches[1].score)
    return { documents: 3, matches: 2, query: log.query }
  },
  async join({ tap, json }) {
    const before = await json('Save join audit')
    await tap('Keep first payment per ID')
    const reduced = await json('Save join audit')
    assert.equal(before.rows, 8)
    assert.equal(reduced.rows, 4)
    for (const report of [before, reduced]) {
      assert.equal(sum(report.groups.map(g => g.orders * g.payments)), report.rows)
      assert.equal(report.pairs.length, report.rows)
    }
    await tap('Undo')
    assert.deepEqual(await json('Save join audit'), before)
    return { before: before.rows, after: reduced.rows, restored: true }
  },
  async diff({ tap, save, json }) {
    await tap('Try mixed endings')
    const before = (await save('Download original')).toString()
    const after = (await save('Download edited')).toString()
    const edits = await json('Save edit script')
    const version = ignored =>
      edits
        .filter(line => line.op !== ignored)
        .map(line => line.text)
        .join('')
    assert.equal(version('insert'), before)
    assert.equal(version('remove'), after)
    assert.notEqual(before, after)
    return { changes: edits.length, restored: true }
  },
  async atlas({ json, save }) {
    const atlas = await json('Save JSON')
    const image = await save('Save PNG')
    assert.equal(image.readUInt32BE(0), 0x89504e47)
    assert.equal(image.readUInt32BE(16), atlas.width)
    assert.equal(image.readUInt32BE(20), atlas.height)
    assert.equal(atlas.sprites.length, 46)
    for (const [i, a] of atlas.sprites.entries()) {
      assert(
        a.x >= 0 &&
          a.y >= 0 &&
          a.width > 0 &&
          a.height > 0 &&
          a.x + a.width <= atlas.width &&
          a.y + a.height <= atlas.height,
      )
      for (const b of atlas.sprites.slice(0, i)) {
        assert(
          a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y,
        )
      }
    }
    return { sheet: [atlas.width, atlas.height], rectangles: atlas.sprites.length }
  },
  async rig({ tap, json }) {
    await tap('Target pose')
    const pose = await json('Save pose JSON')
    assert.equal(pose.blend, 1)
    assert.equal(pose.matrices.length, 15)
    for (const {
      transform: [a, b, c, d, x, y],
    } of pose.matrices) {
      assert(Math.abs(a * d - b * c - 1) < 1e-5)
      assert(Math.abs(a * c + b * d) < 1e-5)
      assert(Number.isFinite(x + y))
    }
    await tap('Reset pose')
    const reset = await json('Save pose JSON')
    assert.notDeepEqual(reset.matrices, pose.matrices)
    return { joints: pose.matrices.length, changed: true }
  },
  async profile({ json }) {
    const report = await json('Save comparison')
    const { inputs, locations } = report
    for (const [i, name] of ['before', 'after'].entries())
      assert.equal(sum(locations.map(row => row[name])), inputs[i].micros)
    for (const item of locations) assert.equal(item.after - item.before, item.delta)
    const addresses = locations.filter(row => row.name === 'mesh').map(row => row.column)
    assert.equal(new Set(addresses).size, 2)
    return {
      functions: locations.length,
      inputs: inputs.map(row => row.micros),
      columns: addresses,
    }
  },
  async renderer({ sample, press, tap, save }) {
    await press(sample.locator('.tag').first())
    await tap('Rotate keys')
    const tag = await sample.locator('.tag').nth(1).innerText()
    assert.equal(tag, 'A · 1')
    const points = rows(await save('Save points CSV')).slice(1)
    assert.equal(points.length, 320)
    assert(points.every(([k, x, y], i) => +k === i + 1 && +x === i && Number.isFinite(+y)))
    return { counter: tag, points: points.length }
  },
}
export const workshopURLs = Object.fromEntries(
  entries.map(([id]) => ['work-' + id, 'workshop/' + route(id)]),
)
export const workshopPaths = Object.fromEntries(
  entries.map(([id]) => [
    'work-' + id,
    async ui => {
      const { mobile, loc, proof, download, reveal } = ui
      const sample = loc('#sample')
      await loc('#sample[data-view="' + id + '"]').waitFor()
      const button = label => sample.getByRole('button', { name: label, exact: true })
      const press = async target => {
        proof.gestures.push(['press', (await target.textContent()).slice(0, 60)])
        if (mobile) await target.tap()
        else await target.click()
      }
      async function save(label) {
        const selector = '#sample button:text-is("' + label + '")'
        await reveal(selector)
        return download(selector)
      }
      proof.result = await actions[id]({
        sample,
        press,
        tap: label => press(button(label)),
        save,
        json: async label => JSON.parse(await save(label)),
        expand: label => press(sample.locator('summary').filter({ hasText: label }).first()),
        metric: label => sample.locator('[data-metric="' + label + '"] strong').textContent(),
      })
    },
  ]),
)
