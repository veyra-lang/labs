import { inspectRecording } from './game-tour-recording.mjs'
import assert from 'node:assert/strict'

// Read only the timetable printed below each switch. The lower line names
// the train that will use that switch next, even while the preceding one
// is still moving across it.
export async function rail(ui) {
  const { page, el, tap, match, choose, shot, layout } = ui
  const check = () =>
    layout(['.scoreboard', '.lever', '.instruction', '#routeA', '#routeB', '#waitGroup'])
  const locked = async () => {
    for (const selector of ['#points0', '#points1', '#routeA', '#routeB', '#waitGroup'])
      assert.ok(await el(selector).isDisabled(), selector)
  }
  await check()
  await choose('#pace', 3)
  await tap('#dispatch')
  await el('.terminal').waitFor({ timeout: 56000 })
  await match('.terminal', /Три ошибки|Three wrong turns/)
  await locked()
  await shot('missed')
  await tap('#restart')
  await choose('#shift', 1)
  await tap('#waitGroup')
  assert.equal(await el('#waitGroup').getAttribute('aria-pressed'), 'false')
  await tap('#waitGroup')
  const follow = async i => {
    const route = '#route' + i
    if (!(await el(route).isEnabled())) return false
    const [set, need] = await el(route + ' > *').allInnerTexts()
    const heading = need.split(' · ')[1]
    if (!heading || set.endsWith(heading)) return false
    await tap(route)
    return true
  }
  await follow('A')
  await tap('#dispatch')
  await tap('#brake')
  let switches = 0,
    recorded = false
  const stop = Date.now() + 105000
  while (!(await el('.terminal').isVisible()) && Date.now() < stop) {
    for (const i of ['A', 'B']) if (await follow(i)) switches++
    if (!recorded && /Connected [1-9]|Пересели [1-9]/.test(await el('.instruction').innerText())) {
      await layout(['#transferRibbon', '#ticketBook', '.scoreboard', '.lever'])
      await shot('platform')
      recorded = true
    }
    await page.waitForTimeout(70)
  }
  await match('.terminal', /Everyone made it home|Все добрались домой/)
  await match('.terminal', /50 \/ 50/)
  await match('#people', /195\/195/)
  await match('#services', /18\/18/)
  await locked()
  await check()
  await shot('complete')
  await tap('#ticketBook')
  await match('#dispatchTotals', /195\/195.*50\/50/)
  await match('#serviceChoice', /195\/195.*186\/195/s)
  await shot('ledger')
  const ticket = +(await el('#ticketNumber').inputValue())
  const entries = el('#rideStops button')
  assert.equal(await entries.count(), 4)
  if (ui.touch) await entries.nth(1).tap()
  else await entries.nth(1).click()
  const at = +(await el('#rideTime').inputValue())
  await shot('changing')
  const record = await inspectRecording(ui, {
    dialog: 'ticketLedger',
    button: 'ticketBook',
    limit: 256 * 1024,
    proofKey: 'home',
    verify(data, vm) {
      assert.equal(data.tickets.length, 195)
      assert.equal(data.tickets.filter(row => row[6] !== 0).length, 50)
      assert.equal(data.tickets[ticket][5], at)
      assert.ok(data.tickets.every(row => row[3] === 2))
      assert.equal(data.result.score, 5625)
      assert.equal(vm.exports.connected.value, 50)
    },
  })
  await match('.terminal', /50 \/ 50/)
  return { switches, trains: 18, passengers: 195, transfers: 50, terminalLocked: true, record }
}
