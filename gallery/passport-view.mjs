// The passport on screen: one stamp in the header, one sheet, one quiet slip
// of paper when something was earned. The rules live in passport.mjs.
import {
  passport,
  challengesFor,
  levelAt,
  rankAt,
  streakNow,
  suggest,
  dayNumber,
  facts,
} from './passport.mjs'
import { games, badges } from './passport-book.mjs'
import { tones, wakeTones } from './tones.mjs'

const home = 'https://veyra-lang.github.io/veyra/'
const node = (tag, cls = '', text = null) => {
  const el = document.createElement(tag)
  if (cls) el.className = cls
  if (text !== null) el.textContent = text
  return el
}
const svg = (path, box = 24) =>
  '<svg viewBox="0 0 ' +
  box +
  ' ' +
  box +
  '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  path +
  '"/></svg>'
const sun =
  'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM12 2v2.4M12 19.6V22M2 12h2.4M19.6 12H22M4.9 4.9l1.7 1.7M17.4 17.4l1.7 1.7M4.9 19.1l1.7-1.7M17.4 6.6l1.7-1.7'
const flame =
  'M12 2.5c.6 3.4 5.6 5.3 5.6 10.6A5.7 5.7 0 0 1 12 19a5.7 5.7 0 0 1-5.6-5.9c0-2.4 1.3-3.7 2.2-5 .5 1.6 1.4 2.4 2.2 2.6C10.300 8.200 10.200 5.200 12 2.500Z'
const medalNames = ['No medal', 'Bronze', 'Silver', 'Gold']

export function medalArt(medal) {
  const tone = ['#5d6675', '#d08a55', '#cfd9e6', '#ffce54'][medal]
  const dark = ['#3b4351', '#8a4f28', '#8593a8', '#c98a15'][medal]
  let teeth = ''
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI) / 24,
      r = i % 2 ? 41 : 44.5
    teeth +=
      (i ? 'L' : 'M') + (50 + r * Math.cos(a)).toFixed(2) + ' ' + (62 + r * Math.sin(a)).toFixed(2)
  }
  return (
    '<svg class="passMedal" viewBox="0 0 100 110" aria-hidden="true"><path d="M30 2h15l9 30-14 6Z" fill="#d5503f"/><path d="M70 2H55L42 33l17 6Z" fill="#f17a5c"/><path d="' +
    teeth +
    'Z" fill="' +
    dark +
    '"/><circle cx="50" cy="62" r="36" fill="' +
    tone +
    '"/><circle cx="50" cy="62" r="29" fill="none" stroke="' +
    dark +
    '" stroke-width="2"/>' +
    (medal
      ? '<path d="m50 43 5.700 12.200 13.300 1.600-9.900 9.100 2.700 13.100L50 72.500 38.200 79l2.700-13.100L31 56.800l13.300-1.600Z" fill="#fff" fill-opacity=".9"/>'
      : '<path d="M39 62h22" stroke="#aab4c4" stroke-width="4" stroke-linecap="round"/>') +
    '</svg>'
  )
}

let sheet = null,
  here = '',
  root = '../../',
  slips = [],
  showing = false,
  shelf = null

const link = (game, to = '') => {
  const { url } = games[game]
  return (location.protocol === 'file:' ? home : root) + url + to
}
function badgeRow(page) {
  const f = facts(page)
  return badges.map(b => {
    const item = node('li', page.badges[b.id] ? 'has' : '')
    item.innerHTML = svg(b.game ? games[b.game].glyph : b.glyph)
    const text = node('span')
    text.append(node('b', '', b.name), node('small', '', b.text))
    item.append(text)
    const [n, all] = b.count?.(f) ?? []
    if (!page.badges[b.id] && all > 1) item.append(node('em', '', Math.min(n, all) + '/' + all))
    return item
  })
}
function modeLinks(id, page, date) {
  const game = games[id]
  const list = [['Play', '']]
  if (game.campaign) list.push(['Campaign', game.campaign])
  if (game.daily) list.push([game.daily, '?daily=1'])
  if (game.rush) list.push([game.rush, '?rush=1'])
  return list.map(([name, to]) => {
    const a = node('a', '', name)
    a.href = link(id, to)
    const medal = to === '?daily=1' && page.today.day === date ? page.today.medals[id] : 0
    const best = to === '?rush=1' ? page.best[id]?.rush : undefined
    if (medal) a.append(node('i', 'coin m' + medal, medalNames[medal]))
    else if (best !== undefined) a.append(node('i', '', 'best ' + best))
    return a
  })
}
function fill(tab) {
  const page = passport.read(),
    date = passport.day
  const { level, into, need, share } = levelAt(page.xp)
  const days = streakNow(page.streak, date)
  const $ = q => sheet.querySelector(q)
  $('.passLevel').style.setProperty('--share', share)
  $('.passLevel b').textContent = level
  $('.passRank').textContent = rankAt(level)
  $('.passXp').textContent = into + ' / ' + need + ' XP to level ' + (level + 1)
  $('.passBar i').style.width = 100 * share + '%'
  $('.passStreak').innerHTML = svg(flame)
  $('.passStreak').append(
    node('b', '', String(days)),
    node('small', '', days === 1 ? 'day in a row' : 'days in a row'),
  )
  $('.passStreak').title =
    'Finish a run in any game to keep your streak. One missed day a week is forgiven.'
  for (const b of sheet.querySelectorAll('.passTabs button'))
    b.setAttribute('aria-pressed', String(b.dataset.tab === tab))
  const body = $('.passBody')
  body.replaceChildren()
  if (tab === 'today') {
    if (here) {
      const now = node('section', 'passHere')
      now.style.setProperty('--tone', games[here].tone)
      now.innerHTML = svg(games[here].glyph)
      const text = node('div')
      text.append(node('h3', '', games[here].name))
      const row = node('p', 'passModes')
      row.append(...modeLinks(here, page, date))
      text.append(row)
      now.append(text)
      body.append(now)
    }
    const next = suggest(page, date, here)
    body.append(node('h3', 'passHead', 'Today’s three'))
    const list = node('ol', 'passTasks')
    for (const task of challengesFor(date)) {
      const done = page.today.done.includes(task.id)
      const item = node('li', done ? 'done' : ''),
        go = node('a')
      go.href = link(task.game, task.to)
      go.style.setProperty('--tone', games[task.game].tone)
      go.innerHTML = svg(games[task.game].glyph)
      const text = node('span')
      text.append(node('b', '', games[task.game].name), node('small', '', task.text))
      const state = done
        ? 'Done'
        : (task.times ?? 1) > 1
          ? (page.today.hits[task.id] ?? 0) + ' / ' + task.times
          : '+60 XP'
      go.append(text, node('em', '', state))
      item.append(go)
      list.append(item)
    }
    body.append(list)
    const left = 24 - new Date().getUTCHours()
    body.append(
      node(
        'p',
        'passNote',
        (next.kind === 'task' ? 'Finish all three for 60 XP more. ' : 'All three are done. ') +
          'New ones in ' +
          left +
          (left === 1 ? ' hour.' : ' hours.'),
      ),
    )
    if (next.kind !== 'task') {
      const go = node('a', 'passNext')
      go.href = link(next.game, next.to)
      go.style.setProperty('--tone', games[next.game].tone)
      go.innerHTML = svg(games[next.game].glyph)
      const text = node('span')
      text.append(
        node('small', '', 'Play next'),
        node('b', '', games[next.game].name),
        node('small', '', next.text),
      )
      go.append(text)
      body.append(go)
    }
  } else if (tab === 'games') {
    const list = node('ul', 'passGames')
    const f = facts(page)
    for (const id of Object.keys(games)) {
      const item = node('li')
      item.style.setProperty('--tone', games[id].tone)
      const a = node('a')
      a.href = link(id)
      a.innerHTML = svg(games[id].glyph)
      const text = node('span')
      const stars = f.starsIn(id),
        n = page.runs[id]?.n ?? 0
      const facts1 = [n ? n + (n === 1 ? ' run' : ' runs') : 'Not played yet']
      if (stars) facts1.push(stars + ' ★')
      if (page.best[id]?.rush !== undefined) facts1.push(games[id].rush + ' ' + page.best[id].rush)
      text.append(node('b', '', games[id].name), node('small', '', facts1.join(' · ')))
      a.append(text)
      const medal = page.today.day === date ? page.today.medals[id] : 0
      item.append(a)
      if (games[id].daily) {
        const day = node('a', 'passDay' + (medal ? ' m' + medal : ''))
        day.href = link(id, '?daily=1')
        day.innerHTML = svg(sun)
        day.title = games[id].daily + (medal ? ' · ' + medalNames[medal] : '')
        day.setAttribute('aria-label', day.title)
        item.append(day)
      }
      list.append(item)
    }
    body.append(list)
  } else {
    const list = node('ul', 'passBadges')
    list.append(...badgeRow(page))
    body.append(
      node('p', 'passNote', Object.keys(page.badges).length + ' of ' + badges.length + ' stamps'),
      list,
    )
  }
  body.scrollTop = 0
  $('.passSound').textContent = tones.muted ? 'Sound off' : 'Sound on'
  $('.passSound').setAttribute('aria-pressed', String(!tones.muted))
  $('.passKept').textContent = passport.saved
    ? 'Kept in this browser only.'
    : 'Storage is blocked. Progress stays in this tab.'
}
let hold = () => {}
export function openSheet(tab = 'today') {
  fill(tab)
  if (sheet.open) return
  sheet.showModal()
  hold(true)
}
function build(button) {
  sheet = node('dialog')
  sheet.id = 'passSheet'
  sheet.setAttribute('aria-label', 'Player passport')
  sheet.innerHTML =
    '<div class="passTop"><div class="passLevel"><b></b></div><div class="passWho"><span class="passRank"></span><span class="passXp"></span><span class="passBar"><i></i></span></div><div class="passStreak"></div><button class="passClose" aria-label="Close passport">✕</button></div>' +
    '<div class="passTabs" role="group" aria-label="Passport pages"><button data-tab="today">Today</button><button data-tab="games">Games</button><button data-tab="stamps">Stamps</button></div>' +
    '<div class="passBody"></div><div class="passFoot"><button class="passSound"></button><button class="passFull">Full screen</button><small class="passKept"></small></div>'
  document.body.append(sheet)
  sheet.addEventListener('keydown', ev => ev.stopPropagation())
  sheet.addEventListener('close', () => hold(false))
  sheet.addEventListener('click', ev => {
    if (ev.target === sheet) sheet.close()
  })
  sheet.querySelector('.passClose').onclick = () => sheet.close()
  sheet.querySelector('.passSound').onclick = () => {
    tones.mute(!tones.muted)
    tones.play('tap')
    fill(sheet.querySelector('.passTabs [aria-pressed=true]').dataset.tab)
  }
  const full = sheet.querySelector('.passFull')
  full.hidden = !document.fullscreenEnabled
  full.onclick = async () => {
    sheet.close()
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {}
  }
  for (const b of sheet.querySelectorAll('.passTabs button')) b.onclick = () => fill(b.dataset.tab)
  button.onclick = () => {
    button.blur()
    openSheet()
  }
}
function stamp(button) {
  const page = passport.read()
  const { level, share } = levelAt(page.xp)
  button.style.setProperty('--share', share)
  button.querySelector('b').textContent = level
  const left = 3 - page.today.done.length
  button.classList.toggle('open', left > 0)
  const name = 'Passport · level ' + level + (left ? ' · ' + left + ' left today' : ' · day done')
  button.title = name
  button.setAttribute('aria-label', name)
}
function slip() {
  if (showing || !slips.length) return
  const { title, text, gold } = slips.shift()
  showing = true
  shelf.replaceChildren(node('b', '', title), node('span', '', text))
  shelf.classList.toggle('gold', !!gold)
  shelf.classList.add('in')
  setTimeout(
    () => {
      shelf.classList.remove('in')
      setTimeout(() => {
        showing = false
        slip()
      }, 320)
    },
    gold ? 3100 : 1900,
  )
}
function announce(news, button) {
  stamp(button)
  // XP alone is a short slip. Tasks, stamps and levels say what was earned.
  const special = news.tasks.length + news.badges.length + (news.level ? 1 : 0)
  for (const t of news.tasks) slips.push({ title: 'Task done', text: t.text, gold: true })
  for (const b of news.badges) slips.push({ title: 'Stamp · ' + b.name, text: b.text, gold: true })
  if (news.level) slips.push({ title: 'Level ' + news.level, text: rankAt(news.level), gold: true })
  if (!special && news.xp >= 15) slips.push({ title: '+' + news.xp + ' XP', text: 'Passport' })
  if (news.level) tones.play('level')
  if (news.xp) {
    button.classList.remove('bump')
    void button.offsetWidth
    button.classList.add('bump')
  }
  slip()
}

// host is the element that holds the header buttons. Everything else is
// created here, so a page without a passport carries no empty markup.
export function mountPassport({
  host,
  before = null,
  game,
  base = '../../',
  modes = true,
  onhold,
}) {
  if (onhold) hold = onhold
  here = Object.hasOwn(games, game) ? game : ''
  root = base
  wakeTones()
  const button = node('button')
  button.id = 'passport'
  button.type = 'button'
  button.innerHTML = '<b></b>'
  shelf = node('div')
  shelf.id = 'passSlip'
  shelf.setAttribute('role', 'status')
  document.body.append(shelf)
  build(button)
  if (modes && here) {
    const query = new URLSearchParams(location.search)
    const add = (id, key, name, title, art) => {
      if (!name) return
      const active = query.has(key)
      const a = node('a')
      a.id = id
      a.className = 'runLink'
      a.innerHTML = svg(art) + '<span></span>'
      a.lastChild.textContent = active ? 'Leave ' + name : name
      a.href = active ? location.pathname : '?' + key + '=1'
      a.title = active ? 'Back to the game' : title
      a.setAttribute('aria-label', a.title)
      a.classList.toggle('on', active)
      host.insertBefore(a, before)
    }
    const { daily, rush } = games[here]
    add('rushRun', 'rush', rush, rush + ' · play until it ends', flame)
    add('dailyRun', 'daily', daily && 'Daily', daily + ' · the same for everyone today', sun)
  }
  host.insertBefore(button, before)
  stamp(button)
  passport.watch(news => announce(news, button))
  return { button, open: openSheet }
}
export { dayNumber }
