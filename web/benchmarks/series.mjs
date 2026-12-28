import { comparison, previewName } from './inspect.mjs'
import { multiplier } from './standings.mjs'
import { html } from '../lab/highlight.mjs'

const $ = key => document.getElementById(key)
export function pair(record, name) {
  const result = comparison(record)
  const sample = result[name]
  const bounds = name === previewName ? record.previous.ci : record.standings.cross[name]
  const win = bounds[0] > 1 ? 1 : bounds[1] < 1 ? -1 : 0
  const v = result.Veyra.median,
    b = sample.median
  return { win, v, b, ratio: b / v }
}

export function classify(runs, target, rival) {
  const leads = runs.map(run => pair(run[target], rival).win)
  if (leads.every(v => v === 1)) return 'wins'
  if (leads.every(v => v === -1)) return 'losses'
  if (leads.includes(-1) && leads.includes(1)) return 'flips'
  return 'uncertain'
}

export function inputResults(row, profiles, index, target, rival, time) {
  const verdict = w => (w > 0 ? 'Veyra' : w < 0 ? rival : 'Too close')
  const states = row.runs.map(r => pair(r[target], rival))
  const winner = states.map(q => q.win)
  const text = winner.every(v => v === 1)
    ? 'Veyra led on all four inputs.'
    : winner.every(v => v === -1)
      ? rival + ' led on all four inputs.'
      : winner.includes(-1) && winner.includes(1)
        ? 'Changing the input changed the winner.'
        : winner.every(v => v === 0)
          ? 'All four comparisons were inconclusive.'
          : 'At least one comparison was too close to call.'
  $('series-verdict').textContent = text
  $('series-rival').textContent = rival
  $('timed-input').textContent = profiles[index].title
  $('input-rows').innerHTML = states
    .map(({ v, b, win, ratio }, i) => {
      const input = profiles[i]
      const name = verdict(win)
      const factor = win ? multiplier(Math.max(ratio, 1 / ratio)) : ''
      return `<button type="button" data-profile="${input.id}" aria-pressed="${i === index}" class="${win > 0 ? 'better' : win < 0 ? 'worse' : 'uncertain'}">
      <span>${html(input.title)}</span><span class="by-veyra" data-key="Veyra">${time(v)}</span><span class="by-other" data-key="${html(rival)}">${time(b)}</span>
      <span class="call">${html(name)}${win ? '<small>' + factor + ' faster</small>' : ''}</span></button>`
    })
    .join('')
}
// Fetch only a named local report. If the page came from another build,
// refuse to show samples from a different run under the current chart.
let generation = 0
export function rawNumbers(entry, id, index, target) {
  const token = ++generation
  let pending
  const trials = $('trials')
  const earlier = $('before-samples')
  const load = () => {
    if (token !== generation || pending) return
    trials.textContent = earlier.textContent = 'Reading samples…'
    pending = fetch(entry.file, { credentials: 'omit', redirect: 'error' })
      .then(response => {
        if (!response.ok) throw Error('Missing measurements.')
        return response.json()
      })
      .then(data => {
        if (token !== generation) return
        if (
          data.timedSeed !== entry.seed ||
          data.when !== entry.when ||
          data.rows[index]?.id !== id
        )
          throw Error(
            'This page and the downloaded report are from different builds. Refresh the page.',
          )
        const r = data.rows[index][target]
        trials.textContent = Object.entries(r.results)
          .map(([key, v]) => key + '\n' + v.raw.join(', '))
          .join('\n\n')
        earlier.textContent = r.previous.raw.join(', ')
      })
      .catch(e => {
        if (token === generation) {
          trials.textContent = earlier.textContent = e.message + ' Open the raw report to retry.'
          pending = null
        }
      })
  }
  trials.textContent = earlier.textContent = ''
  for (const node of [trials, earlier]) {
    const disclosure = node.closest('details')
    disclosure.ontoggle = () => {
      if (disclosure.open) load()
    }
  }
}
