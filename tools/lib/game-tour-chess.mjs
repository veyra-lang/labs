import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'

export async function chess({ page, touch, el, tap, choose, match, wait, shot, layout }) {
  const check = () =>
    layout([
      '#desk',
      '#turn',
      '#pairing',
      '#chessGuide',
      '#chessActions',
      '#chessBoard',
      '#players',
    ])
  const move = async text => {
    await tap('#sq-' + text.slice(0, 2))
    await tap('#sq-' + text.slice(2, 4))
  }
  async function start(study = 0, mode = 0) {
    await tap('#gameMenu')
    await choose('#chessPosition', study)
    if (!study) await choose('#seat', mode)
    await tap('#startChess')
    await check()
  }
  await check()
  await move('a1a5')
  await match('#guidance', /a2/)
  await tap('#hint')
  await wait('#guidance', /→/)
  await shot('idea')
  await tap('#restart')
  if (touch) await move('e2e4')
  else await el('#sq-e2').dragTo(el('#sq-e4'))
  await el('[data-ply="2"]').waitFor()
  await match('#score', /e4/)
  await tap('#undo')
  assert.ok(await el('#previous').isDisabled())
  await tap('#next')
  await tap('#flip')
  assert.ok((await el('#sq-h8').boundingBox()).x < (await el('#sq-a1').boundingBox()).x)
  await tap('#previous')
  await start()
  for (const m of ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7']) await move(m)
  await match('#guidance', /1-0/)
  await match('#score', /Qxf7#/)
  await check()
  await page.waitForTimeout(300)
  await shot('mate')
  await tap('#gameMenu')
  const [pgn] = await Promise.all([page.waitForEvent('download'), tap('#savePgn')])
  assert.match(read(await pgn.path(), 'utf8'), /4\. Qxf7# 1-0/)
  await tap('#closeOptions')
  await tap('#previous')
  await tap('#next')
  await match('#guidance', /1-0/)
  await start(1)
  await move('e1e8')
  await match('#guidance', /1-0/)
  await tap('#continueGame')
  await move('e2d2')
  await match('#guidance', /e8.+e1|e1.+e8/)
  await check()
  await shot('pin')
  await tap('#sq-e8')
  await tap('#continueGame')
  await move('e5d6')
  await match('#score', /exd6/)
  await tap('#continueGame')
  await move('e1g1')
  await match('#score', /O-O#/)
  await tap('#continueGame')
  await move('c7c8')
  await shot('promote')
  await tap('#promote5')
  await match('#guidance', /Stalemate|Пат/)
  await tap('#restart')
  await move('c7c8')
  await tap('#promote4')
  await el('[data-ply="2"]').waitFor()
  await move('c8a8')
  await match('#score', /Ra8#/)
  await page.waitForTimeout(300)
  await shot('study')
  await start()
  for (const m of ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1']) await move(m)
  await match('#guidance', /f6.+g8/)
  await tap('#continueGame')
  await match('#guidance', /1\/2-1\/2/)
  await start(0, 2)
  await el('[data-ply="1"]').waitFor()
  await match('#turn', /Black|чёрных/)
  await check()
  return { twoPlayerMate: 7, computerMate: 3, studies: 5, drawByIntendedMove: true, notation: true }
}
