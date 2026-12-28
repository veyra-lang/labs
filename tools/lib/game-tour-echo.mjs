import { inspectRecording } from './game-tour-recording.mjs'
import assert from 'node:assert/strict'
export async function echo(ui) {
  const { page, tap, el, shot, wait, layout, match } = ui
  let record
  const check = () => layout(['#filmGuide', '#waypoint', '#cut', '#wait', '#undo', '#scene'])
  const travel = async (target, arrived) => {
    await tap(target)
    await wait('#cue', arrived)
  }
  await check()
  for (let stage = 1; stage <= 3; stage++) {
    const gates = stage === 3 ? 3 : 2
    for (let i = 0; i < gates; i++) {
      await travel('#plate' + i, /Круг нажат|Plate held/)
      await tap('#cut')
      if (i === 0 && stage === 1) {
        await tap('#wait')
        await page.waitForTimeout(1000)
        assert.ok(await el('#cut').isEnabled())
        await shot('waiting')
        await tap('#undo')
      }
    }
    if (stage > 1) {
      await travel('#meeting', /Нажми на выход|Choose the exit/)
      await tap('#exit')
      await shot('courier-' + stage)
      await wait('#cue', /Курьер вернулся|Courier back/)
      await tap('#cut')
      await travel('#diamond', /Передай алмаз|Hand over/)
      await tap('#meeting')
      await wait('#cue', /Алмаз у курьера|courier has the gem/)
      await shot('handover-' + stage)
    } else await tap('#diamond')
    await wait('#cue', /Алмаз твой|Diamond secured/)
    await check()
    await shot('success-' + stage)
    if (stage === 3) {
      await tap('#viewReels')
      await el('#filmArchive').waitFor()
      await match('#filmFrame', /курьера|courier/)
      const handover = +(await el('#filmTime').inputValue())
      await shot('relay-tick')
      await tap('#findDiamond')
      await match('#filmFrame', /героя|actor/)
      assert.ok(+(await el('#filmTime').inputValue()) < handover)
      await tap('#findRelay')
      await match('#filmFrame', /курьера|courier/)
      await tap('#findExit')
      const last = +(await el('#filmTime').inputValue())
      await tap('#watchTake')
      await page.waitForTimeout(210)
      await tap('#watchTake')
      assert.ok(+(await el('#filmTime').inputValue()) < last)
      await ui.choose('#takeNumber', 0)
      await shot('first-take')
      await ui.choose('#takeNumber', 4)
      record = await inspectRecording(ui, {
        dialog: 'filmArchive',
        button: 'viewReels',
        limit: 384 * 1024,
        proofKey: 'tick',
        verify(data, vm) {
          assert.equal(data.takes.length, 5)
          assert.equal(data.result.exchange + 1, handover)
          assert.equal(data.result.tick, last)
          assert.equal(data.result.owner, data.result.courier)
          assert.equal(vm.exports.won.value, 1)
          assert.deepEqual(data.result.opened, [1, 1, 1])
        },
      })
      await wait('#cue', /Алмаз твой|Diamond secured/)
    }
    await tap('#cut')
  }
  await match('#cue', /круг 1|plate 1/)
  return { acts: 3, handovers: 2, waitFromStart: true, record }
}
