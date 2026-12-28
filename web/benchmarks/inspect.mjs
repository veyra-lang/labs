import { html } from '../lab/highlight.mjs'
import { pace, ratioText } from './standings.mjs'
const $ = id => document.getElementById(id)
const names = [
  'Loads',
  'Stores',
  'Branch tests',
  'Value selects',
  'Vector operations',
  'Block copies or fills',
]

function compareOps(counts, rival) {
  const column = rival === 'Rust' ? 2 : 3
  const indices = [0, 1, 2, 3, 4]
  const differences = indices
    .filter(i => counts[i][1] !== counts[i][column])
    .sort(
      (a, b) =>
        Math.abs(counts[b][1] - counts[b][column]) - Math.abs(counts[a][1] - counts[a][column]),
    )
  if (!differences.length)
    return 'The two builds matched on the five counted instruction categories. The counts omit arithmetic, dependencies and machine code.'
  const which = differences[0],
    row = counts[which]
  const name = names[which].toLowerCase()
  return (
    'The largest difference in instruction counts on the selected input was in ' +
    name +
    '. Veyra executed ' +
    row[1].toLocaleString('en-US') +
    ' and ' +
    rival +
    ' executed ' +
    row[column].toLocaleString('en-US') +
    '. These counts describe the code, not the time spent on one instruction.'
  )
}
export const previewName = 'Earlier Veyra'
export const comparison = rec => ({ ...rec.results, [previewName]: rec.previous })

export function explain(r, target, seeds, time, chosen, other) {
  const story = r.story
  const rec = r[target],
    was = rec.previous,
    now = rec.results.Veyra,
    rust = rec.results.Rust
  const [question, work, dependency] = story.details
  $('question').textContent = question
  $('explain-work').textContent = work
  $('explain-cost').textContent = dependency
  const isWeb = target === 'web'
  const fixture = seeds.indexOf(chosen.seed)
  const note = isWeb ? __OBSERVATIONS__[r.id] : ''
  $('explain-note').hidden = !note
  $('explain-note').textContent = note || ''
  const timesByInput = r.runs.map(run => run[target].results.Veyra.median)
  const high = Math.max(...timesByInput),
    low = Math.min(...timesByInput)
  const hardware =
    target === 'web'
      ? other === 'Rust' || other === 'C++'
        ? compareOps(story.counts[fixture], other)
        : ''
      : 'These are timings of the generated native code. WebAssembly instruction counts do not apply here.'
  $('measured-comparison').textContent =
    'Across the four inputs the Veyra median ranged from ' +
    time(low) +
    ' to ' +
    time(high) +
    '. ' +
    hardware
  const times = [
    ['Earlier Veyra', was.median],
    ['Current Veyra', now.median],
    ['Rust', rust.median],
  ]
  const best = Math.min(...times.map(t => t[1]))
  $('comparison').innerHTML = times
    .map(
      ([name, t]) =>
        `<div><span>${name}</span><span class="elapsed"><i style="width:${(best / t) * 100}%"></i></span><b>${time(t)}</b></div>`,
    )
    .join('')
  const better = was.ci[0] > 1,
    worse = was.ci[1] < 1
  const delta = Math.abs(1 - 1 / was.ratio) * 100
  $('effect').textContent =
    better || worse
      ? 'Veyra took ' +
        delta.toLocaleString('en-US', { maximumSignificantDigits: 3 }) +
        '% ' +
        (better ? 'less' : 'more') +
        ' time than the earlier build.'
      : 'No clear change between the two Veyra builds.'
  const [prev, rs] = story.original[isWeb ? 0 : 1]
  const factor = Math.max(prev / rs, rs / prev)
  const detail =
    prev === rs
      ? 'Their medians matched.'
      : (prev > rs ? 'Veyra' : 'Rust') +
        ' took ' +
        pace(factor) +
        (factor < 1.005 ? ' than ' : ' as ') +
        (prev > rs ? 'Rust' : 'Veyra') +
        '.'
  $('explain-then').textContent =
    'On Random A, the original run recorded ' +
    time(prev) +
    ' for Veyra and ' +
    time(rs) +
    ' for Rust. ' +
    detail +
    ' The bars above use ' +
    chosen.title +
    ' from the fresh runs with all three builds together.'
  $('explain-interval').textContent =
    'Earlier time divided by current time was ' +
    ratioText(was.ratio) +
    '. Its paired 95% interval was ' +
    was.ci.map(ratioText).join(' to ') +
    '.'
  $('before-batch').textContent = was.batch.toLocaleString('en-US')
  $('changes-list').innerHTML = story[target]
    .map(k => `<li>${html(__OPERATIONS__[k])} <code>${html(k)}</code></li>`)
    .join('')
  $('changes-list').hidden = !story[target].length
  $('ordinary').hidden = !!story[target].length
  $('counter-panel').hidden = !isWeb
  const field = $('count-seed')
  if (!isWeb) {
    field.onchange = null
    return
  }
  field.replaceChildren(
    ...seeds.map(
      (n, k) => new Option(String(n) + (k === fixture ? ' (selected input)' : ''), String(k)),
    ),
  )
  field.selectedIndex = fixture
  field.onchange = () => {
    const counts = story.counts[field.selectedIndex]
    $('count-rows').innerHTML = counts
      .map(
        (values, i) =>
          `<tr><th scope="row">${names[i]}</th>${values.map(n => `<td>${n.toLocaleString('en-US')}</td>`).join('')}</tr>`,
      )
      .join('')
    const same = counts[0].every(n => n === counts[0][0])
    $('count-note').textContent =
      'On this input, ' +
      (same
        ? 'all four builds issued ' + counts[0][0].toLocaleString('en-US') + ' loads.'
        : 'the two Veyra builds issued ' +
          counts[0][0].toLocaleString('en-US') +
          ' and ' +
          counts[0][1].toLocaleString('en-US') +
          ' loads. Rust issued ' +
          counts[0][2].toLocaleString('en-US') +
          '.')
  }
  field.onchange()
}
