// Read the actual downloadable schedule and its six-wire value-change dump.
// The assertions use the same visible controls as a player. They never call
// the planner or read its WebAssembly arrays.
import assert from 'node:assert/strict'
import { saved } from './game-tour-files.mjs'

const signals = ['writer_a', 'writer_b', 'busy', 'collision', 'valid', 'outside_window']
function trace(bytes, unit) {
  const text = bytes.toString('utf8')
  assert.ok(text.includes('$timescale ' + unit + ' ns $end'))
  for (const [i, name] of signals.entries())
    assert.ok(text.includes('$var wire 1 ' + 'abcdef'[i] + ' ' + name + ' $end'))
  const bits = Array(6).fill(null),
    frames = []
  for (const line of text.trim().split('\n')) {
    if (line.startsWith('#')) {
      const t = Number(line.slice(1))
      assert.ok(Number.isInteger(t) && t >= frames.length && t <= 64)
      while (frames.length < t) frames.push(bits.slice())
    } else if (/^[01][a-f]$/.test(line)) bits['abcdef'.indexOf(line[1])] = Number(line[0])
  }
  assert.equal(frames.length, 64)
  for (const [a, b, busy, collision, valid, late] of frames) {
    assert.equal(busy, a | b)
    assert.ok(!valid || (busy && !collision && !late))
  }
  assert.deepEqual(bits, [0, 0, 0, 0, 0, 0])
  return frames
}
export async function loop(ui) {
  const { page, el, tap, choose, text, shot, layout, match } = ui
  async function verify() {
    await layout()
    // Portrait controls use a vertical scroller. Every control has to fit
    // across it, and both ends of the page have to be reachable.
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll('#machine,#bus-display,#machine button,#machine select')]
        .filter(n => {
          const r = n.getBoundingClientRect()
          return (
            !r.width || r.left < -1 || r.right > innerWidth + 1 || n.scrollWidth > n.clientWidth + 1
          )
        })
        .map(n => n.id),
    )
    assert.deepEqual(clipped, [])
    for (const id of ['#export', '#pattern']) {
      await el(id).scrollIntoViewIfNeeded()
      const box = await el(id).boundingBox()
      assert.ok(box.y >= 0 && box.y + box.height <= page.viewportSize().height + 1)
    }
  }
  async function visibleSchedule() {
    return el('#tickets button').evaluateAll(tickets => ({
      starts: tickets.map(b => Number(b.getAttribute('aria-label').match(/starts at (\d+)/)[1])),
      locks: tickets.map(b => b.dataset.lock === 'true'),
    }))
  }
  const save = async () => (await saved(ui, '#save', 'json')).bytes
  const exportTrace = async () => (await saved(ui, '#export', 'vcd')).bytes
  const restore = async bytes => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), tap('#open')])
    await chooser.setFiles({
      name: 'shared-wire.json',
      buffer: bytes,
      mimeType: 'application/json',
    })
  }
  await verify()
  await match('#delivered', /22 \/ 45/)
  const before = trace(await exportTrace(), 10)
  assert.ok(before.some(frame => frame[3]))
  assert.equal(
    before.reduce((sum, frame) => sum + frame[4], 0),
    22,
  )
  await tap('#earlier')
  assert.equal(await el('#start').inputValue(), '1')
  await tap('#undo')
  assert.equal(await el('#start').inputValue(), '2')
  await tap('#fault')
  await match('#bus-problem', /Collision/)
  const totals = [45, 57, 61, 63],
    plans = []
  let solved
  for (const [scenario, total] of totals.entries()) {
    if (scenario) await choose('#pattern', scenario)
    if (scenario === 3) {
      assert.ok(await el('#apply').isDisabled())
      await match('#cost', /pinned/)
      await shot('deadlock')
      await tap('#tickets button:nth-child(2)')
      assert.equal(await el('#pin').getAttribute('aria-pressed'), 'true')
      await tap('#pin')
      assert.equal(await el('#pin').getAttribute('aria-pressed'), 'false')
    }
    await tap('#preview')
    assert.equal(await el('#preview').getAttribute('aria-pressed'), 'true')
    const cost = Number((await text('#cost')).match(/\d+$/)[0])
    assert.ok(cost > 0)
    await shot('planned-' + scenario)
    const raw = await visibleSchedule()
    await tap('#apply')
    assert.equal(await el('#machine').getAttribute('data-state'), 'solved')
    await match('#delivered', new RegExp(total + ' / ' + total))
    await choose('#unit', 100)
    const plan = await visibleSchedule()
    assert.equal(await el('#unit').inputValue(), '100')
    assert.equal(
      plan.starts.reduce((n, t, i) => n + Math.abs(t - raw.starts[i]), 0),
      cost,
    )
    if (scenario === 0) {
      assert.deepEqual(plan.starts, [1, 7, 16, 27, 31, 44, 51, 57])
      solved = await save()
      const restored = JSON.parse(solved)
      assert.equal(restored.format, 'veyra.bus.1')
      assert.equal(restored.scenario, scenario)
      assert.equal(restored.unit, 100)
      assert.deepEqual(restored.starts, plan.starts)
    }
    for (const [i, pinned] of raw.locks.entries())
      if (pinned) assert.equal(plan.starts[i], raw.starts[i])
    const vcd = await exportTrace()
    const events = trace(vcd, 100)
    assert.ok(
      events.every(
        ([a, b, busy, collision, valid, late]) =>
          a + b === busy && !collision && busy === valid && !late,
      ),
    )
    assert.equal(
      events.reduce((n, f) => n + f[4], 0),
      total,
    )
    plans.push({ total, cost, ticks: events.length })
    await verify()
    await tap('#undo')
    assert.deepEqual(await visibleSchedule(), raw)
  }
  await restore(solved)
  await ui.wait('#delivered', /45 \/ 45/)
  await restore(Buffer.from(JSON.stringify({ ...JSON.parse(solved), starts: [1000] })))
  await el('#message').waitFor()
  assert.deepEqual(await save(), solved)
  await shot('restored')
  return { plans, signals: signals.length, roundTrip: true, invalidImportPreserved: true }
}
