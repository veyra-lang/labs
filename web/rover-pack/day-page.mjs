// One date and one verified board for the home button, time attack banner,
// Rankings and the event page. Loading a record never moves the start button.
import { DAILY_GRID, daily, ruleOf, today } from './calendar.mjs'
import { FIRST_GP } from './course/catalog.mjs'
import { esc } from './hud.mjs'
import { avatar } from './avatar.mjs'

export function dailyLeader(leader, time, status) {
  if (!leader) return `<span>${esc(status)}</span>`
  return `${avatar(leader)}<span>${esc(leader.name)}</span><strong>${time(leader.time)}</strong>`
}

function target(got, time) {
  const leader = got?.rows[0]
  if (!got) return '<p class="day-notice">Offline · Beat your own time</p>'
  if (!leader) return '<p class="day-notice">No times yet. Set the first record!</p>'
  const name = leader.mine ? 'You lead today' : 'Time to beat'
  return `<div class="day-fastest"><span><small>${name}</small><b>${time(leader.time)}</b></span>
    <span class="day-who">${avatar(leader)}<strong>${esc(leader.name)}</strong></span></div>`
}

export function dayLeaders(host, pack, net) {
  const { ui, time } = host
  const dayNow = () => today(host.now())
  let kept = null,
    pending = null,
    checked = 0
  function paint() {
    const board = kept?.day === dayNow() ? kept.board : null
    const top = board?.rows?.[0]
    const content = dailyLeader(
      top,
      time,
      !board
        ? net.link === 'off'
          ? 'Solo available offline'
          : 'Daily leaderboard'
        : 'Set the first time',
    )
    for (const node of ui.querySelectorAll('[data-day-leader]')) {
      if (node.dataset.dayLeader === 'plain') {
        node.textContent = top
          ? top.name + ' · ' + time(top.time)
          : net.link === 'off'
            ? 'Offline'
            : 'Be the first'
      } else node.innerHTML = content
    }
    const card = ui.querySelector('[data-day-best]')
    if (card) card.innerHTML = target(board, time)
    const count = ui.querySelector('[data-day-count]')
    if (count)
      count.textContent = board?.live
        ? board.live + ' racing now'
        : net.can('dayLive')
          ? 'No collisions'
          : 'Solo available'
  }
  function update(day, board) {
    if (day !== dayNow()) return
    kept = { day, board }
    checked = performance.now()
    paint()
  }
  function refresh() {
    const day = dayNow()
    if (document.hidden || (kept?.day === day && performance.now() - checked < 30000)) return
    if (!ui.querySelector('[data-day-leader],[data-day-best]')) return
    if (!net.can('daily')) {
      if (net.link === 'off' || net.link === 'on') paint()
      return
    }
    if (pending === day) return
    pending = day
    const started = performance.now()
    net.ask('board', null, { daily: day, limit: 1 }).then(board => {
      if (pending !== day) return
      pending = null
      if (started >= checked) update(day, board)
    })
  }
  pack.net?.on?.(e => {
    if (e.type !== 'link') return
    if (!net.can('daily')) {
      pending = null
      kept = null
      if (ui.querySelector('[data-day-leader],[data-day-best]')) paint()
    } else refresh()
  })
  return {
    refresh,
    update,
    get() {
      queueMicrotask(refresh)
      return kept?.day === dayNow() ? kept.board : null
    },
  }
}

export function dailyPage(
  host,
  pack,
  { course, best, tabs, tab, ghost, ghosts, streak, air },
  { ladder, days, ghostPick },
) {
  const { icon, time } = host
  const { track, day } = course
  const d = daily(day, host.list.length)
  const name = host.list[track.id].name
  const enabled = !pack.profile.seen.hideDaily
  const conditions = track.id >= FIRST_GP ? ['Dynamic weather & light'] : air
  const info = [Math.round(track.length) + ' m', ...conditions].filter(Boolean).join(' · ')
  const rank = course.top
  const live = pack.net?.state?.features?.dayLive
  const clock = `<div id="ghost">${ghostPick(ghost, ghosts > 1)}</div>`
  const labels = { all: 'Top times', around: 'Near me', friends: 'Friends', own: 'Your attempts' }
  return `<header class="top day-top">
    <button class="return" data-act="circuits">${icon('back')}Daily challenge</button>
    <div class="day-left"><small>Next in</small><b data-next-day></b></div>
  </header>
  <main class="day-page scroll" data-race-day="${day}">
    <section class="day-brief">
      <div class="day-poster">
        <img alt="" src="${host.asset(host.shot(track.id))}" fetchpriority="high">
        ${host.map(track, true)}
        <div><p>${icon('race')} ${esc(ruleOf(d.rule).name)}</p>
        <h1>${esc(name)}</h1>
        <small>${esc(info)}</small></div>
      </div>
      <div class="day-kit">
        <span><small>${day >= DAILY_GRID ? 'Your rover' : 'From your garage'}</small>
          <b>${esc(course.rover)}</b>${day >= DAILY_GRID ? '<small>Standard tune</small>' : ''}</span>
        <button class="day-traffic" data-act="day-traffic" aria-pressed="${enabled}">
          ${icon('online')}<span>Live drivers<small data-day-count>${live ? 'No collisions' : 'Solo available'}</small></span><b>${enabled ? 'On' : 'Off'}</b>
        </button>
      </div>
    </section>
    <section class="day-times table">
      <div class="day-best" data-day-best>${rank ? target(rank, time) : '<p class="day-notice">Checking today’s times…</p>'}</div>
      <div class="day-personal"><span>${best ? 'Your best <b>' + time(best) + '</b>' : 'Your first run'}</span>
       <span>${streak > 1 ? streak + ' days in a row' : course.laps + (course.laps === 1 ? ' lap' : ' laps')}</span></div>
      <div class="tabs" role="tablist">${tabs.map(([id, name]) => `<button role="tab" aria-selected="${id === tab}" class="tab ${id === tab ? 'on' : ''}" data-act="board:${id}">${labels[id] ?? name}</button>`).join('')}</div>
      <div id="board" class="scroll"></div>
    </section>
    <section class="day-medals">
      <details><summary>${icon('cup')}Medal targets &amp; streak</summary>
        <div id="ladder">${ladder(course.reference, best, day, course.id)}</div>${days(day, streak)}
      </details>
    </section>
  </main>
  <footer class="day-go">
    ${clock}
    <button class="action" data-act="start" data-first>Race today ${icon('arrow')}</button>
  </footer>`
}
