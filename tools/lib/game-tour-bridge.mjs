import assert from 'node:assert/strict'
import { saved } from './game-tour-files.mjs'
import { stroke } from './game-tour-input.mjs'

// A player follows only the printed hint and chooses each endpoint. The game
// page exposes no test hooks here. Decode files only after the crossing.
export async function bridge(ui) {
  const { page, el, touch, engine, tap, match, text, shot, layout, keyboard } = ui
  const verify = () =>
    layout([
      '#bridgeHUD',
      '#stock',
      '#brief',
      '#headline',
      '#advice',
      '#draft',
      '#trial',
      '#tools button',
      '.peg',
    ])
  const key = code => page.keyboard.press(code)
  const press = (sel, code) => (keyboard ? key(code) : tap(sel))
  const peg = name => press('#peg-' + name, 'Key' + name)
  const mid = async sel => {
    const rect = await el(sel).boundingBox()
    return [rect.x + rect.width / 2, rect.y + rect.height / 2]
  }
  const station = async ok =>
    el('#brief.' + (ok ? 'success' : 'failure')).waitFor({ state: 'visible', timeout: 30000 })
  const step = async () => Number(await el('#tick').inputValue())
  const savePair = async () => {
    await press('#plans', 'KeyP')
    await el('#planDialog').waitFor({ state: 'visible' })
    const plan = await saved(ui, '#savePlan', 'json')
    const source = await saved(ui, '#saveProgram', 'vey')
    await tap('#closePlan')
    return { plan, source }
  }
  async function upload(bytes) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), tap('#loadPlan')])
    await chooser.setFiles({ name: 'route.json', mimeType: 'application/json', buffer: bytes })
  }
  async function build() {
    if ((await el('#guide').getAttribute('aria-pressed')) !== 'true') await press('#guide', 'Slash')
    const used = []
    for (let i = 0; i < 32; i++) {
      const label = await text('#headline')
      if (/Ready for a trial|Пора испытать/.test(label)) return used
      const instruction = label.match(
        /^(Fold|Ribbon|Remove|Балка|Лента|Снять)\s+([A-M]) \+ ([A-M])/,
      )
      assert.ok(instruction, label)
      const [, item, a, b] = instruction
      if (/Ribbon|Лента/.test(item)) await press('#ribbon', 'Digit2')
      if (/Fold|Балка/.test(item)) await press('#fold', 'Digit1')
      await peg(a)
      await peg(b)
      used.push([item, a, b])
    }
    throw Error('A hint failed to reach the next building step')
  }
  await verify()
  await press('#runBridge', 'Space')
  await station(false)
  await shot('failure')
  await press('#tear', 'KeyT')
  await match('#headline', /First tear|Первый разрыв/)
  const tear = await step()
  await shot('tear')
  await press('#bend', 'KeyB')
  await match('#headline', /First bend|Первый прогиб/)
  const bend = await step()
  assert.ok(bend > 0 && tear > bend)
  await shot('bend')
  await verify()
  const failure = await savePair()
  await press('#revise', 'KeyR')
  await peg('A')
  await peg('B')
  await match('#advice', /rails|Рельсы/)
  await peg('A')
  if (!keyboard && (!touch || engine === 'chromium')) {
    await stroke(ui, [await mid('#peg-F'), await mid('#peg-B')])
    await match('#stock', /4 \/ 6/)
    await tap('#undoBeam')
  }
  await press('#ribbon', 'Digit2')
  await peg('C')
  await peg('F')
  await match('#stock', /5 \/ 6/)
  await press('#undoBeam', 'KeyZ')
  const levels = []
  for (let site = 0; site < 5; site++) {
    if (site) await press('#nextSite', 'KeyN')
    await verify()
    const moves = await build()
    await shot('built-' + (site + 1))
    await verify()
    await press('#runBridge', 'Space')
    if (!site && !keyboard) await tap('#rate')
    if (site === 2 || site === 4) {
      await page.waitForTimeout(keyboard ? 1700 : 950)
      await shot('moving-' + (site + 1))
    }
    await station(true)
    await verify()
    levels.push({ members: moves.length, ticks: await step(), paper: await text('#stock') })
    await shot('crossed-' + (site + 1))
  }
  await match('#headline', /All mail delivered|Вся почта доставлена/)
  const success = await savePair()
  const end = JSON.parse(success.plan.bytes.toString())
  assert.equal(end.level, 4)
  assert.equal(end.replay.result, 3)
  assert.equal(end.replay.cursor, levels.at(-1).ticks)
  const fail = JSON.parse(failure.plan.bytes.toString())
  assert.equal(fail.replay.bend, bend)
  assert.equal(fail.replay.tear, tear)
  await tap('#plans')
  await upload(Buffer.from(JSON.stringify({ ...end, members: [] })))
  await ui.wait('#planError', /failed validation|Не удалось/)
  await upload(failure.plan.bytes)
  await el('#planDialog').waitFor({ state: 'hidden' })
  await match('#headline', /First bend|Первый прогиб/)
  assert.equal(await step(), bend)
  await tap('#plans')
  await upload(success.plan.bytes)
  await el('#planDialog').waitFor({ state: 'hidden' })
  await station(true)
  assert.equal(await step(), end.replay.cursor)
  const { load } = await import('../../src/index.mjs')
  for (const entry of [failure, success]) {
    const vm = load(entry.source.bytes.toString())
    const file = JSON.parse(entry.plan.bytes.toString())
    const result = vm.exports.playPlan()
    assert.equal(result, file.replay.cursor === file.replay.last ? file.replay.result : 1)
    assert.equal(vm.exports.p2Tick.value, file.replay.cursor)
  }
  return {
    levels,
    bend,
    tear,
    keyboard,
    blueprint: success.plan.bytes.length,
    program: success.source.bytes.length,
  }
}
