import assert from 'node:assert/strict'
import test from 'node:test'
import { anchorHint, explainAction } from '../web/rover-pack/control-hints.mjs'
import { watchButton } from '../web/rover-pack/replay/record.mjs'

test('hint anchors avoid all four screen edges and account for a displaced visual viewport', () => {
  for (const [w, h] of [
    [320, 568],
    [568, 320],
    [390, 844],
    [1440, 900],
  ]) {
    const view = { top: 11, left: 20, right: w + 20, bottom: h + 11 }
    const popup = { width: Math.min(w - 20, 306), height: 78 }
    for (const left of [20, 92, w - 24])
      for (const top of [11, h - 33]) {
        const box = { left, right: left + 44, top, bottom: top + 44 }
        const mark = anchorHint(box, popup, view)
        assert.ok(mark.x >= view.left + 8 && mark.x + popup.width <= view.right - 8)
        assert.ok(mark.y >= view.top + 8 && mark.y + popup.height <= view.bottom - 8)
        assert.ok(mark.below ? mark.y >= box.bottom : mark.y + popup.height <= box.top)
        assert.ok(mark.pointer >= 14 && mark.pointer <= popup.width - 14)
      }
  }
})

test('only ambiguous actions merit help, never the home rank, credits or profile', () => {
  for (const key of ['tables', 'wallet', 'player', 'country', 'daily', 'avatar', 'race-setup'])
    assert.equal(explainAction(key, '', true), false)
  for (const label of ['Garage', 'Гараж', 'دور', '雲', '₺15', '3D', 'Aydın', '76'])
    assert.equal(explainAction('open', label), false)
  for (const label of ['', '→', '−', '+', ' ▷ ']) assert.equal(explainAction('step', label), true)
  assert.equal(explainAction('rate', '1.25×'), true)
  const button = watchButton(28, 'Čas <img> & "Lina"')
  assert.doesNotMatch(button, /\btitle=|<img>/)
  assert.match(button, /aria-label="Watch .* replay"/)
  assert.match(button, /data-control-hint="Watch replay"/)
})
