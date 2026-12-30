// A daily run and an endless run end the same way in every game: a medal, the
// thresholds, one line on what to improve and a way back in. The game decides
// the score. This file never does.
import { passport, dailySeed, dayNumber, challengesFor, streakNow } from './passport.mjs'
import { games } from './passport-book.mjs'
import { medalArt, openSheet } from './passport-view.mjs'
import { tones } from './tones.mjs'

const names = ['No medal', 'Bronze', 'Silver', 'Gold']
const weekday = day =>
  ['Thursday', 'Friday', 'Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday'][day % 7]

export function runMode(search = location.search) {
  const query = new URLSearchParams(search)
  if (query.has('daily')) return 'daily'
  if (query.has('rush')) return 'rush'
  return ''
}
// marks are the bronze, silver and gold thresholds in that order.
export function medalFor(score, marks, low = false) {
  let medal = 0
  marks.forEach((mark, i) => {
    if (low ? score <= mark : score >= mark) medal = i + 1
  })
  return medal
}

export function runFrame(app, options) {
  const { mode, unit = 'points', low = false, retry } = options
  const id = app.meta.id
  const query = new URLSearchParams(location.search)
  // A fixed day in the address opens a past daily run. It earns no medal.
  const asked = Number(query.get('day'))
  const today = passport.day
  const day = Number.isInteger(asked) && asked > 20000 && asked <= today ? asked : today
  const free = Number(query.get('seed'))
  const seed =
    mode === 'daily'
      ? dailySeed(id, day)
      : Number.isInteger(free) && free > 0 && free < 2 ** 31
        ? free
        : Math.floor(Math.random() * 2 ** 31) || 1
  let marks = options.marks ?? [],
    closing = null
  const name = games[id][mode === 'daily' ? 'daily' : 'rush']
  const label = mode === 'daily' ? name + ' ' + dayNumber(day) : name
  document.body.classList.add('inRun', mode + 'Run')
  const brand = app.$?.('genre')
  if (brand) {
    brand.hidden = false
    brand.textContent = label + (mode === 'daily' ? ' · ' + weekday(day) : '')
  }
  const card = document.createElement('dialog')
  card.id = 'runCard'
  card.setAttribute('aria-labelledby', 'runTitle')
  card.innerHTML =
    '<div id="runArt"></div><small id="runLabel"></small><h2 id="runTitle"></h2><p id="runScore"></p><ol id="runMarks"></ol><p id="runNote"></p>' +
    '<div class="runRow"><button id="runAgain"></button><a id="runNext"></a></div><div class="runRow quiet"><button id="runShare">Copy result</button><button id="runBack">Look at the board</button></div>'
  card.addEventListener('keydown', ev => {
    ev.stopPropagation()
    if (ev.code === 'KeyR') card.querySelector('#runAgain').click()
  })
  document.body.append(card)
  const $ = q => card.querySelector(q)
  $('#runBack').onclick = () => {
    card.close()
    options.back?.()
  }
  let last = null
  function again() {
    card.close()
    clearTimeout(closing)
    retry?.()
  }
  $('#runAgain').onclick = again
  $('#runShare').onclick = async () => {
    const url =
      'https://veyra-lang.github.io/veyra/' +
      games[id].url +
      (mode === 'daily' ? '?daily=1' : '?rush=1')
    const text =
      app.meta.name +
      ' · ' +
      label +
      '\n' +
      ['–', '●○○', '●●○', '●●●'][last.medal] +
      ' ' +
      last.words +
      '\n' +
      url
    try {
      await navigator.clipboard.writeText(text)
      $('#runShare').textContent = 'Copied'
    } catch {
      $('#runShare').textContent = 'Copy blocked'
    }
    setTimeout(() => ($('#runShare').textContent = 'Copy result'), 1600)
  }
  const goal = mark => (options.mark ? options.mark(mark) : mark + ' ' + unit)
  const say = score => (options.words ? options.words(score) : score + ' ' + unit)
  function show(score, { note = '', title = '', wait = 700, lost = false } = {}) {
    const medal = lost ? 0 : medalFor(score, marks, low)
    const page = passport.read()
    const past = page.best[id]?.[mode === 'daily' ? 'daily' : 'rush']
    const counted = day === today
    if (counted) {
      if (lost && mode === 'daily') passport.report(id, 'lost', { mode })
      else passport.report(id, 'medal', { mode, medal, ...(mode === 'rush' ? { score, low } : {}) })
    }
    last = { score, medal, words: say(score) }
    const record = mode === 'rush' && past !== undefined && (low ? score < past : score > past)
    $('#runArt').innerHTML = medalArt(medal)
    $('#runLabel').textContent = label
    $('#runTitle').textContent =
      title || (record ? 'New best' : lost ? 'So close' : medal ? names[medal] : 'Good start')
    $('#runScore').textContent = lost ? note : last.words
    $('#runMarks').replaceChildren(
      ...marks.map((mark, i) => {
        const li = document.createElement('li')
        li.className = medal > i ? 'got' : ''
        li.innerHTML = '<i class="coin m' + (i + 1) + '"></i>'
        li.append(goal(mark))
        return li
      }),
    )
    const now = passport.read(),
      streak = streakNow(now.streak, today)
    const next = marks[medal]
    $('#runNote').textContent =
      (lost
        ? ''
        : note ||
          (medal < 3 && next !== undefined
            ? names[medal + 1] + ': ' + goal(next) + '.'
            : 'Nothing left to prove today.')) +
      (counted ? '' : ' This is a past day, so it earns no medal.') +
      (streak > 1 ? ' ' + streak + ' days in a row.' : '')
    $('#runAgain').textContent =
      mode === 'daily'
        ? medal === 3
          ? 'Play it again'
          : 'Try for ' + (names[medal + 1] ?? 'gold').toLowerCase()
        : 'One more run'
    const left = challengesFor(today).find(t => !now.today.done.includes(t.id) && t.game !== id)
    const go = $('#runNext')
    go.hidden = false
    if (left) {
      go.textContent = 'Next task · ' + games[left.game].name
      go.href =
        location.protocol === 'file:'
          ? '#'
          : (options.base ?? '../../') + games[left.game].url + (left.to ?? '')
      go.onclick = null
    } else {
      go.textContent = 'See passport'
      go.href = '#'
      go.onclick = ev => {
        ev.preventDefault()
        openSheet()
      }
    }
    clearTimeout(closing)
    closing = setTimeout(() => {
      tones.play(medal ? 'win' : 'lose')
      if (!card.open) card.showModal()
      $('#runAgain').focus({ preventScroll: true })
    }, wait)
    return medal
  }
  return {
    mode,
    day,
    seed,
    label,
    // Monday starts gently and Sunday is the hardest day.
    weekday: (day + 3) % 7,
    get marks() {
      return marks
    },
    set marks(list) {
      marks = list
    },
    get open() {
      return card.open
    },
    finish: show,
    // Shows the last card again. It reports nothing.
    reopen() {
      if (last && !card.open) card.showModal()
    },
    cancel() {
      clearTimeout(closing)
      if (card.open) card.close()
    },
  }
}
