import assert from 'node:assert/strict'
import { cardTrial } from './game-tour-card-trial.mjs'
export async function cards(ui) {
  const { page, tap, match, shot, layout, el } = ui
  const check = () => layout(['.tableHit', '#council', '#gifts', '#codex'])
  const pick = async name => {
    const button = page.getByRole('button', { name })
    if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await button.tap()
    else await button.click()
  }
  await check()
  await pick(/Сталь|Steel/)
  await tap('#undoCard')
  for (let act = 0; act < 3; act++) {
    await pick(/Указ|Edict/)
    await el('#council[open]').waitFor()
    if (act > 0) assert.ok(await el('#law-2').isDisabled())
    if (act === 2) {
      assert.ok(await el('#law-3').isDisabled())
      await shot('inherited')
    }
    await tap(act === 2 ? '#law-1' : '#law-3')
    await pick(/Длинный лук|Longbow/)
    await pick(/Сталь|Steel/)
    await tap('#endTurn')
    await pick(/Чужое время|Borrow time/)
    if (act > 0) await pick(/Сталь|Steel/)
    if (act < 2) {
      await tap('#inherit')
      await tap('#law-1')
      await match('#gift1', /без лечения|without healing/)
      await tap(act === 0 ? '#law-2' : '#law-3')
      await check()
      await shot('seal-' + act)
      await tap('#gift1')
      await el('#endTurn').waitFor()
      await shot('court-' + act)
    }
  }
  await el('#newCampaign').waitFor()
  await shot('crown')
  await tap('#newCampaign')
  await el('#endTurn').waitFor()
  await check()
  const trial = ui.trials ? await cardTrial(ui) : undefined
  return { audiences: 3, inheritances: 2, edicts: 3, ending: 'crown', trial }
}
