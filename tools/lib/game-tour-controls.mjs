import assert from 'node:assert/strict'

// Stable decisions, pauses and end screens let us resize a real page
// without hiding a moving target or changing the rules of the game.
const markers = {
  play: ['finish'],
  chess: ['mate'],
  maze: ['fold-1', 'escaped'],
  rail: ['complete'],
  echo: ['waiting', 'success-3'],
  runes: ['awakened'],
  deep: ['coral', 'collected'],
  silk: ['landed-0'],
  glass: ['aligned'],
  frost: ['halfway', 'complete'],
  cards: ['court-0', 'crown', 'trial-decree', 'trial-win', 'trial-higher'],
  radio: ['bearings', 'home'],
  bridge: ['tear', 'built-2'],
  islands: ['roads'],
}
export const checkAt = (id, label) =>
  !!markers[id] && (label === 'opening' || markers[id].includes(label))

async function controls(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('select, input, button[aria-pressed]')]
      .filter(n => n.getClientRects().length && n.id)
      .map(n => [n.id, n.value, n.checked, n.getAttribute('aria-pressed'), n.disabled]),
  )
}
export async function labels(page) {
  return page.evaluate(() => {
    const attrs = ['title', 'aria-label', 'aria-description', 'alt', 'placeholder']
    const nodes = [...document.querySelectorAll('header *,#area *,#tools *,#drawer[open] *')]
    const text = document.body.innerText.trim().split('\n')
    for (const n of nodes) {
      if (!n.getClientRects().length) continue
      for (const key of attrs) if (n.hasAttribute(key)) text.push(n.getAttribute(key))
      if (n.tagName === 'SELECT') for (const option of n.options) text.push(option.text)
    }
    const broken = /(?:\b(?:undefined|NaN)\b|\[object Object\]|__[A-Z_]{3,}__|\uFFFD)/
    return [...new Set(text.filter(line => broken.test(line)).map(s => s.slice(0, 120)))].slice(
      0,
      12,
    )
  })
}

export async function resizePage(page, size) {
  await page.setViewportSize(size)
  await page.evaluate(
    () =>
      new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
}

export async function checkLayoutChange({ page, id, el, tap, layout }, label, shot) {
  const selector = id === 'play' ? '#flight' : '#canvas'
  const canvas = await el(selector).elementHandle()
  const pause =
    id !== 'play' && (await el('#pause').isVisible()) && !(await el('#resume').isVisible())
  if (pause) await tap('#pause')
  const before = await controls(page)
  const size = page.viewportSize()
  const alternate = {
    width: size.width >= 720 ? size.width - 92 : size.width + 48,
    height: size.height + 38,
  }
  const check = async next => {
    await resizePage(page, next)
    assert.equal(await el('html').getAttribute('lang'), 'en')
    assert(
      await canvas.evaluate((c, name) => c === document.querySelector(name), selector),
      'A resize replaced the canvas',
    )
    await layout()
    assert.deepEqual(await labels(page), [], id + ' ' + label + ' has broken labels')
  }
  await check(alternate)
  if (label === 'opening' && id !== 'play') {
    await tap('#study')
    await el('#drawer[open]').waitFor()
    assert.equal(await el('#openGuide').getAttribute('target'), '_blank')
    assert.match(await el('#openGuide').getAttribute('rel'), /noopener noreferrer/)
    assert.match(await el('#openGuide').innerText(), /new tab/)
    assert.deepEqual(await labels(page), [], id + ' has broken explanation labels')
    await tap('#dismiss')
    await tap('#code')
    assert.equal(await el('#show-focus').innerText(), 'Key idea')
    await tap('#show-file')
    assert.equal(await el('#wrap-source').innerText(), 'Wrap lines')
    assert.equal(await el('#source-jump').getAttribute('aria-label'), 'Jump to function')
    await tap('#dismiss')
  } else if (shot) await shot()
  await check(size)
  assert.deepEqual(await controls(page), before, id + ' ' + label + ' form state')
  await canvas.dispose()
  if (pause) await tap('#resume')
}
