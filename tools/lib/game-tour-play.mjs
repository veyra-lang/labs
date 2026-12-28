import assert from 'node:assert/strict'
import { statSync } from 'node:fs'

export async function play({ page, el, tap, at, choose, match, wait, shot, layout }) {
  await el('#loading').waitFor({ state: 'hidden' })
  await layout(['.launch', '#play', '#demo', '#pair'])
  await tap('#pair')
  assert.equal(await el('#flightRole').inputValue(), 'pair')
  await tap('#teach')
  await el('#deploy:enabled').waitFor({ timeout: 30000 })
  await match('#networkTitle', /int8/)
  const compact = await el('#graph').innerHTML()
  const coefficient = await el('#weightInfo').innerText()
  const error = await el('#testError').innerText()
  await page.waitForTimeout(300)
  await shot('trained')
  await choose('#format', 'f32')
  await match('#networkTitle', /f32/)
  assert.notEqual(await el('#graph').innerHTML(), compact)
  assert.notEqual(await el('#weightInfo').innerText(), coefficient)
  assert.notEqual(await el('#testError').innerText(), error)
  await choose('#format', 'int8')
  assert.equal(await el('#graph').innerHTML(), compact)
  const [file] = await Promise.all([page.waitForEvent('download'), tap('#modelSave')])
  assert.equal(statSync(await file.path()).size, 244)
  await tap('#deploy')
  await el('#wingLine').waitFor()
  await layout(['#wingLine', '#progress', '#readout', '#rightHud'])
  let cuts = 0
  for (let i = 1; i <= 24; i++) {
    await wait('#gateN', new RegExp(' ' + String(i).padStart(2, '0') + ' / 24'))
    if (await el('#shortcut').isVisible()) {
      await tap('#shortcut')
      cuts++
      if (cuts === 1) await shot('shortcut')
    } else {
      // The marker is moving with the camera. Aim at its visible centre.
      const target = el('#target')
      await target.waitFor()
      assert.ok(await target.isEnabled())
      const box = await target.boundingBox()
      await at(box.x + box.width / 2, box.y + box.height / 2)
    }
    await el('#target[aria-pressed="true"]').waitFor({ timeout: 1700 })
    if (i === 2 || i === 12 || i === 22) await shot('gate-' + i)
  }
  await el('#stage[data-view=finish]').waitFor()
  await match('#modalHeading', /Finish|Финиш/)
  await match('#summary', /24 \/ 24/)
  await match('#summary', /450 (m|м)/)
  assert.equal(cuts, 5)
  await shot('finish')
  await tap('#replay')
  await wait('#sector', /REPLAY|ПОВТОР/)
  await tap('#pause')
  await tap('#menu')
  await tap('#ai')
  await choose('#flightRole', 'teacher')
  await tap('#deploy')
  await match('#auto', /Учитель|Teacher/)
  await tap('#pause')
  await tap('#menu')
  await tap('#demo')
  await match('#auto', /Автопилот|Autopilot/)
  return { paired: 24, cuts, savedMetres: 450, teacher: true, weightBytes: 244 }
}
