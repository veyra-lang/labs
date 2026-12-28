import assert from 'node:assert/strict'
import { statSync } from 'node:fs'

// With --explore the player ignores Route. Read the visible compass and
// the four gold arrows, take an unvisited corridor, and backtrack at a
// dead end. Each new tape invalidates the remembered graph.
function explorer() {
  const visited = new Set(),
    trail = []
  let stage = -1
  const offsets = [-16, 1, 16, -1]
  return async ({ text, el }, buttons) => {
    const [direction, file, row] = (await text('#compass')).match(/[NESWСВЮЗ]|[A-P]|[0-9]{2}/g)
    const facing = 'NESWСВЮЗ'.indexOf(direction) % 4
    const here = file.charCodeAt(0) - 65 + Number(row) * 16
    const phase = Number((await text('#tally'))[0])
    if (phase !== stage) {
      stage = phase
      visited.clear()
      trail.length = 0
    }
    visited.add(here)
    for (const d of [0, 1, 3, 2]) {
      const next = here + offsets[(facing + d) % 4]
      if (visited.has(next) || !(await el(buttons[d] + '.open').count())) continue
      if (d !== 0) return d
      trail.push(here)
      return 0
    }
    const previous = trail.at(-1)
    assert.notEqual(previous, undefined)
    const d = (offsets.indexOf(previous - here) - facing + 4) % 4
    if (!d) trail.pop()
    return d
  }
}

export async function maze(ui) {
  const { page, el, tap, match, shot, layout, choose, explore } = ui
  const check = () =>
    layout([
      '#camTop',
      '#objective',
      '#navigation',
      '#transport',
      '#direction',
      '#deckCode',
      '#compass',
    ])
  const settled = () =>
    el('#camcorder[data-moving="false"]:visible,#evacuation:visible').first().waitFor()
  const buttons = ['#advance', '#rightTurn', '#turnBack', '#leftTurn']
  await check()
  await tap('#chalk')
  await match('#chalkTag', /01/)
  await tap('#turnBack')
  await settled()
  assert.ok(await el('#advance').isDisabled())
  await shot('lift')
  await tap('#turnBack')
  await settled()
  await tap('#floorPlan')
  await shot('map')
  await tap('#resumeWalk')
  await tap('#vhs')
  assert.equal(await el('#vhs').getAttribute('aria-pressed'), 'false')
  await tap('#vhs')
  if (!explore) await tap('#guide')
  const navigate = explorer()
  let moves = 0,
    tapes = 0
  while (!(await el('#evacuation').isVisible()) && moves++ < 1250) {
    if (explore) await tap(buttons[await navigate(ui, buttons)])
    else await tap('#moveCluster .suggested')
    await settled()
    if (await el('#evacuation').isVisible()) break
    const n = Number((await ui.text('#tally'))[0])
    if (n === tapes) continue
    tapes = n
    await check()
    await shot('fold-' + n)
    await tap('#chalk')
    if (n === 2) {
      await tap('#floorPlan')
      await shot('redrawn')
      await tap('#resumeWalk')
    }
  }
  assert.equal(tapes, 3)
  await el('#evacuation').waitFor()
  await shot('escaped')
  const metrics = await el('#reading dd').allTextContents()
  const [file] = await Promise.all([page.waitForEvent('download'), tap('#savePlan')])
  assert.ok(statSync(await file.path()).size > 4096)
  await tap('#nextFloor')
  await choose('#floorSize', 16)
  await el('#floorCode').fill('0101')
  await tap('#enterFloor')
  await match('#levelNo', /0101/)
  await match('#tally', /0 \/ 3/)
  await check()
  return { moves, tapes, steps: metrics[0], guided: metrics[3], newFloor: true }
}
