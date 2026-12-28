import assert from 'node:assert/strict'

// Use the printed angles and the centres of two visible station badges.
// The chart is a square with north at the top.
async function intersection(ui) {
  const fix = []
  for (const id of ['#station-0', '#station-1']) {
    const rect = await ui.el(id).boundingBox()
    const degrees = parseInt(await ui.text(id + ' span'))
    const angle = (degrees * Math.PI) / 180
    fix.push({
      x: rect.x + rect.width / 2,
      y: rect.y + rect.height / 2,
      u: Math.sin(angle),
      v: -Math.cos(angle),
    })
  }
  const [a, b] = fix
  const d = ((b.x - a.x) * b.v - (b.y - a.y) * b.u) / (a.u * b.v - a.v * b.u)
  return [a.x + d * a.u, a.y + d * a.v]
}

export async function radio(ui) {
  const { el, touch, at, tap, match, text, wait, shot, layout } = ui
  const checks = () => layout(['#radioGuide', '#chartArea', '#case', '#file', '.range', '.fine'])
  const reports = []
  async function decode() {
    for (let i = 0; i < 3; i++) {
      await tap('#peak-' + i)
      await el('#peak-' + i + '[aria-pressed=true]').waitFor({ state: 'attached' })
    }
    const azimuths = await el('.bearingMark span').allInnerTexts()
    for (const angle of azimuths) assert.match(angle, /^\d+°$/)
    reports.push(azimuths.join(' '))
  }
  await checks()
  const times = []
  for (let n = 0; n < 5; n++) {
    if (n) await tap('#file')
    await decode()
    if (!n) {
      await wait('#radioGuide', /пересечение|intersection/)
      await shot('bearings')
      await at(...(await intersection(ui)))
      await wait('#radioGuide', /Судно найдено|Vessel located/)
      const frozen = await el('#dial').inputValue()
      assert.ok(await el('#dial').isDisabled())
      const face = await el('#canvas').boundingBox()
      await at(face.x + face.width * 0.28, face.y + face.height * 0.19)
      if (!touch) {
        await ui.page.mouse.wheel(0, -1)
        await ui.page.keyboard.press('ArrowRight')
      }
      assert.equal(await el('#dial').inputValue(), frozen)
    } else {
      await tap('#file')
      await decode()
      await wait('#radioGuide', /Увеличь время|Add time/)
      await checks()
      if (n === 1) await shot('forecast')
      const track = await el('#eta').boundingBox()
      await at(track.x + track.width * 0.41, track.y + track.height / 2)
      for (let j = 0; j < 56; j++) {
        const guide = await text('#radioGuide')
        if (/на окружности|on range circle/.test(guide)) break
        await tap(/Увеличь|Add time/.test(guide) ? '#plus' : '#minus')
      }
      await match('#radioGuide', /на окружности|on range circle/)
      times.push(await text('label:has(#eta) output'))
      if (n === 1) await shot('intercept')
      await tap('#file')
      await wait('#radioGuide', /Перехват через|Intercept in|Все пять судов|All five vessels/)
      assert.ok(await el('#eta').isDisabled())
    }
    assert.ok((await el('#minus').isDisabled()) && (await el('#plus').isDisabled()))
    await checks()
  }
  await match('#radioGuide', /Все пять судов|All five vessels/)
  await shot('home')
  return { reports, times, located: 5 }
}
