import assert from 'node:assert/strict'
import { statSync } from 'node:fs'

// These are the visible mirror coordinates on the 7 × 7 panes. No hint
// button, script state or private solution is used while playing.
const turns = [
  ['C3', 'F3'],
  ['B2', 'E2', 'E4', 'B6'],
  ['E2', 'B4', 'E6'],
  ['C3', 'D4', 'F4', 'D6'],
  ['C2', 'E3', 'C4', 'D7'],
  ['F1', 'C2', 'E3', 'F3', 'C5', 'F5'],
  ['E2', 'C4', 'E4', 'G5', 'C6', 'D7'],
  ['D2'],
  ['E1', 'F3', 'F5', 'E7'],
]
export async function glass({ page, tap, match, wait, shot, layout, el, type }) {
  if (type === 'small' || type === 'phone') {
    const opening = await page.locator('body').innerText()
    assert.match(opening, /Коснись зеркала|Tap a mirror/, 'first touch instruction')
    assert.match(opening, /красное окно|red pane/, 'first visible objective')
    await layout(['#paneLesson'])
  }
  const turn = id => tap('#tile-' + id)
  const check = () => layout(['#mirrorGrid', '#timeGuide', '#room', '#pulse', '#advance'])
  for (const [stage, steps] of turns.entries()) {
    await check()
    for (const id of steps) await turn(id)
    if (stage < 7) {
      assert.ok(await el('#advance').isEnabled())
      if (stage === 2) {
        await tap('#undo')
        assert.ok(await el('#advance').isDisabled())
        await turn(steps.at(-1))
      }
      await tap('#advance')
    } else if (stage === 7) {
      await tap('#pulse')
      await wait('#timeHelp', /не совпали|missed/)
      assert.ok(await el('#advance').isDisabled())
      for (let i = 0; i < 5; i++) await turn('G6')
      await match('#arrivalTimes', /R 8.*B 8/s)
      await tap('#pulse')
      await el('#fresco:visible').waitFor()
      await tap('#newGlass')
    } else {
      for (let i = 0; i < 3; i++) await turn('G3')
      for (let i = 0; i < 2; i++) await turn('A7')
      await check()
      await match('#arrivalTimes', /R 9.*G 9.*B 9/s)
      await shot('aligned')
      await tap('#pulse')
      await page.waitForTimeout(875)
      await shot('flight')
      await el('#fresco:visible').waitFor()
      await match('#frescoTitle', /девять|nine/)
      await shot('rosette')
    }
  }
  const [file] = await Promise.all([page.waitForEvent('download'), tap('#saveGlass')])
  const bytes = statSync(await file.path()).size
  assert.ok(bytes > 50000)
  await tap('#closeGlass')
  await tap('#undo')
  assert.ok(await el('#advance').isDisabled())
  return { chambers: 9, missedPulse: true, aligned: 9, savedBytes: bytes, hints: 0 }
}
