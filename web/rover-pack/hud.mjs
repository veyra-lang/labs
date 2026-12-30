// Race display: turbo, chain, gaps, names over the rovers and the rules
// of the mode. Writes to the page only when something changed.
import { TURBO, HZ } from './race.mjs'
import { medals, MEDALS } from './calendar.mjs'

const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
const points = n => Math.round(n).toLocaleString('en-US')

export function hud(host, race, flow, extras) {
  const { icon, time, ui } = host
  const plan = race.plan
  const root = ui.querySelector('.hud')
  if (!root || !plan) return null
  const actual = race.local.actual
  const me = race.me
  const turbo = !!plan.turbo
  const wrap = document.createElement('div')
  wrap.className = 'pack-hud'
  wrap.innerHTML = `
  <div class="tags" aria-hidden="true">${race.players.map((p, i) => (i === me ? '' : `<span data-tag="${i}" style="--paint:${host.paint[p.loadout.skin]}">${esc(p.name)}</span>`)).join('')}</div>
  <div class="chain" hidden><div class="move"></div><div class="sum"><b class="pts"></b><i class="mult"></i></div><div class="fuse"><i></i></div></div>
  <div class="pops" aria-hidden="true"></div>
  <div class="gaps"></div>
  ${turbo ? `<div class="tank"><span>${icon('bolt')}Turbo<kbd>Shift</kbd></span><div class="cell"><i></i></div></div>` : ''}
  <div class="style-score">${icon('star')}<b>0</b></div>
  ${plan.items?.nuts ? `<div class="nuts">${[0, 1, 2].map(k => `<i data-nut="${k}">${icon('settings')}</i>`).join('')}</div>` : ''}
  <div class="mode-panel"></div>
  <div class="call" hidden></div>
  <div class="flash"></div>`
  root.append(wrap)
  root.classList.toggle('endless', plan.rules?.kind === 'knockout')
  if (turbo && host.settings().touch) {
    const right = root.querySelector('.pedals > :last-child')
    if (right) {
      const b = document.createElement('button')
      b.className = 'pedal turbo'
      b.dataset.hold = 'turbo'
      b.setAttribute('aria-label', 'Turbo')
      b.innerHTML = icon('bolt')
      right.prepend(b)
    }
  }
  const $ = s => wrap.querySelector(s)
  const el = {
    chain: $('.chain'),
    move: $('.move'),
    pts: $('.pts'),
    mult: $('.mult'),
    fuse: $('.fuse i'),
    pops: $('.pops'),
    gaps: $('.gaps'),
    tank: $('.tank'),
    fill: $('.tank .cell i'),
    score: $('.style-score b'),
    panel: $('.mode-panel'),
    call: $('.call'),
    tags: [...wrap.querySelectorAll('[data-tag]')],
    nuts: [...wrap.querySelectorAll('[data-nut]')],
  }
  const memo = new Map()
  function text(node, value) {
    if (!node || memo.get(node) === value) return
    memo.set(node, value)
    node.textContent = value
  }
  const css = (node, name, value) => {
    const key = name + (node.dataset.tag ?? node.className)
    if (memo.get(key) === value) return
    memo.set(key, value)
    node.style.setProperty(name, value)
  }
  let popped = 0
  let shown = 0
  let callUntil = -1
  let gapAt = -1
  const point = new host.T.V3()

  if (plan.rules?.kind === 'knockout')
    el.panel.innerHTML = `<div class="knock"><small>Next out</small><b></b><div class="dots">${race.players.map((_, i) => `<i data-dot="${i}"></i>`).join('')}</div></div>`
  else if (plan.rules?.kind === 'express')
    el.panel.innerHTML = `<div class="parcel"><span>${icon('garage')}${esc(plan.parcel.name)}</span><div class="care"><i></i></div><b></b></div>`
  else if (plan.reference)
    el.panel.innerHTML = `<div class="medal-line"><span class="disc"></span><b></b></div>`
  const panel = {
    main: el.panel.querySelector('b'),
    care: el.panel.querySelector('.care i'),
    dots: [...el.panel.querySelectorAll('[data-dot]')],
    disc: el.panel.querySelector('.disc'),
    box: el.panel.firstElementChild,
  }

  function call(message, tone = '', now = 0, hold = 1.7) {
    el.call.hidden = false
    el.call.className = 'call ' + tone
    el.call.textContent = message
    el.call.style.animation = 'none'
    void el.call.offsetWidth
    el.call.style.animation = ''
    callUntil = now + hold
  }

  return {
    call,
    update(countdown) {
      const now = actual.tick / HZ
      const car = race.race.cars[me]
      wrap.classList.toggle('waiting', countdown > 3.02)
      root.classList.toggle('flying', countdown > 3.02)

      if (turbo) {
        const tank = actual.tank(me)
        css(el.fill, '--fill', tank.toFixed(3))
        el.tank.classList.toggle('armed', tank >= TURBO.arm)
        el.tank.classList.toggle('full', tank > 0.985)
        el.tank.classList.toggle('burning', actual.burning(me))
      }

      const open = flow.pending > 0 || !!flow.live
      if (el.chain.hidden === open) el.chain.hidden = !open
      if (open) {
        text(el.move, flow.live ?? flow.lastMove ?? '')
        text(el.pts, points(flow.pending + (flow.running || 0)))
        text(el.mult, '×' + flow.times)
        css(el.fuse, '--fuse', Math.max(0, Math.min(1, flow.timer / 2.7)).toFixed(3))
        el.chain.style.setProperty('--heat', flow.times)
      }
      if (shown !== flow.score) {
        shown += Math.ceil((flow.score - shown) * 0.2)
        text(el.score, points(shown))
      }
      while (popped < flow.pops.length) {
        const p = flow.pops[popped++]
        if (!p.bank && !p.lost) flow.lastMove = p.name
        extras.pop?.(p)
        if (p.quiet) continue
        const node = document.createElement('div')
        node.className = p.bank ? 'bank' : p.lost ? 'lost' : ''
        node.innerHTML = p.bank
          ? `<b>+${points(p.points)}</b>${p.times > 1 ? `<i>×${p.times}</i>` : ''}`
          : p.lost
            ? esc(p.name)
            : `${esc(p.name)} <b>${points(p.points)}</b>`
        el.pops.append(node)
        node.addEventListener('animationend', () => node.remove())
        while (el.pops.children.length > 4) el.pops.firstChild.remove()
      }

      if (now - gapAt > 0.22 || now < gapAt) {
        gapAt = now
        if (race.players.length > 1 && now > 1.5 && !car.finished) {
          const near = []
          for (const [i, other] of race.race.cars.entries()) {
            if (i === me || actual.outAt?.(i)) continue
            const d = other.progress - car.progress
            near.push({ i, d, t: Math.abs(d) / Math.max(2.5, car.speed) })
          }
          const ahead = near.filter(x => x.d > 0).sort((a, b) => a.d - b.d)[0]
          const behind = near.filter(x => x.d <= 0).sort((a, b) => b.d - a.d)[0]
          const line = (x, sign) =>
            x && x.t < 20
              ? `<div><i style="--paint:${host.paint[race.players[x.i].loadout.skin]}"></i>${esc(race.players[x.i].name)} <b>${sign}${x.t.toFixed(1)}</b></div>`
              : '<div></div>'
          const html = line(ahead, '+') + line(behind, '−')
          if (memo.get('gaps') !== html) {
            memo.set('gaps', html)
            el.gaps.innerHTML = html
          }
        }
        for (const [k, node] of el.nuts.entries())
          node.className = extras.had(k) ? 'had' : actual.found?.().includes(k) ? 'found' : ''
      }

      // Names stand over the rovers ahead.
      const camera = host.stage().camera
      const w = root.clientWidth
      const h = root.clientHeight
      for (const node of el.tags) {
        const other = race.race.cars[+node.dataset.tag]
        const d = Math.hypot(other.x - camera.position.x, other.z - camera.position.z)
        point.set(other.x, other.y + 1.24, other.z).project(camera)
        const on =
          race.cam < 2 &&
          countdown < 0 &&
          d < 15 &&
          d > 1.2 &&
          point.z < 1 &&
          Math.abs(point.x) < 0.94 &&
          Math.abs(point.y) < 0.8
        if (on !== node.classList.contains('on')) node.classList.toggle('on', on)
        if (on)
          node.style.transform = `translate(${((point.x * 0.5 + 0.5) * w).toFixed(1)}px,${((0.5 - point.y * 0.5) * h).toFixed(1)}px) translate(-50%,-100%) scale(${Math.min(1, 5.4 / d + 0.35).toFixed(3)})`
      }

      const rules = plan.rules
      if (rules?.kind === 'knockout') {
        const next =
          now < rules.first ? rules.first - now : rules.every - ((now - rules.first) % rules.every)
        text(panel.main, actual.ended ? '—' : next.toFixed(1))
        const alive = race.players.filter((_, i) => !actual.outAt(i)).length
        const danger = car.place === alive && next < 6
        panel.box.classList.toggle('danger', danger)
        root.classList.toggle('danger', danger && countdown < 0)
        if (danger && Math.ceil(next) !== memo.get('warn')) {
          memo.set('warn', Math.ceil(next))
          extras.cue('warn')
        }
        for (const [i, d] of panel.dots.entries())
          d.className = actual.outAt(i) ? 'gone' : i === me ? 'me' : ''
      } else if (rules?.kind === 'express') {
        css(panel.care, '--fill', actual.parcel.toFixed(3))
        panel.box.classList.toggle('hurt', actual.parcel < 0.6)
        text(panel.main, time(Math.max(0, plan.limit - now)))
        panel.box.classList.toggle('late', now > plan.limit)
      } else if (plan.reference) {
        const at = medals(plan.reference)
        const next = MEDALS.find(m => now <= at[m])
        text(panel.main, next ? time(at[next]) : 'No medal')
        if (panel.disc.dataset.medal !== (next ?? 'none')) panel.disc.dataset.medal = next ?? 'none'
      }
      if (!el.call.hidden && now > callUntil) el.call.hidden = true
      root.classList.toggle('turbo-on', turbo && actual.burning(me))
    },
  }
}
