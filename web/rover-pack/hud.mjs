// Race display: turbo, gaps and names over the rovers.
// Writes to the page only when something changed.
import { bigCoinIcon, coinIcon } from './decals.mjs'
import { TURBO, HZ } from './race.mjs'
import { coinPay, COINS_PER_CREDIT, COIN_LIMIT } from './driver.mjs'

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')

/** Writes that skip what the page already shows. */
export function writer() {
  const memo = new Map()
  return {
    memo,
    text(node, value) {
      if (!node || memo.get(node) === value) return
      memo.set(node, value)
      node.textContent = value
    },
  }
}

/** The turbo tank. The label names the move that fills it. */
export function tank(host, race, root, wrap) {
  const { icon } = host
  const { text } = writer()
  const actual = race.local.actual
  // A rover without a turbine has no tank to show.
  if (!actual.turbine(race.me)) return null
  const box = document.createElement('div')
  box.className = 'tank'
  box.innerHTML = `<span>${icon('bolt')}<b>Turbo</b><kbd>Shift</kbd></span><div class="cell"><i></i></div>`
  wrap.append(box)
  if (host.settings().touch) {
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
  const fill = box.querySelector('.cell i')
  const label = box.querySelector('b')
  let level = -1
  let state = -1
  return () => {
    const charge = actual.tank(race.me)
    const burning = actual.burning(race.me)
    const now = Math.round(charge * 250)
    if (now !== level) fill.style.setProperty('--fill', (level = now) / 250)
    text(label, (!burning && charge < 1 && actual.moves?.live) || 'Turbo')
    const mode = (charge >= TURBO.arm ? 1 : 0) + (charge > 0.985 ? 2 : 0) + (burning ? 4 : 0)
    if (mode === state) return
    state = mode
    box.classList.toggle('armed', !!(mode & 1))
    box.classList.toggle('full', !!(mode & 2))
    box.classList.toggle('burning', burning)
    root.classList.toggle('turbo-on', burning)
  }
}

const HORN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5" cy="15" r="3.2"/><path d="M8 13.6 14 11l6.5-6v14L14 15l-5.8 1.4"/></svg>'

/** On touch a horn that the player has chosen gets a button beside the camera. */
export function hooter(host, pack) {
  if (!host.settings().touch || pack.profile.looks.horn === 'stock') return
  const camera = host.ui.querySelector('.hud .timer [data-act="camera"]')
  camera?.insertAdjacentHTML(
    'beforebegin',
    `<button aria-label="Horn" data-act="horn">${HORN}</button>`,
  )
}

const LANDING = 0.5 // seconds a coin flies: see coins.mjs

// Keep labels attached to the right rover. When several race in a line, show
// the nearest one rather than stacking unrelated names on top of each other.
// Prefer a label that is already on screen when the distances are close.
export function separateTags(tags, w, h) {
  tags.sort((a, b) => a.order - b.order)
  let visible = 0
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i]
    if (!tag.on) continue
    const half = (tag.width * tag.scale) / 2
    tag.left = tag.x - half
    tag.right = tag.x + half
    tag.top = tag.y - tag.height * tag.scale
    if (
      tag.left < 4 ||
      tag.right > w - 4 ||
      tag.top < Math.max(50, h * 0.12) ||
      tag.y > h * 0.66 ||
      visible >= (w < 520 ? 3 : 4)
    ) {
      tag.on = false
      continue
    }
    for (let j = 0; j < i; j++) {
      const peer = tags[j]
      if (
        peer.on &&
        peer.right + 4 > tag.left &&
        peer.left - 4 < tag.right &&
        peer.y + 3 > tag.top &&
        peer.top - 3 < tag.y
      ) {
        tag.on = false
        break
      }
    }
    if (tag.on) visible++
  }
}

/** One short word in the middle: "Perfect start". */
export function caller(node) {
  let until = -1
  return {
    call(message, tone = '', now = 0, hold = 1.7) {
      node.hidden = false
      node.className = 'call ' + tone
      node.textContent = message
      node.style.animation = 'none'
      void node.offsetWidth
      node.style.animation = ''
      until = now + hold
    },
    tick(now) {
      if (!node.hidden && now > until) node.hidden = true
    },
  }
}

export function hud(host, race, pack) {
  const { icon, ui } = host
  const plan = race.plan
  const root = ui.querySelector('.hud')
  if (!root || !plan) return null
  const actual = race.local.actual
  const me = race.me
  const had = k => !!((pack.profile.nuts[race.track.id] || 0) & (1 << k))
  const wrap = document.createElement('div')
  wrap.className = 'pack-hud'
  wrap.innerHTML = `
  <div class="tags" aria-hidden="true">${race.players.map((p, i) => (i === me ? '' : `<span data-tag="${i}" style="--paint:${host.paint[p.loadout.skin]}">${esc(p.name)}</span>`)).join('')}</div>
  <div class="gaps"></div>
  ${plan.items?.nuts ? `<div class="nuts"><span class="purse"><i>${coinIcon}</i><b>0</b></span>${[0, 1, 2].map(k => `<i data-nut="${k}">${bigCoinIcon}</i>`).join('')}</div>` : ''}
  ${plan.note ? `<div class="race-note">${esc(plan.note)}</div>` : ''}
  <div class="call" hidden></div>
  <div class="flash"></div>`
  root.append(wrap)
  const turbo = plan.turbo ? tank(host, race, root, wrap) : null
  const $ = s => wrap.querySelector(s)
  const gaps = $('.gaps')
  const tags = [...wrap.querySelectorAll('[data-tag]')].map(node => ({
    node,
    i: +node.dataset.tag,
  }))
  const touch = host.settings().touch
  let width = 0,
    height = 0
  const nuts = [...wrap.querySelectorAll('[data-nut]')]
  const word = caller($('.call'))
  const purse = $('.purse')
  const cash = purse && race.mode === 'bots' && document.createElement('span')
  if (cash) {
    cash.className = 'coin-cash'
    cash.hidden = true
    purse.after(cash)
  }
  if (race.players.length > 10) {
    // Keep the focus arrow, but use dots for a crowded pack.
    const markers = root.querySelectorAll('.chase-map svg > path')
    for (let k = 0; k < markers.length - 1; k++) {
      markers[k].setAttribute('d', 'M-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0')
      markers[k].setAttribute('stroke-width', '2.3')
    }
  }
  const bounce = (node, much) =>
    host.settings().reduced ||
    node?.animate?.(
      [
        { transform: 'none' },
        { transform: `scale(${1 + much}) translateY(-8%)`, offset: 0.35 },
        { transform: 'none' },
      ],
      { duration: 240, easing: 'ease-out' },
    )
  // A coin counts when it lands here: half a second after the rover took it.
  const due = []
  let sent = 0
  let landed = 0
  let sized = ''
  function pay(now) {
    const n = actual.moves?.count.cell ?? 0
    if (n < sent) sent = landed = due.length = 0
    for (; sent < n; sent++) due.push(now + LANDING)
    const before = landed
    while (due.length && due[0] <= now) {
      due.shift()
      landed++
    }
    if (landed === before) return
    purse.lastChild.textContent = landed
    if (cash) {
      const gain = coinPay(landed)
      cash.hidden = false
      cash.textContent = gain ? '+' + gain + ' CR' : '/ ' + COINS_PER_CREDIT
      cash.style.setProperty(
        '--paid',
        gain === COIN_LIMIT ? 1 : (landed % COINS_PER_CREDIT) / COINS_PER_CREDIT,
      )
    }
    bounce(purse.firstChild, 0.4)
  }
  /** Where the counter stands, from -1 to 1: read once and after a change of the window. */
  function find({ w, h }) {
    if (sized === w + 'x' + h) return
    sized = w + 'x' + h
    const at = purse.firstChild.getBoundingClientRect()
    if (at.width)
      pack.purse = {
        x: ((at.x + at.width / 2) / w) * 2 - 1,
        y: 1 - ((at.y + at.height / 2) / h) * 2,
      }
    else sized = ''
  }
  let before = ''
  let gapAt = -1
  // Reading the size on every frame would force a layout. perf.mjs keeps it up to date.
  const page = { w: innerWidth, h: innerHeight }
  const point = new host.T.V3()

  return {
    call: word.call,
    update(countdown) {
      const now = actual.tick / HZ
      const car = race.race.cars[me]
      wrap.classList.toggle('waiting', countdown > 3.02)
      root.classList.toggle('flying', countdown > 3.02)
      turbo?.()

      if (now - gapAt > 0.22 || now < gapAt) {
        gapAt = now
        if (race.players.length > 1 && now > 1.5 && !car.finished) {
          const near = []
          for (const [i, other] of race.race.cars.entries()) {
            if (i === me) continue
            const d = other.progress - car.progress
            near.push({ i, d, t: Math.abs(d) / Math.max(2.5, car.speed) })
          }
          const ahead = near.filter(x => x.d > 0).sort((a, b) => a.d - b.d)[0]
          const behind = near.filter(x => x.d <= 0).sort((a, b) => b.d - a.d)[0]
          const line = (x, sign) =>
            x && x.t < 20
              ? `<div><i style="--paint:${host.paint[race.players[x.i].loadout.skin]}"></i><span>${esc(race.players[x.i].name)}</span><b>${sign}${x.t.toFixed(1)}</b></div>`
              : '<div></div>'
          const html = line(ahead, '+') + line(behind, '−')
          if (before !== html) gaps.innerHTML = before = html
        }
        for (const [k, node] of nuts.entries())
          if (!node.classList.contains('found') && actual.found?.().includes(k)) {
            node.className = 'found'
            bounce(node, 0.9)
          } else if (!node.className && had(k)) node.className = 'had'
      }

      // Names stand over the rovers ahead.
      const camera = host.stage().camera
      const { w, h } = host.view ?? pack.perf?.view ?? page
      if (purse && countdown < 3) {
        find({ w, h })
        pay(now)
      }
      if (touch && countdown < 0 && (w !== width || h !== height)) {
        width = w
        height = h
        for (const tag of tags) {
          tag.width = tag.node.offsetWidth
          tag.height = tag.node.offsetHeight
        }
      }
      for (const tag of tags) {
        const other = race.race.cars[tag.i]
        const d = Math.hypot(other.x - camera.position.x, other.z - camera.position.z)
        point.set(other.x, other.y + 1.24, other.z).project(camera)
        tag.on =
          race.cam < 2 &&
          countdown < 0 &&
          d < 15 &&
          d > 1.2 &&
          !(pack.veil?.left(tag.i) < 0.5) &&
          point.z < 1 &&
          Math.abs(point.x) < 0.94 &&
          Math.abs(point.y) < 0.8
        if (!tag.on) continue
        tag.order = d - (tag.shown ? 0.55 : 0) - (tag.node.classList.contains('last') ? 20 : 0)
        tag.x = (point.x * 0.5 + 0.5) * w
        tag.y = (0.5 - point.y * 0.5) * h
        tag.scale = Math.min(1, 5.4 / d + 0.35)
      }
      if (touch && countdown < 0) separateTags(tags, w, h)
      for (const tag of tags) {
        if (tag.on !== tag.shown) tag.node.classList.toggle('on', (tag.shown = tag.on))
        if (tag.on)
          tag.node.style.transform = `translate(${tag.x.toFixed(1)}px,${tag.y.toFixed(1)}px) translate(-50%,-100%) scale(${tag.scale.toFixed(3)})`
      }
      word.tick(now)
    },
  }
}
