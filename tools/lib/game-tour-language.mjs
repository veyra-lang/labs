import assert from 'node:assert/strict'

// User-facing markers in the existing tours. Each is a stable choice,
// a pause in the action or a final screen, never a camera or network session.
const markers = {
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
export const switchesAt = (id, label) =>
  !!markers[id] && (label === 'opening' || markers[id].includes(label))

async function controls(page) {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '#extra select, #extra input, #tools select, #tools input, #extra button[aria-pressed], #tools button[aria-pressed]',
      ),
    ]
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
    return [
      ...new Set(text.filter(line => /[А-Яа-яЁё]/.test(line)).map(s => s.slice(0, 120))),
    ].slice(0, 12)
  })
}

export async function switchLanguages({ page, id, el, tap, ru, layout }, label, shot) {
  const language = ru ? 'ru' : 'en'
  const canvas = await el('#canvas').elementHandle()
  const pause = (await el('#pause').isVisible()) && !(await el('#resume').isVisible())
  if (pause) await tap('#pause')
  const before = await controls(page)
  const switcher = (await el('#lang').isVisible())
    ? '#lang'
    : (await el('#roadLang').isVisible())
      ? '#roadLang'
      : '#islandLang'
  const check = async next => {
    await tap(switcher)
    assert.equal(await page.locator('html').getAttribute('lang'), next)
    assert(
      await canvas.evaluate(c => c === document.querySelector('#canvas')),
      'A language switch replaced the canvas',
    )
    if (!page.url().startsWith('file:'))
      assert.equal(new URL(page.url()).searchParams.get('lang'), next)
    assert.equal(await el(switcher).innerText(), next === 'en' ? 'RU' : 'EN')
    await layout()
    if (next === 'en')
      assert.deepEqual(await labels(page), [], id + ' ' + label + ' untranslated labels')
  }
  await check(ru ? 'en' : 'ru')
  if (label === 'opening') {
    await tap('#study')
    await el('#drawer[open]').waitFor()
    assert.equal(await el('#openGuide').getAttribute('target'), '_blank')
    assert.match(await el('#openGuide').getAttribute('rel'), /noopener noreferrer/)
    assert.match(await el('#openGuide').innerText(), ru ? /new tab/ : /вкладке/)
    if (ru) assert.deepEqual(await labels(page), [], id + ' untranslated explanation')
    await tap('#dismiss')
    await tap('#code')
    assert.equal(await el('#show-focus').innerText(), ru ? 'Key idea' : 'Главное')
    await tap('#show-file')
    assert.equal(await el('#wrap-source').innerText(), ru ? 'Wrap lines' : 'Переносы')
    assert.equal(
      await el('#source-jump').getAttribute('aria-label'),
      ru ? 'Jump to function' : 'К функции',
    )
    await tap('#dismiss')
  } else if (shot) await shot()
  await check(language)
  assert.deepEqual(await controls(page), before, id + ' ' + label + ' form state')
  await canvas.dispose()
  if (pause) await tap('#resume')
}
