import assert from 'node:assert/strict'

export async function silk({ page, tap, match, el, shot, layout, choose }) {
  const cue = el('#swing')
  const waitFor = async expression => {
    await page.waitForFunction(source => {
      const button = document.querySelector('#swing')
      return !button.disabled && new RegExp(source).test(button.textContent)
    }, expression.source)
  }
  await layout(['#silkSignal', '#swing', '#reverse', '#course', '#watch', '#slow'])
  assert.equal(await el('#slow').getAttribute('aria-pressed'), 'true')
  await tap('#swing')
  await waitFor(/Отпустить|Release/)
  await tap('#reverse')
  await waitFor(/Отпустить|Release/)
  await shot('rewound')
  await tap('#restart')
  for (const mode of [0, 1]) {
    if (mode) await choose('#course', 1)
    for (let i = 0; i < 11; i++) {
      await waitFor(/Зацепиться|Hook/)
      await tap('#swing')
      await waitFor(/Отпустить|Release/)
      if (i === 1 || i === 10) {
        await match('#silkSignal', /Новая опора|Pivot shifted/)
        await shot('wrap-' + mode + '-' + i)
      }
      await tap('#swing')
    }
    await waitFor(/Ещё раз|Again/)
    await match(
      '#silkSignal',
      mode ? /Перевал пройден|Over the pass/ : /Долина пройдена|Across the valley/,
    )
    await shot('landed-' + mode)
  }
  return { courses: 2, manualSwings: 22, rewind: true, mode: 'slow cues' }
}
