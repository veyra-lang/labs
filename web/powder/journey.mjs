// Cosmetic choices and trail navigation. All gates, timing and scoring belong to the game.
import { almanac, ranges, tasks } from './almanac.mjs'
import { illustratedCoat, stampRow } from './postal-art.mjs'
import { reliefScene } from './ridge-map.mjs'

const rideIcons = {
  mountain: '<path d="M1 19 8 6l4 6 3-8 8 15H1Zm4-7h6m2-2h5" />',
  suit: '<path d="m8 3-6 4 2.5 5L7 11v9h10v-9l2.5 1L22 7l-6-4c0 4-8 4-8 0Z"/><path d="M7 16h10"/>',
  import: '<path d="M3 9V5h7l3 3h7v3M3 9v10h15l4-8H6l-3 8"/>',
  recent: '<path d="M4 5v5h5M4 10a8 8 0 1 1 0 5M12 8v5l3 1"/>',
  code: '<path d="m7 7-5 5 5 5M17 7l5 5-5 5M14 4l-4 16"/>',
  help: '<path d="M7 8c0-6 10-6 10-.4 0 3-5 3.2-5 7M12 19h.1" stroke-width="2.8"/>',
  sound: '<path d="M2 9h5l5-5v16l-5-5H2ZM16 9a5 5 0 0 1 0 6M19 5a10 10 0 0 1 0 14"/>',
  mute: '<path d="M2 9h5l5-5v16l-5-5H2ZM16 9l6 6M22 9l-6 6"/>',
  stamp:
    '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="m3 7 9 7 9-7M3 18l6-6M21 18l-6-6"/>',
  star: '<path d="M12 1.8 15 8l7 1-5.1 5 .9 7L12 18l-6 3.1 1-7L2 9l7-1Z" fill="currentColor" stroke-width="1.25"/>',
  map: '<path d="M2 6 9 3l6 3 7-3v15l-7 3-6-3-7 3Zm7-3v15m6-12v15"/>',
  back: '<path d="M21 12H3m8-8-8 8 8 8"/>',
  arrow: '<path d="M3 12h18m-8-8 8 8-8 8"/>',
  close: '<path d="m5 5 14 14m0-14L5 19"/>',
  view: '<rect x="2" y="6" width="20" height="14" rx="3"/><circle cx="12" cy="13" r="4"/><path d="m8 6 2-3h4l2 3"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="4"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2.3" fill="currentColor"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  check: '<path d="m4 12 5 5L20 6" stroke-width="3"/>',
  north: '<path d="M12 21V3M4 11l8-8 8 8"/>',
  left: '<path d="M19 20v-6a5 5 0 0 0-5-5H4m6-6L4 9l6 6"/>',
  right: '<path d="M5 20v-6a5 5 0 0 1 5-5h10m-6-6 6 6-6 6"/>',
  gate: '<path d="M4 21V7l8-4 8 4v14M8 19v-9l4-2 4 2v9"/>',
  thread:
    '<circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/><circle cx="12" cy="12" r="1"/>',
  down: '<path d="M3 5h18M12 6v14m-7-7 7 7 7-7"/>',
  up: '<path d="M3 20h18M12 19V4M5 11l7-7 7 7"/>',
  jump: '<path d="M2 17c7-17 13-16 20-5m-6 0h6l-1-6M7 20l5-5 5 5"/>',
  brake: '<path d="M4 9V6l5-3h6l5 3v3M4 15v3l5 3h6l5-3v-3M1 12h22" />',
  ice: '<path d="M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3"/>',
  bell: '<path d="M7 10a5 5 0 1 1 10 0q0 5 3 7H4q3-2 3-7Zm5-5V2m-2 18q2 2 4 0"/>',
  center: '<path d="M12 3v18M4 8l4 4-4 4m16-8-4 4 4 4"/>',
  flag: '<path d="M5 21V4h14l-2 5 2 5H5"/>',
}
export const riderSuits = [
  ['First Light', '#f44922', '#ffd358', 'Ivory helmet · Amber scarf', 0, 0],
  ['Glacier', '#168caf', '#dcf475', 'Orange slice headphones', 1, 0],
  ['Berry Club', '#bc2964', '#ffefd8', 'Twin pom scarf', 0, 10],
  ['Night Mail', '#253557', '#ffc863', 'Sealed letter · Satchel', 10, 0],
  ['Alpine Patrol', '#d43235', '#fffdf1', 'Radio · Safety straps', 20, 0],
  ['Moss Trail', '#237358', '#f3ab43', 'Bedroll · Tin cup', 30, 0],
  ['Aurora', '#6141bc', '#83f7de', 'Winged earmuffs', 40, 0],
  ['Sun King', '#f29b1f', '#26324d', 'Gold coat · Crown', 50, 0],
]
export const dispatchNotes = [
  'Steer through all six arches. Ease off the turn before the next one.',
  'Aim for the middle of the narrow gates at 2 and 5.',
  'Hold Tuck under both low boughs. Stay on the snow.',
  'Tuck at the low signs. Release Tuck early to stand tall.',
  'Jump when the sign lights up. There’s a second log at gate 6.',
  'Brake at gates 3 and 6. Release between them to build speed.',
  'Line up before the three narrow gates. Save the long turn for gate 7.',
  'Jump, then stand tall. Hold Tuck under the fourth gate.',
  'Deep snow slows your board. Bring it straight for gate 4.',
  'Stand tall, jump the log, then save room to brake after the long turn.',
  'Release the turn early on ice. Go straight through gate 4.',
  'Slide over two icy patches. Aim for the centre on the final bend.',
  'Carry speed out of deep snow and let the ice do the work.',
  'Hold your line on ice. Jump both logs and land before the bend.',
  'Jump for the bell at gate 2. Release Tuck before gate 4.',
  'Stand tall, jump, then brake through the fourth arch.',
  'Thread gate 3, then ring both bells. Stand tall after the first.',
  'Jump just after each icy patch. Tuck under the last branch.',
  'Tuck on the way out of deep snow. Centre the last arch.',
  'Fly for the bell, brake on landing and straighten for gate 9.',
  'Lean left through gates 3 and 7. Start the turn just before the sign.',
  'Two right carves. Leave room to straighten before the next turn.',
  'Carve left, brake upright, then carve right. Brake upright again at 8.',
  'Let go after the right carve. Ride straight, then lean left.',
  'Turn left into the bell jump and stand before the centre gate.',
  'Brake after the low gate. The last arch needs a right carve.',
  'Jump for two bells and finish standing tall on the brake.',
  'Exit deep snow with a left turn. Jump before the ice.',
  'Carve right first. Brake upright and line up for the narrow return.',
  'Switch edges twice. Jump for the bell and finish straight.',
  'Clear the first log, tuck, then leap again. Watch for the last log.',
  'Hold your second turn short to leave room for the high bell.',
  'Thread the arch, tuck and turn each way. Jump for the last bell.',
  'Carve right and back left. Straighten before the final log.',
  'Stand at gate 2. Brake upright at 3 and tuck after both carves.',
  'Turn left at gate 6, brake upright, then turn right at 9.',
  'Glide on ice, tuck, carve left and lift for the bell.',
  'Tuck after the left carve. Jump high, then brake upright.',
  'Brake after the first jump. Ring the bell before the narrow finish.',
  'Jump for the bell after the ice. Brake at 10 and finish carving left.',
  'Go straight from ice into the narrow gate. Ring the first bell at 4.',
  'Straighten early. Brake upright before the bell and tuck after it.',
  'Tuck after braking. Ring the bell, then brake upright to finish.',
  'Tuck at the low gate, thread the narrow one and jump the log.',
  'Hold the brake upright after the left turn. Keep a little speed for the ice.',
  'Ring the first bell, jump the log at 6 and ring the final bell.',
  'Tuck at 9. Carve right, clear the log and brake upright.',
  'Jump, brake upright and ring the bell. Turn both ways before the ice.',
  'Line up on ice. Jump the log, then tuck for the right turn.',
  'Clear the log after the upright brake. Ring the final bell for Sola.',
]
export const missedSign = [
  'Aim for the gap between the poles.',
  'Try a smaller turn through the centre.',
  'Hold Tuck through the arch with both feet down.',
  'Release Tuck early. Stay on the snow.',
  'Jump when the sign lights up.',
  'Hold Brake while crossing the line.',
  'Lean left just before the line.',
  'Lean right just before the line.',
  'Let the board glide. End the turn early.',
  'Stay close to the middle of the arch.',
  'Aim high. Jump when the bell lights up.',
  'Release Tuck, then brake through the arch.',
  'Let go of both turns before the line.',
]
export const actionIcons = [
  'gate',
  'thread',
  'down',
  'up',
  'jump',
  'brake',
  'left',
  'right',
  'ice',
  'gate',
  'bell',
  'brake',
  'center',
]
export function snowIcon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${rideIcons[name]}</svg>`
}

export function journeyTotal(book) {
  let done = 0,
    stars = 0
  for (const entry of book.pages) {
    if (!entry.best) break
    stars += entry.stars
    done++
  }
  return { done, stars }
}

export function ownsSuit(index, total) {
  const suit = riderSuits[index]
  return Boolean(suit && total.done >= suit[4] && total.stars >= suit[5])
}

export function journeySave(book, storage = () => localStorage) {
  const key = 'lastlight.sola.v1'
  let active = 0,
    sound = true,
    available = true
  const records = [0, 0, 0, 0]
  function read() {
    try {
      const saved = JSON.parse(storage().getItem(key) ?? 'null')
      return saved?.version === 1 ? saved : null
    } catch {
      available = false
      return null
    }
  }
  const saved = read()
  if (typeof saved?.sound === 'boolean') sound = saved.sound
  if (Number.isInteger(saved?.suit) && ownsSuit(saved.suit, journeyTotal(book))) active = saved.suit
  function merge(data) {
    if (!Array.isArray(data?.records)) return
    for (let i = 0; i < records.length; i++) {
      const ticks = data.records[i]
      if (
        Number.isInteger(ticks) &&
        ticks > 0 &&
        ticks <= 8100 &&
        (!records[i] || records[i] > ticks)
      )
        records[i] = ticks
    }
  }
  merge(saved)
  function write() {
    merge(read())
    try {
      storage().setItem(key, JSON.stringify({ version: 1, suit: active, sound, records }))
      available = true
    } catch {
      available = false
    }
    return available
  }
  return {
    get sound() {
      return sound
    },
    get suit() {
      return active
    },
    get saved() {
      return available
    },
    records,
    saveTime(index, ticks) {
      if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= 4 ||
        !Number.isInteger(ticks) ||
        ticks < 1 ||
        ticks > 8100
      )
        return false
      if (records[index] && records[index] <= ticks) return false
      records[index] = ticks
      write()
      return true
    },
    switchSound() {
      sound = !sound
      write()
      return sound
    },
    wear(index) {
      if (!Number.isInteger(index) || !ownsSuit(index, journeyTotal(book))) return false
      active = index
      write()
      return true
    },
  }
}

function nextPatch(total) {
  const next = riderSuits.findIndex((s, i) => !ownsSuit(i, total))
  if (next === -1) return total.stars === 150 ? 'Every star earned' : 'All outfits open'
  const [name, , , , done, stars] = riderSuits[next]
  return `${name} at ${stars ? stars + ' stars' : done === 1 ? 'first finish' : done + ' trails'}`
}

export function mountWardrobe(book, save, preview, close) {
  const el = k => document.getElementById(k)
  const rack = el('looks')
  let selected = 0
  const buttons = riderSuits.map(([name, color], index) => {
    const b = document.createElement('button')
    b.dataset.suit = index
    b.style.setProperty('--swatch', color)
    b.title = name
    b.innerHTML = illustratedCoat(index) + '<i aria-hidden="true"></i>'
    b.onclick = () => choose(index)
    rack.append(b)
    return b
  })
  function choose(index) {
    selected = (index + buttons.length) % buttons.length
    const total = journeyTotal(book)
    let count = 0
    buttons.forEach((b, j) => {
      const has = ownsSuit(j, total)
      const wearing = j === save.suit
      count += Number(has)
      b.dataset.state = wearing ? 'worn' : has ? 'owned' : 'locked'
      b.setAttribute('aria-pressed', String(selected === j))
      b.setAttribute(
        'aria-label',
        `${b.title}, ${wearing ? 'wearing' : has ? 'unlocked' : 'locked'}`,
      )
      b.querySelector('i').innerHTML = wearing ? snowIcon('check') : has ? '' : snowIcon('lock')
    })
    const [name, , , detail, done, stars] = riderSuits[selected]
    const owned = ownsSuit(selected, total)
    const target = stars || done
    const value = stars ? total.stars : total.done
    el('suit-collection').textContent = `Sola’s outfits · ${count} / 8`
    el('outfit-name').textContent = name
    el('outfit-detail').textContent = detail
    el('goal-caption').textContent = owned
      ? selected === save.suit
        ? 'On the mountain'
        : 'Ready to wear'
      : stars
        ? 'Collect stars'
        : done === 1
          ? 'Finish your first trail'
          : 'Finish trails'
    el('goal-progress').textContent = owned ? '' : `${value} / ${target}`
    el('suit-track').value = owned ? 1 : value / target
    const button = el('wear-suit')
    el('collection').dataset.locked = String(!owned)
    button.querySelector('span').textContent = selected === save.suit ? 'Done' : 'Wear'
    button.setAttribute(
      'aria-label',
      selected === save.suit ? 'Back to slopes' : owned ? 'Wear ' + name : 'Preview only',
    )
    button.disabled = !owned
    preview(selected)
  }
  function leave(wear = false) {
    if (wear && !save.wear(selected)) return
    close(save.suit, wear)
  }
  el('leave-closet').onclick = () => leave()
  el('wear-suit').onclick = () => leave(true)
  el('prev-suit').onclick = () => choose(selected - 1)
  el('next-suit').onclick = () => choose(selected + 1)
  function keys(event) {
    const n = { ArrowUp: -4, ArrowDown: 4, ArrowLeft: -1, ArrowRight: 1 }[event.code]
    if (n) {
      event.preventDefault()
      choose(selected + n)
      buttons[selected].focus({ preventScroll: true })
    } else if (event.code === 'Escape') {
      event.preventDefault()
      leave()
    }
  }
  return {
    open() {
      choose(save.suit)
      buttons[selected].focus({ preventScroll: true })
    },
    keys,
  }
}

function trailDrawing(page) {
  const last = page.stops.length - 1
  const points = page.stops.map(({ lane }, i) => [11 + (308 * i) / last, 34 + lane * 8])
  const path = points.map(p => p.join(' ')).join('L')
  return (
    `<path d="M${path}" stroke="currentColor" fill="none" stroke-width="2.6" stroke-linejoin="round"/>` +
    points
      .map(([x, y], j) => {
        const kind = page.stops[j].action
        return `<circle cx="${x}" cy="${y}" r="${kind ? 7 : 4}" fill="${kind ? '#ee6635' : '#fff9e9'}" stroke="currentColor" stroke-width="2"/>`
      })
      .join('')
  )
}

export function mountSignals(book, run, home) {
  const el = k => document.getElementById(k)
  const pane = el('signal-book'),
    routes = el('signal-trails')
  const digits = n => String(n).padStart(2, '0')
  let selected = 1,
    region = -1
  const mountain = reliefScene()
  const nodes = Array.from({ length: 10 }, () => {
    const b = document.createElement('button')
    b.onclick = () => show(+b.dataset.expedition)
    b.innerHTML = '<b></b><small aria-hidden="true"></small><i aria-hidden="true"></i>'
    routes.append(b)
    return b
  })
  function show(n) {
    selected = n
    const page = almanac[n - 1]
    const score = book.pages[n - 1]
    const frontier = book.newest(),
      blocked = n > frontier
    const start = page.range * 10
    const total = journeyTotal(book)
    region = page.range
    pane.dataset.region = region
    pane.dataset.locked = String(blocked)
    el('signal-title').textContent = page.name
    el('trail-caption').textContent = digits(n) + ' · ' + page.name
    el('signal-range').textContent = ranges[region]
    el('signal-label').innerHTML =
      ranges[region] + ' · ' + digits(n) + '<span class="reader"> / 50</span>'
    stampRow(pane.querySelector('.rating'), score.stars)
    stampRow(pane.querySelector('.rank-stamps'), score.stars)
    el('signal-order').textContent = dispatchNotes[n - 1]
    el('map-stamps').textContent = `${total.done} / 50 delivered`
    el('next-supply').textContent = nextPatch(total)
    el('signal-gates').title = page.name + ' · Plan the ' + page.stops.length + ' gates'
    el('signal-gates').setAttribute('aria-label', el('signal-gates').title)
    el('signal-line').innerHTML = trailDrawing(page)
    el('signal-best').textContent = score.best
      ? '★'.repeat(score.stars) + '  ' + (score.best / 60).toFixed(2) + ' s'
      : blocked
        ? 'Finish trail ' + digits(n - 1)
        : 'Ready to ride'
    const go = el('signal-go')
    go.querySelector('span').textContent = blocked ? 'Back to ' + digits(frontier) : 'Ride'
    go.classList.toggle('locked', blocked)
    go.setAttribute('aria-label', blocked ? 'Return to trail ' + frontier : 'Ride ' + page.name)
    nodes.forEach((b, j) => {
      const number = start + j + 1
      const row = book.pages[number - 1]
      const status = row.best ? 'won' : number > frontier ? 'locked' : 'open'
      b.dataset.expedition = number
      b.dataset.status = status
      b.setAttribute('aria-pressed', String(number === n))
      b.setAttribute(
        'aria-label',
        number +
          '. ' +
          almanac[number - 1].name +
          '. ' +
          (row.best ? row.stars + ' stars' : status),
      )
      b.querySelector('b').textContent = number
      b.querySelector('small').innerHTML = row.best
        ? '★'.repeat(row.stars)
        : status === 'locked'
          ? snowIcon('lock')
          : ''
    })
    mountain.paint(region)
  }
  function list(start = book.newest()) {
    if (!pane.open) pane.showModal()
    show(start)
    pane.scrollTop = 0
    el('signal-go').focus({ preventScroll: true })
  }
  el('campaign').onclick = () => list()
  el('trail-caption').onclick = el('signal-gates').onclick = () => {
    const page = almanac[selected - 1]
    el('plan-name').textContent = page.name
    const rows = page.stops.map(({ lane, action }, n) => {
      const row = document.createElement('li')
      row.innerHTML =
        '<b>' +
        digits(n + 1) +
        '</b><i>' +
        snowIcon(actionIcons[action]) +
        '</i><span>' +
        tasks[action] +
        '</span><small>' +
        (lane < 0 ? 'Left' : lane > 0 ? 'Right' : 'Centre') +
        '</small>'
      return row
    })
    el('gate-order').replaceChildren(...rows)
    el('route-plan').showModal()
    el('route-plan').scrollTop = 0
  }
  el('back-to-map').onclick = el('close-plan').onclick = () => el('route-plan').close()
  el('map-home').onclick = () => {
    pane.close()
    home(false)
  }
  el('signal-go').onclick = () => {
    if (selected > book.newest()) return show(book.newest())
    pane.close()
    run(selected)
  }
  function chapter(delta) {
    const first = ((region + delta + 5) % 5) * 10 + 1
    show(Math.min(first + 9, Math.max(first, book.newest())))
  }
  el('previous-range').onclick = () => chapter(-1)
  el('next-range').onclick = () => chapter(1)
  el('leave-signals').onclick = () => {
    pane.close()
    home(true)
  }
  el('logbook').onclick = () => {
    const total = journeyTotal(book)
    el('map-stamps').textContent = total.done + ' / 50 delivered'
    el('home-stars').textContent = total.stars + ' / 150 stars'
    el('next-supply').textContent = nextPatch(total)
    el('suit-collection').textContent =
      'Sola’s outfits · ' + riderSuits.filter((s, i) => ownsSuit(i, total)).length + ' / 8'
    const buttons = ranges.map((range, index) => {
      const start = index * 10
      const chapter = book.pages.slice(start, start + 10)
      const b = document.createElement('button')
      const stars = chapter.reduce((sum, page) => sum + page.stars, 0)
      b.innerHTML =
        '<b>' +
        range +
        '</b><span>' +
        chapter.filter(row => row.best).length +
        ' / 10</span><strong>★ ' +
        stars +
        '</strong>'
      b.onclick = () => {
        el('journal').close()
        list(Math.max(start + 1, Math.min(start + 10, book.newest())))
      }
      return b
    })
    el('chapters').replaceChildren(...buttons)
    el('journal').showModal()
  }
  el('close-log').onclick = () => el('journal').close()
  pane.addEventListener('keydown', event => {
    if (event.metaKey || event.altKey || event.ctrlKey || event.isComposing) return
    // The path bends in a different place on each mountain. Follow its numbers.
    const arrow = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.code]
    if (arrow) show(Math.max(1, Math.min(almanac.length, selected + arrow)))
    else if (event.code === 'Home') show(1)
    else if (event.code === 'End') show(almanac.length)
    else if (event.code === 'PageUp' || event.code === 'PageDown')
      chapter(event.code === 'PageUp' ? -1 : 1)
    else return
    event.preventDefault()
    el('signal-go').focus({ preventScroll: true })
  })
  return { list }
}
