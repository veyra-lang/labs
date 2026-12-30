import { orders, counters, districts } from './orders.mjs'
const clock = t => (t / 60).toFixed(2) + ' s'
const stars = n => '★'.repeat(n) + '☆'.repeat(3 - n)
const tell = [
  'Walk through the gold ring.',
  'Stand in the blue ring. Hold E or the gear until it fills.',
  'Jump onto the painted counter. Land inside the ring.',
  'Duck through the low shutter.',
  'Dash across the ring with Shift or the bolt.',
  'Run onto the lift and ride up through the cap.',
  'Pop the guard, then step into the ring.',
  'Track the moving skater, then collect the stop.',
  'Clear both guards and collect the stop.',
  'Stand on the blue vent, hold E or the gear, then pop the guard.',
  'Stay in the ring as it fills. Fight from inside it.',
  'Clear both guards, then take on the chief.',
  'Cash out at the striped finish.',
]
export function kitchenNote(vm, touch = false) {
  const { e, s } = vm
  const job = e.orderJob(),
    use = e.orderUse(),
    rivals = e.orderOpponents(),
    d = e.orderDistance()
  const near = d < 1.46,
    percent = Math.min(100, Math.floor((s.charge * 100) / e.orderPower()))
  let label = [
    'Collect the cap',
    'Hold the pump',
    touch ? 'Jump onto the crate' : 'Space · Jump onto crate',
    touch ? 'Crouch under shutter' : 'C · Duck under shutter',
    touch ? 'Dash across the ring' : 'Shift · Dash across ring',
    'Step on the lift',
    'Pop the guard',
    'Pop the skater',
    'Pop both guards',
    'Break the lock',
    'Defend the ring',
    'Clear the pair',
    'Cross the finish',
  ][job]
  if (use)
    label = near
      ? (touch ? 'Hold gear' : 'Hold E') + ' · ' + percent + '%'
      : job === 9
        ? 'Get to the blue vent'
        : 'Find the blue pump'
  else if (job === 10) label = (near ? 'Defend' : 'Hold the ring') + ' · ' + percent + '%'
  else if (job >= 6 && job <= 11) {
    if (!rivals) label = 'Collect the stop'
    else if (job === 11 && s.orderRound) label = 'Pop the chief'
    else if (job === 9 || (job === 8 && rivals === 1)) label = 'Pop the guard'
  }
  return label
}
function line(card) {
  const points = card.stops.map(({ lane }, i) => [28 + i * 76, 29 + lane * 5])
  const dots = points
    .map(
      ([x, y], i) =>
        '<circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="7" stroke="#18162d" stroke-width="3"/><text x="' +
        x +
        '" y="66">' +
        counters[card.stops[i].job] +
        '</text>',
    )
    .join('')
  return (
    '<svg class="ticketLine" viewBox="0 0 360 73" fill="#ffdb4d" role="img" aria-label="' +
    card.stops.map(({ job }) => counters[job]).join(', ') +
    '">' +
    '<path d="M' +
    points.map(p => p.join(',')).join(' L') +
    '" stroke="#63e8ff" stroke-width="4" fill="none"/>' +
    dots +
    '</svg>'
  )
}
export function tickets(c, button) {
  const book = c.book,
    card = orders[c.preview - 1]
  const record = book.wins[card.id - 1],
    locked = card.id > book.unlocked()
  const district = card.chapter
  const points = book.wins.reduce((v, r) => v + r.stars, 0)
  const tabs = districts
    .map(
      (d, i) =>
        '<button data-act="page-' +
        i +
        '" aria-pressed="' +
        (i === district) +
        '" aria-label="' +
        d +
        '">' +
        (i * 10 + 1) +
        '–' +
        (i * 10 + 10) +
        '</button>',
    )
    .join('')
  const sheets = orders
    .slice(district * 10, district * 10 + 10)
    .map(r => {
      const win = book.wins[r.id - 1],
        blocked = r.id > book.unlocked()
      const label = blocked ? 'Locked' : win ? win.stars + ' stars' : 'Open'
      return (
        '<button data-act="preview-' +
        r.id +
        '" aria-label="' +
        r.id +
        ' · ' +
        r.name +
        ' · ' +
        label +
        '" aria-pressed="' +
        (card === r) +
        '" class="' +
        (blocked ? 'later' : '') +
        '">' +
        '<b>' +
        r.id +
        '</b><small>' +
        (win ? stars(win.stars) : blocked ? '–' : 'GO') +
        '</small></button>'
      )
    })
    .join('')
  const next = locked ? orders[book.unlocked() - 1] : card
  const tip = locked
    ? 'Clear ticket ' + (card.id - 1) + ' to open this street.'
    : tell[card.stops.find(s => s.job !== 0 && s.job !== 6)?.job ?? card.stops[0].job]
  return (
    '<section class="tickets"><div class="order-head"><b>' +
    districts[district] +
    '</b><span>' +
    book.wins.length +
    '/50 · ' +
    points +
    ' ★</span></div>' +
    '<div class="ticket-tabs">' +
    tabs +
    '</div><div class="ticket-numbers">' +
    sheets +
    '</div>' +
    '<div class="ticket-detail"><div class="order-head"><b>' +
    card.id +
    ' · ' +
    card.name +
    '</b><span>Par ' +
    card.par +
    ' s</span></div>' +
    line(card) +
    '<p>' +
    tip +
    '</p></div>' +
    button(
      'order-' + next.id,
      'play',
      locked ? 'Continue at ' + next.id : record ? 'Run again' : 'Start shift',
      'play',
    ) +
    (record
      ? button('review-' + card.id, 'reload', 'Watch best · ' + clock(record.ticks), 'aqua')
      : '') +
    '<p class="ticketTip">Earn a star for finishing, one for a clean run and one for beating par.' +
    (book.permanent ? '' : ' This visit only. Storage is unavailable.') +
    '</p></section>'
  )
}
export function bill(c, button) {
  const { vm, session, book } = c,
    { card, watch, result } = session
  const { e, s, a } = vm
  const finish = s.result === 0,
    clean = !a.player.falls[0],
    quick = s.clock <= s.orderPar
  const next = orders[card.id]
  const rank = finish ? stars(e.orderStars()) : s.scoreA + ' / 6'
  const again = button('order-' + card.id, 'reload', 'Retry', finish ? '' : 'play')
  const headline = watch ? 'Replay' : result?.better ? 'Best run' : finish ? 'Cleared' : 'Time up'
  const times = [clock(s.clock), a.player.pops[0] + ' pops', a.player.falls[0] + ' falls']
  const best = book.wins[card.id - 1]
  return (
    '<div class="tickets"><div class="order-head"><b>' +
    card.id +
    ' / 50 · ' +
    card.name +
    '</b><strong>' +
    rank +
    '</strong></div>' +
    '<div class="ticket-detail"><b>' +
    headline +
    '</b><p>' +
    times.join(' · ') +
    '</p>' +
    '<p>' +
    (clean ? 'Clean shift' : 'Try without a fall') +
    ' · ' +
    (quick ? 'Inside par' : 'Beat ' + card.par + ' s') +
    '</p>' +
    (best && !result?.better
      ? '<p>Best · ' + clock(best.ticks) + ' · ' + stars(best.stars) + '</p>'
      : '') +
    (!book.permanent ? '<p>Saved for this visit only.</p>' : '') +
    (session.error ? '<p>Recording could not be verified. Run this ticket again.</p>' : '') +
    '</div>' +
    (finish && next && !session.error
      ? button('order-' + next.id, 'next', 'Next · ' + next.name, 'play')
      : '') +
    '<div class="duo">' +
    again +
    button('orders', 'list', 'Tickets', 'aqua') +
    '</div>' +
    '<div class="duo">' +
    button('leave', 'back', 'Lobby') +
    (best ? button('review-' + card.id, 'play', 'Replay') : '') +
    '</div></div>'
  )
}
export function shiftNote(vm, card) {
  const job = vm.e.orderJob()
  return (
    card.id +
    ' / 50 · ' +
    card.name +
    ' · ' +
    clock(vm.s.clock) +
    ' · Par ' +
    card.par +
    ' s. ' +
    tell[job] +
    ' Clear five stops and cash out. A knockout sends you back to the last stop.'
  )
}
export function orderSteps(c) {
  const { vm, session } = c,
    { card } = session
  return (
    '<div class="tickets"><div class="order-head"><b>' +
    card.id +
    ' / 50 · ' +
    card.name +
    '</b><span>' +
    clock(vm.s.clock) +
    ' · Par ' +
    card.par +
    ' s</span></div>' +
    [...card.stops.map(r => r.job), 12]
      .map(
        (job, i) =>
          '<div class="order-step ' +
          (i === vm.s.scoreA ? 'activeStep' : i < vm.s.scoreA ? 'pastStep' : '') +
          '">' +
          '<b>' +
          (i < vm.s.scoreA ? '✓' : i + 1) +
          '</b><span>' +
          tell[job] +
          '</span></div>',
      )
      .join('') +
    '</div>'
  )
}
