import { classify, rawNumbers, inputResults } from './series.mjs'
import { previewName, comparison, explain } from './inspect.mjs'
import { ratioText, resultsTable, multiplier, pace, verdict } from './standings.mjs'
import { veyraCode, highlight, html } from '../lab/highlight.mjs'
const report = __REPORT__,
  source = __CODE__,
  expected = __CHECKS__
const $ = id => document.getElementById(id)
const profiles = report.profiles
const searchParams = new URLSearchParams(location.search)
let selected = Math.max(
  0,
  profiles.findIndex(p => p.id === searchParams.get('input')),
)
let rows,
  stability = ''
function chooseInput(index) {
  selected = index
  const p = profiles[index]
  rows = report.rows.map(r => ({ ...r, ...r.runs[index] }))
  for (const node of document.querySelectorAll('[data-input]'))
    node.setAttribute('aria-pressed', String(node.dataset.input === p.id))
  for (const link of document.querySelectorAll('a[data-measurements]')) link.href = p.file
  $('input-note').textContent =
    p.description + ' Seed ' + p.seed + ' · ' + report.rounds + ' rounds.'
}
chooseInput(selected)
const languages = {
  Veyra: 'vey',
  Rust: 'rs',
  'C++': 'cpp',
  Go: 'go',
  TypeScript: 'ts',
  Python: 'py',
}
const pretty = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 })
const time = n =>
  n >= 1e6 ? pretty(n / 1e6) + ' ms' : n >= 1000 ? pretty(n / 1000) + ' µs' : pretty(n) + ' ns'
let target = 'web',
  other = 'Rust',
  current = 0,
  displayed = []
let initialized = false
function linkFilters() {
  if (!initialized || location.protocol === 'file:') return
  const url = new URL(location.href)
  if (target === 'native' && !url.hash.startsWith('#native-'))
    url.searchParams.set('target', target)
  else url.searchParams.delete('target')
  if (other !== 'Rust') url.searchParams.set('compare', other)
  else url.searchParams.delete('compare')
  if (stability) url.searchParams.set('across', stability)
  else url.searchParams.delete('across')
  if (url.href !== location.href) history.replaceState(null, '', url.href)
}
function candidates() {
  const old = $('language').value
  $('language').replaceChildren()
  for (const key of Object.keys(comparison(rows[0][target]))) {
    if (key !== 'Veyra') $('language').add(new Option(key, key))
  }
  if ([...$('language').options].some(o => o.value === old)) $('language').value = old
  $('rival-option').textContent = $('language').value + ' faster'
}
function selectMode(key) {
  target = key
  for (const button of document.querySelectorAll('[data-mode]'))
    button.setAttribute('aria-pressed', String(button.dataset.mode === key))
  candidates()
  paint()
}
function axis(x, extent) {
  return Math.max(0, Math.min(100, ((Math.log2(x) / extent) * 0.5 + 0.5) * 100))
}
function drawBar(x, extent, ci) {
  const pos = axis(x, extent),
    l = Math.min(pos, 50),
    w = Math.max(0.35, Math.abs(pos - 50))
  const span = ci
    ? `<i class="interval" style="left:${axis(ci[0], extent)}%;width:${axis(ci[1], extent) - axis(ci[0], extent)}%"></i>`
    : ''
  return `<span class="track" aria-hidden="true"><i style="left:${l}%;width:${w}%"></i>${span}</span>`
}
function paint() {
  other = $('language').value
  linkFilters()
  const filter = $('filter').value,
    group = $('group').value,
    order = $('order').value,
    search = $('search').value.toLowerCase().trim()
  const paired = other !== 'Python' && !(target === 'native' && other === 'Go')
  $('rival-option').textContent = other + ' faster'
  const reviewing = group === '@losses'
  $('review').setAttribute('aria-pressed', String(reviewing))
  $('review').textContent = reviewing ? 'Return to all 120 tasks' : 'Revisit 12 earlier losses'
  $('subset').hidden = !reviewing
  $('comparison-study').hidden = !reviewing
  $('metric').textContent = other + ' time ÷ Veyra time'
  $('vs').textContent = other
  $('unit').textContent =
    (target === 'web'
      ? 'Node ' + report.tools.node + '  /  WebAssembly'
      : 'Native  /  ' + report.os) +
    ' · ' +
    report.cpu
  $('compareInfo').textContent =
    'Left of centre favours ' +
    other +
    '. Right favours Veyra. The thin line shows the 95% interval.' +
    (other === 'TypeScript'
      ? ' TypeScript runs as JavaScript.'
      : !paired
        ? ' ' + other + ' runs separately.'
        : '')
  let extent = 1
  const classes = [0, 0, 0]
  const totals = { wins: 0, losses: 0, flips: 0, uncertain: 0 }
  displayed = rows
    .map((r, i) => {
      const rec = r[target],
        results = comparison(rec),
        l = results.Veyra,
        rival = results[other],
        ratio = rival.median / l.median
      const ci = other === previewName ? rec.previous.ci : rec.standings.cross[other]
      const win = ci[0] > 1 ? 1 : ci[1] < 1 ? -1 : 0
      return { i, r, rec, l, rival, ratio, win, ci }
    })
    .filter(({ r, win, ratio, ci }) => {
      if (
        (reviewing ? r.story.slow < 0 : group && r.group !== group) ||
        (search &&
          ![r.title, r.group, r.id, ...r.story.details].join(' ').toLowerCase().includes(search))
      )
        return false
      if (filter !== 'all' && win !== Number(filter)) return false
      const tag = classify(r.runs, target, other)
      totals[tag]++
      if (stability && tag !== stability) return false
      classes[1 - win]++
      extent = Math.max(extent, Math.ceil(Math.abs(Math.log2(ratio))))
      for (const v of ci) extent = Math.max(extent, Math.ceil(Math.abs(Math.log2(v))))
      return true
    })
  const captions = {
    wins: 'Veyra always led',
    losses: other + ' always led',
    flips: 'Winner changed',
    uncertain: 'No consistent lead',
  }
  for (const b of document.querySelectorAll('[data-stability]')) {
    const name = b.dataset.stability
    b.setAttribute('aria-pressed', String(name === stability))
    b.textContent = captions[name] + ' · ' + totals[name]
    b.disabled = !totals[name] && stability !== name
  }
  if (reviewing && order === 'original') displayed.sort((a, b) => a.r.story.slow - b.r.story.slow)
  if (order === 'slowest') displayed.sort((a, b) => a.ratio - b.ratio)
  if (order === 'fastest') displayed.sort((a, b) => b.ratio - a.ratio)
  if (order === 'duration') displayed.sort((a, b) => b.l.median - a.l.median)
  const sorted = displayed.map(r => r.ratio).sort((a, b) => a - b)
  const n = sorted.length,
    mid = n >> 1
  const median = n % 2 ? sorted[mid] : (sorted[mid] + sorted[mid - 1]) / 2
  $('summary').textContent = n + ' tasks'
  $('median').textContent = n ? multiplier(Math.max(median, 1 / median)) : '—'
  $('med-label').textContent =
    n && median !== 1 ? (median > 1 ? 'Veyra' : other) + ' faster by median ratio' : 'Median ratio'
  $('count-wins').textContent = classes[0]
  $('count-ties').textContent = classes[1]
  $('count-losses').textContent = classes[2]
  $('against').textContent = other + ' faster'
  $('unclear').textContent = 'Too close to call'
  $('graph').innerHTML = displayed
    .map(({ i, r, l, rival, ratio, win, ci }) => {
      const verdict = win === 1 ? 'Veyra faster' : win === -1 ? other + ' faster' : 'Too close'
      const note =
        ' · ' + other + ' time ÷ Veyra time · 95% interval ' + ci.map(ratioText).join(' to ')
      return `<button type="button" class="task ${win === 1 ? 'better' : win === -1 ? 'worse' : 'uncertain'}" data-id="${i}" title="${html(verdict + note)}">
      <span class="taskName"><small>${html(r.group)}</small>${html(r.title)}<span class="intent">${html(r.story.details[0])}</span></span>
      <span class="mono times">${time(l.median)}</span><span class="mono times">${time(rival.median)}</span>
      ${drawBar(ratio, extent, ci)}
      <span class="mono ratio">${html(win ? (win === 1 ? 'Veyra' : other) : 'Too close')}<small>${win ? multiplier(Math.max(ratio, 1 / ratio)) + ' faster' : 'No winner'}</small></span>
    </button>`
    })
    .join('')
  $('lower').textContent = other + ' ' + 2 ** extent + '×'
  $('upper').textContent = 2 ** extent + '× Veyra'
  $('empty').hidden = !!n
  $('summary').textContent = n + (n === 1 ? ' task' : ' tasks') + ' · ' + profiles[selected].title
}
function detail(i, preserve = false) {
  current = i
  const r = rows[i],
    rec = r[target],
    l = rec.results.Veyra,
    b = comparison(rec)[other]
  const chosen = profiles[selected]
  const scrolling = $('detail').scrollTop
  const activeSection = $('input-rows').getBoundingClientRect().top
  inputResults(r, profiles, selected, target, other, time)
  explain(r, target, report.seeds, time, chosen, other)
  $('task-title').textContent = r.title
  $('task-sub').textContent =
    (target === 'web' ? 'WebAssembly' : 'Native') +
    '  ·  ' +
    r.group +
    '  ·  ' +
    r.kind +
    '  ·  ' +
    chosen.title
  const stats = resultsTable(rec, other)
  const { winner, best, next, runners, rank, tied } = stats
  const pair = other === previewName ? rec.previous.ci : stats.pair
  const factor = rec.results[next].median / best
  const clear = !runners.length
  const units = best >= 1e6 ? ['ms', 1e6] : best >= 1000 ? ['µs', 1000] : ['ns', 1]
  const short = n =>
    (n / units[1]).toLocaleString('en-US', { maximumFractionDigits: n / units[1] < 10 ? 3 : 2 })
  const list = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' })
  $('winner').className = clear ? 'clear' : 'close'
  $('fastest').textContent = clear
    ? winner + ' was fastest'
    : tied.length > 1
      ? 'Tied for first'
      : 'No clear winner'
  $('lead').textContent = clear
    ? winner +
      ' took ' +
      time(best) +
      ' per call. ' +
      next +
      ' came second at ' +
      time(rec.results[next].median) +
      ', ' +
      pace(factor) +
      '.'
    : tied.length > 1
      ? list.format(tied) + ' share the lowest median at ' + time(best) + '.'
      : winner +
        ' had the lowest median at ' +
        time(best) +
        ', but the gap to ' +
        list.format(runners) +
        ' is within the timing variation.'
  $('task-ratio').textContent = verdict(comparison(rec), pair, other)
  $('task-ratio').hidden =
    (clear && ((winner === 'Veyra' && next === other) || (winner === other && next === 'Veyra'))) ||
    (!clear &&
      ((winner === 'Veyra' && runners.includes(other)) ||
        (winner === other && runners.includes('Veyra'))))
  $('median-title').textContent = 'Time (' + units[0] + ')'
  $('timings').innerHTML = rank
    .map(({ name, timing, ratio, rank, rate, close }) => {
      const lead = rank === 1
      const flag = lead
        ? clear
          ? 'Fastest'
          : tied.length > 1
            ? 'Tied'
            : 'Lowest median'
        : close
          ? 'Too close'
          : ''
      const pct = rate * 100
      const percent =
        pct < 0.01
          ? '&lt;0.01'
          : pct < 1
            ? pretty(pct)
            : pct > 99.95 && pct < 100
              ? '&gt;99.9'
              : pct.toFixed(1).replace(/\.0$/, '')
      return `<tr data-language="${html(name)}" class="${lead ? (clear ? 'led' : 'close') : 'ranked'}">
      <th scope="row"><span class="place">${rank}</span><span>${html(name)}${flag ? '<small>' + flag + '</small>' : ''}</span></th>
      <td>${short(timing.median)}</td>
      <td class="efficiency"><div><span class="speed-bar"><i style="width:${pct}%"></i></span><span>${percent}%</span></div></td>
      <td>${lead ? (tied.length > 1 ? 'Equal' : 'Best') : multiplier(ratio)}</td></tr>`
    })
    .join('')
  $('ranges').innerHTML = rank
    .map(
      ({ name, timing: t }) =>
        `<tr><th scope="row">${html(name)}</th><td>${time(t.lo)}</td><td>${time(t.median)}</td><td>${time(t.hi)}</td><td>${pretty(t.batch)}</td><td>${t.medianBatch ? time(t.medianBatch) : '—'}</td></tr>`,
    )
    .join('')
  $('interval-note').textContent =
    other +
    ' time divided by Veyra time was ' +
    ratioText(b.median / l.median) +
    '. The 95% interval was ' +
    ratioText(pair[0]) +
    ' to ' +
    ratioText(pair[1]) +
    '.'
  const paired = $('paired-note')
  paired.hidden = other !== 'Rust' || !rec.pairedMedian
  if (!paired.hidden) {
    const ratio = b.median / l.median
    const reversed = (rec.pairedMedian - 1) * (ratio - 1) < 0
    paired.textContent =
      'Dividing the two median times gives ' +
      ratio.toFixed(5) +
      '×. Pairing each Rust round with the same Veyra round first gives a median of ' +
      rec.pairedMedian.toFixed(5) +
      '×.' +
      (reversed
        ? ' The order reverses with the calculation method. Treat this difference with caution.'
        : '')
  }
  for (const node of $('detail').querySelectorAll('details')) node.open = false
  rawNumbers(chosen, r.id, i, target)
  $('fix').textContent = report.seeds
    .map((s, k) => {
      const p = profiles.find(item => item.seed === s)
      return (
        p.title +
        ' (seed ' +
        s +
        ') · expected ' +
        expected[k][i] +
        (s === chosen.seed ? ' · selected' : '')
      )
    })
    .join('\n')
  $('first-src').innerHTML = veyraCode(source[i].vey)
  $('second-lang').replaceChildren(
    ...Object.keys(languages)
      .slice(1)
      .map(l => new Option(l, l)),
  )
  $('second-lang').value = other === previewName ? 'Rust' : other
  swap()
  const destination = new URL(location.href)
  destination.searchParams.delete('across')
  destination.searchParams.delete('target')
  if (selected) destination.searchParams.set('input', chosen.id)
  else destination.searchParams.delete('input')
  if (other !== 'Rust') destination.searchParams.set('compare', other)
  else destination.searchParams.delete('compare')
  destination.hash = target + '-' + r.id
  $('permalink').href = destination.href
  $('permalink').textContent = 'Link to this task'
  if (!$('detail').open) $('detail').showModal()
  if (preserve) {
    $('detail').scrollTop = scrolling + $('input-rows').getBoundingClientRect().top - activeSection
    $('input-rows').querySelector('[aria-pressed=true]').focus({ preventScroll: true })
  } else $('detail').scrollTop = 0
}
function swap() {
  $('other-src').innerHTML = highlight(source[current][languages[$('second-lang').value]])
}
function switchProfile(key) {
  const index = profiles.findIndex(p => p.id === key)
  if (index < 0 || index === selected) return
  chooseInput(index)
  const url = new URL(location.href)
  if (index) url.searchParams.set('input', key)
  else url.searchParams.delete('input')
  history.replaceState(null, '', url.href)
  paint()
  if ($('detail').open) detail(current, true)
}
for (const button of document.querySelectorAll('[data-input]'))
  button.onclick = () => switchProfile(button.dataset.input)
$('input-rows').onclick = e => {
  const b = e.target.closest('button[data-profile]')
  if (b) switchProfile(b.dataset.profile)
}
for (const button of document.querySelectorAll('[data-stability]'))
  button.onclick = () => {
    stability = stability === button.dataset.stability ? '' : button.dataset.stability
    paint()
  }
$('second-lang').onchange = swap
$('graph').onclick = e => {
  const btn = e.target.closest('button[data-id]')
  if (btn) detail(+btn.dataset.id)
}
$('close').onclick = () => $('detail').close()
$('permalink').onclick = e => {
  e.preventDefault()
  history.replaceState(null, '', e.currentTarget.href)
  e.currentTarget.textContent = 'Link set in address bar'
}
$('detail').onclose = () => {
  $('permalink').textContent = 'Link to this task'
  if (location.hash.startsWith('#web-') || location.hash.startsWith('#native-'))
    history.replaceState(
      null,
      '',
      location.pathname + location.search + ($('group').value === '@losses' ? '#retest' : ''),
    )
}
for (const el of ['language', 'order', 'filter']) $(el).onchange = paint
$('group').onchange = () => {
  if ($('group').value === '@losses') history.replaceState(null, '', '#retest')
  else if (location.hash === '#retest')
    history.replaceState(null, '', location.pathname + location.search)
  paint()
}
$('review').onclick = () => {
  const all = $('group').value === '@losses'
  $('group').value = all ? '' : '@losses'
  $('search').value = ''
  $('filter').value = 'all'
  $('order').value = 'original'
  stability = ''
  if (!all) $('language').value = 'Rust'
  $('group').onchange()
}
$('search').oninput = paint
for (const button of document.querySelectorAll('[data-mode]'))
  button.onclick = () => selectMode(button.dataset.mode)
$('reset').onclick = () => {
  stability = ''
  $('search').value = ''
  $('group').value = ''
  $('filter').value = 'all'
  $('order').value = 'original'
  $('group').onchange()
}
if (location.hash === '#retest') $('group').value = '@losses'
const byTask = /^#(native|web)-/.exec(location.hash)
const byMode = searchParams.get('target') === 'native' ? 'native' : 'web'
const selection = searchParams.get('across')
if (
  !byTask &&
  location.hash !== '#retest' &&
  ['wins', 'losses', 'flips', 'uncertain'].includes(selection)
)
  stability = selection
selectMode(byTask?.[1] ?? (location.hash === '#retest' ? 'web' : byMode))
if ([...$('language').options].some(o => o.value === searchParams.get('compare'))) {
  $('language').value = searchParams.get('compare')
  paint()
}
initialized = true
const focus = rows.findIndex(r => location.hash === '#' + target + '-' + r.id)
if (focus >= 0) detail(focus)
