import assert from 'node:assert/strict'

// Place ice inside the bend, then reinforce both halves of the postal
// road. Collect each dropped satchel through its own on-map control.
const plans = [
  [
    [0, 3],
    [2, 2],
  ],
  [[0, 0]],
  [
    [0, 0],
    [1, 1],
  ],
  [
    [4, 3],
    [5, 1],
  ],
  [
    [2, 0],
    [4, 0],
    [1, 0],
  ],
  [
    [7, 3],
    [5, 0],
    [4, 0],
  ],
]
export async function frost({ page, el, tap, match, choose, shot, layout }) {
  await choose('#fast', 4)
  const check = () =>
    layout([
      '#depot',
      '#mailHint',
      '#mailStatus',
      '#wave',
      '#fast',
      '#build0',
      '#build1',
      '#build2',
    ])
  await check()
  await match('#build0', /2[.,]96/)
  await match('#build1', /2[.,]71/)
  let bags = 0
  for (const [index, orders] of plans.entries()) {
    for (const [plot, kind] of orders) {
      await tap('#post-' + plot)
      await tap(kind ? '#build' + (kind - 1) : '#improve')
    }
    await tap('#wave')
    const stop = Date.now() + 65000
    while (Date.now() < stop) {
      const bag = el('button[id^="bag-"]:visible').last()
      if (await bag.count()) {
        if (!bags) await shot('snow')
        await tap('#' + (await bag.getAttribute('id')))
        bags++
        continue
      }
      if (await el('.coach.end').isVisible()) break
      if (await el('#wave').isEnabled()) {
        const btn = await el('#wave').innerText()
        if (/^(Волна |Wave )\d/.test(btn)) break
      }
      await page.waitForTimeout(100)
    }
    await check()
    if (index === 2) await shot('halfway')
  }
  await match('#safeMail', /8\/8/)
  await match('#mailHint', /доставлена|delivered/)
  await shot('complete')
  assert.ok(bags >= 3)
  await tap('#wave')
  await match('#depot', /125 G/)
  return { waves: 6, bags, mail: 8 }
}
