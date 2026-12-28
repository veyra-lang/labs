// Play the same numbered deal twice through the visible hand. The first
// different choice is the second court gift. Both victories take seven
// turns, so the remaining health decides which route wins.
import assert from 'node:assert/strict'
import { compile, instantiate } from '../../src/index.mjs'
import { saved } from './game-tour-files.mjs'

export async function cardTrial(ui) {
  const { page, el, tap, match, shot, touch, layout } = ui
  const desk = '#courtDesk '
  const show = async () => {
    await tap('#challenges')
    await el('#courtDesk[open]').waitFor()
    assert(await el('#courtDesk').evaluate(d => d.scrollWidth <= d.clientWidth + 1))
  }
  const hide = () => tap(desk + '[data-close]')
  const record = () => saved(ui, desk + '[data-save]', 'json')
  const upload = async bytes => {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      tap(desk + '[data-open]'),
    ])
    await chooser.setFiles({ name: 'court.json', mimeType: 'application/json', buffer: bytes })
  }
  const pick = async name => {
    const button = page.getByRole('button', { name }).and(page.locator('[aria-disabled="false"]'))
    await button.waitFor()
    assert.equal(await button.getAttribute('aria-disabled'), 'false')
    if (touch) await button.tap()
    else await button.click()
  }
  const bow = () => pick(/^(Длинный лук|Longbow)/)
  const steel = () => pick(/^(Сталь|Steel)/)
  const borrow = () => pick(/^(Чужое время|Borrow time)/)
  const finish = () => tap('#endTurn')
  async function decree(n) {
    await pick(/^(Указ|Edict)/)
    await tap('#law-' + n)
  }
  async function seal(n, gift) {
    await tap('#inherit')
    await tap('#law-' + n)
    await tap('#gift' + gift)
  }
  let partial
  async function crown(health) {
    await match('#courtLine', /0001/)
    await steel()
    await borrow()
    await finish()
    if (!health) {
      await show()
      partial = await record()
      assert.equal(JSON.parse(partial.bytes).result.turns, 1)
      await hide()
      await shot('trial-decree')
    }
    await bow()
    await decree(3)
    await steel()
    await seal(3, 1)
    await steel()
    await borrow()
    await finish()
    await steel()
    await bow()
    await seal(2, health ? 0 : 1)
    await decree(1)
    await bow()
    await finish()
    await borrow()
    await steel()
    await finish()
    if (health) await bow()
    else await steel()
    await el('#newCampaign').waitFor()
    await layout(['#courtLine', '#challenges', '#newCampaign'])
    await shot(health ? 'trial-higher' : 'trial-win')
  }
  await show()
  await shot('trial-picker')
  await tap('#today')
  const today = Number(await el('#trialNumber').inputValue())
  assert(today >= 1 && today <= 1000)
  await el('#trialNumber').fill('1001')
  await tap('#dealTrial')
  await match('#codeError', /1000/)
  await el('#trialNumber').fill('0001')
  await el('#trialNumber').press('Enter')
  await crown(false)
  await show()
  const file = await record()
  const proof = await saved(ui, desk + '[data-proof]', 'vey')
  ui.evidence('rival.json', file.bytes)
  ui.evidence('rival.vey', proof.bytes)
  const recordData = JSON.parse(file.bytes)
  assert.equal(recordData.format, 'veyra.court.1')
  assert.equal(recordData.trial, 1)
  assert.equal(recordData.result.outcome, 2)
  assert.equal(recordData.result.turns, 7)
  assert.equal(recordData.result.hp, 13)
  for (const optimize of [true, false]) {
    const module = compile(proof.bytes.toString(), { optimize, tests: true })
    const t = module.manifest.tests.at(-1)
    const vm = instantiate(module)
    vm.call(t.name)
    assert.equal(vm.exports.courtReplay(), 13)
  }
  const altered = structuredClone(recordData)
  altered.result.hp++
  for (const bad of [Buffer.from(JSON.stringify(altered)), Buffer.alloc(96 * 1024 + 1)]) {
    await upload(bad)
    await el(desk + '[data-problem]').waitFor()
    await shot('trial-rejected')
    await hide()
    await show()
    assert(await el(desk + '[data-problem]').isHidden())
    assert.deepEqual((await record()).bytes, file.bytes)
  }
  await upload(file.bytes)
  await el('#courtMatch').waitFor()
  await match('#courtWinner', /Ничья|Tie/)
  await match('#courtFirst', /Все решения совпали|Every choice matched/)
  await tap('#playRival')
  await crown(true)
  await show()
  await match('#courtWinner', /Твоя победа|You win/)
  await match('#courtFirst', /13/)
  await match('#courtCurrent', /18/)
  await match('#courtOther', /13/)
  await el('#courtMatch').scrollIntoViewIfNeeded()
  await shot('trial-compare')
  const winner = await record()
  ui.evidence('winner.json', winner.bytes)
  const better = JSON.parse(winner.bytes)
  assert.equal(better.result.turns, 7)
  assert.equal(better.result.hp, 18)
  await upload(partial.bytes)
  await ui.wait('#courtOther', /Ходов 1|Turns 1/)
  await tap('#resumeRival')
  await show()
  assert.deepEqual((await record()).bytes, partial.bytes)
  await hide()
  await tap('#undoCard')
  await show()
  assert.equal(JSON.parse((await record()).bytes).result.turns, 0)
  await tap('#classic')
  await match('#courtLine', /Классика|Classic/)
  return {
    code: 1,
    turns: 7,
    health: [13, 18],
    firstDifference: 13,
    verified: true,
    undoRestored: true,
  }
}
