import { atlas, districtNames, duties, instructions } from './atlas.mjs'
import { passport } from '../passport.mjs'
const short = ['', 'Ring', 'Slow', 'Boost', 'Gold', 'Dodge']
const marks = ['·', '◆', 'Ⅱ', '»', '★', '×']
export const symbols = ['', '1', '2', '3', '↑', '↓', '=']
const labels = [
  'any height',
  'height one',
  'height two',
  'height three',
  'one above the left',
  'one below the left',
  'match the left',
]
const seconds = t => (t / 120).toFixed(2) + ' s'
export function plantLabel(card, index) {
  const gate = card.row[index]
  return ', ' + labels[gate.rule] + (gate.task === 4 ? ', gold required' : '')
}
export function growTip(vm, card) {
  const e = vm.exports,
    a = vm.arrays
  const i = e.groveOn.value
  if (i === 5) {
    const tasks = card.row.filter(g => g.task).map(g => short[g.task])
    return (
      'Fly · ' +
      card.quota +
      ' flowers' +
      (tasks.length ? ' · ' + tasks.join(' / ') : '. Steer to the green rings.')
    )
  }
  if (card.id === 1) return 'Fill both gaps. Step up or down by one block at most.'
  const h = a['shoot.height'][i],
    left = i ? a['shoot.height'][i - 1] : card.left
  const code = card.row[i].rule
  const start = 'Bed ' + (i + 1) + ' · '
  const wheel = 'left wheel at ' + left
  const limit = i ? 'bed ' + i : wheel
  if (card.row[i].task === 4 && h !== 3) return start + 'Grow to three for the gold crossing.'
  if (e.groveSoil.value === 0 && h === 0) return 'Trim another bed first to recover soil.'
  if (h === 0 || Math.abs(h - left) > 1) {
    if (code === 4) return start + 'One higher than ' + limit + '.'
    if (code === 5) return start + 'One lower than ' + limit + '.'
    if (code === 6) return start + 'Match ' + limit + '.'
    if (code > 0) return start + 'Grow to ' + code + '. Keep the step within one.'
    return start + 'Keep within one of ' + limit + '. Fill every bed.'
  }
  if (i === 4 && Math.abs(h - card.right) > 1)
    return 'Bed 5 · Step to the right wheel at ' + card.right + '.'
  if (code === 4) return start + 'Go one higher than ' + limit + '.'
  if (code === 5) return start + 'Go one lower than ' + limit + '.'
  if (code === 6) return start + 'Match ' + limit + '.'
  if (code) return start + 'Set the height to ' + code + '.'
  return 'Link both wheels in steps of one block or less.'
}
export function inFlight(e, card, gate, ready, aim, meters, special) {
  const job = card.row[gate].task
  const hint = job === 3 && meters > 5 ? 'Boost at 4 m' : short[job]
  if (ready)
    return 'Steer to start · ' + (job ? instructions[job] : 'Catch ' + card.quota + ' flowers.')
  if (e.streamProgress.value >= 80) return 'Landing…'
  return (
    (hint ? hint + ' · ' : '') +
    (aim < -0.4 ? 'Left' : aim > 0.4 ? 'Right' : 'Centre') +
    ' · ' +
    Math.ceil(meters) +
    ' m' +
    (special && job !== 4 ? ' · Gold outside' : '')
  )
}
export function gateMarks(bar, e, card, gate, progress, hits) {
  for (const [i, el] of Array.from(bar.children).entries()) {
    const job = card.row[i].task
    const complete = hits[i] || (job === 5 && e.atlasWitness.value & (1 << i))
    const past = progress >= (i + 1) * 16
    const next = complete ? 'caught' : past ? 'miss' : i === gate ? 'next' : ''
    const icon = complete ? '✓' : past ? '–' : marks[job]
    if (el.textContent !== icon) el.textContent = icon
    if (el.className !== next) el.className = next
    if (+el.dataset.duty !== job) el.dataset.duty = job
  }
}
export function stampPage(book, card, volume, button, modal, watching, phase) {
  const list = atlas.slice(volume * 10, volume * 10 + 10)
  const entry = book.wins[card.id - 1]
  const total = book.wins.filter(x => x.full).length
  const tabs = Array.from(
    { length: 5 },
    (_, i) =>
      '<button data-garden="tab' +
      i +
      '" aria-pressed="' +
      (i === volume) +
      '" aria-label="' +
      districtNames[i] +
      '">' +
      (i * 10 + 1) +
      '–' +
      (i * 10 + 10) +
      '</button>',
  ).join('')
  const pages = list
    .map(r => {
      const win = book.wins[r.id - 1],
        locked = r.id > book.open()
      const label = locked ? 'Locked' : win?.full ? 'Full bloom' : win ? 'Landed' : 'Open'
      return (
        '<button class="' +
        (win?.full ? 'blossom' : win ? 'landed' : '') +
        '"' +
        (card.id === r.id ? ' aria-current="true"' : '') +
        ' data-garden="chart' +
        r.id +
        '" aria-label="' +
        r.id +
        ' · ' +
        r.name +
        ' · ' +
        label +
        '"' +
        (locked ? ' disabled' : '') +
        '>' +
        r.id +
        '</button>'
      )
    })
    .join('')
  let note = book.wins.length + ' / 50 crossed · ' + total + ' in full bloom.'
  if (!book.persistent) note += ' Progress lasts until you leave the atlas.'
  else if (entry)
    note += ' Best here · ' + entry.flowers + ' flowers in ' + seconds(entry.ticks) + '.'
  else note += ' Match the wheels in steps of one. ↑, ↓ or = compares a bed to its left.'
  const options =
    '<div class="volumes">' +
    tabs +
    '</div><div class="pagesList">' +
    pages +
    '</div>' +
    (phase < 3
      ? button('resume', 'Continue', 'fruit')
      : button('chart' + book.open(), 'Fly ' + book.open(), 'fruit')) +
    (entry && !watching ? button('repeat', 'Replay best') : '') +
    (watching || phase === 2
      ? button('chart' + card.id, 'Return to garden')
      : button('replant', 'Replant')) +
    button('exit', 'Title')
  modal(districtNames[volume], note, options, 'Seed Atlas · ' + card.id + ' / 50')
}
export function landing(vm, book, card, watch, button, modal) {
  const e = vm.exports
  const sub = 'Seed Atlas · ' + card.id + ' / 50 · ' + card.name
  if (e.orchard.value === 3) {
    const failure = e.groveFailure.value
    const k = e.atlasError.value - 1
    const job = card.row[k]?.task
    const note =
      failure === 1
        ? 'Stay inside the pale edges. Use Slow to line up before a turn.'
        : failure === 3
          ? 'Gate ' + (k + 1) + ' · ' + instructions[job]
          : 'Land with ' + card.quota + ' flowers. Use the helm to align with each ring.'
    return modal(
      failure === 3 ? duties[job] + ' missed' : 'Broken current',
      note,
      button('again', 'Retry flight', 'fruit') +
        button('back', 'Change beds') +
        button('atlas', 'Atlas'),
      sub,
    )
  }
  const { best, receipt } = watch
    ? { receipt: book.wins[card.id - 1], best: false }
    : book.complete()
  if (!watch)
    passport.report('islands', 'won', {
      mode: 'atlas',
      level: card.id,
      stars: receipt.full ? 3 : receipt.flowers > card.quota ? 2 : 1,
    })
  const note =
    receipt.flowers +
    ' / ' +
    card.full +
    ' flowers · ' +
    seconds(receipt.ticks) +
    (receipt.seed ? ' · Sunseed' : '') +
    (best ? ' · Personal best' : '') +
    (book.persistent ? '' : ' · Saved for this visit')
  const final = card.id === 50
  modal(
    watch ? 'Replay complete' : final ? 'Atlas complete!' : receipt.full ? 'Full bloom!' : 'Landed',
    note,
    (final
      ? button('atlas', 'Open atlas', 'fruit')
      : button('chart' + (card.id + 1), 'Next · ' + atlas[card.id].name, 'fruit')) +
      button('again', 'Fly again') +
      button('back', 'Change beds') +
      button('repeat', 'Replay best') +
      (final ? button('exit', 'Title') : button('atlas', 'Atlas')),
    sub,
  )
}
