// Race display: turbo, gaps and names over the rovers.
// Writes to the page only when something changed.
import { bigCoinIcon, coinIcon } from './decals.mjs'
import { TURBO, HZ } from './race.mjs'
import { avatar } from './avatar.mjs'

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
export function separateTags(
  tags,
  w,
  h,
  limit = w < 520 ? 3 : 4,
  inset = Math.max(50, h * 0.12),
  block,
) {
  tags.sort((a, b) => a.order - b.order)
  const kept = []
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
      tag.top < inset ||
      tag.y > h * 0.66 ||
      block?.(tag) ||
      kept.length >= limit
    ) {
      tag.on = false
      continue
    }
    for (const peer of kept) {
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
    if (tag.on) kept.push(tag)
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

const dense = race => race.mode === 'bots' && race.players.length > 10

/** Pack distant opponents into screen cells on the 256-unit course SVG.
 * The player's arrow always draws last, with the leader in amber. */
let cellMarks
export function fieldMap(host, svg, race) {
  if (!dense(race)) return null
  const point = host.spot(race.track)
  const [ox, oy] = point({ x: 0, z: 0 })
  const scale = point({ x: 1, z: 1 })[0] - ox
  const cells = new Uint8Array(32 * 32)
  const path = (cellMarks ??= Array.from(
    { length: 32 * 32 },
    (_, i) => 'M' + ((i % 32) * 8 + 4) + ' ' + ((i >> 5) * 8 + 4) + 'h.1',
  ))
  svg.insertAdjacentHTML(
    'beforeend',
    '<g class="field-dots" fill="none" stroke-linecap="round"><path stroke="#0a0e13" stroke-width="10"/><path stroke="#ecf7ff" stroke-width="5"/><path stroke="#fffdf2" stroke-width="8"/></g>' +
      '<circle class="field-first" r="7" fill="#ffac3a" stroke="#14161b" stroke-width="3"/>' +
      '<path class="field-me" d="M0 -23 14 13 0 8 -14 13Z" fill="#ebff00" stroke="#0a0e12" stroke-width="4" stroke-linejoin="round"/>',
  )
  const group = svg.querySelector('.field-dots')
  const [edge, single, cluster] = group.children
  const arrow = svg.querySelector('.field-me'),
    front = svg.querySelector('.field-first')
  const set = (node, key, value) => {
    if (node.getAttribute(key) !== value) node.setAttribute(key, value)
  }
  let last = -1
  return ({ cars, tick }, me) => {
    const car = cars[me]
    const px = ox + car.x * scale,
      py = oy + car.z * scale
    set(
      arrow,
      'transform',
      `translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(${Math.round(car.yaw * 57.2958)})`,
    )
    if (last >= 0 && tick >= last && tick - last < 10) return
    last = tick
    cells.fill(0)
    let leader = ''
    for (let i = 0; i < cars.length; i++) {
      if (i === me) continue
      const c = cars[i]
      if (c.finished && tick / HZ - c.finished > 4) continue
      const x = ox + c.x * scale,
        y = oy + c.z * scale
      if (x < 0 || y < 0 || x >= 256 || y >= 256 || (x - px) ** 2 + (y - py) ** 2 < 180) continue
      if (c.place === 1) leader = `translate(${x.toFixed(1)} ${y.toFixed(1)})`
      else cells[(y >> 3) * 32 + (x >> 3)]++
    }
    let one = '',
      many = ''
    for (let k = 0; k < cells.length; k++) {
      if (cells[k] === 1) one += path[k]
      else if (cells[k]) many += path[k]
    }
    set(edge, 'd', one + many)
    set(single, 'd', one)
    set(cluster, 'd', many)
    set(front, 'visibility', leader ? 'visible' : 'hidden')
    if (leader) set(front, 'transform', leader)
  }
}

/** Recycle four real labels. Distant drivers need no DOM, sprite, or projection. */
function fieldNames(host, pack, race, wrap) {
  const point = new host.T.V3()
  const drivers = race.players.map((player, i) => ({ i, player, on: false, owner: null }))
  const visible = []
  const labels = Array.from({ length: 4 }, () => {
    const node = document.createElement('span')
    wrap.append(node)
    return { node, driver: null }
  })
  let width = 0,
    height = 0,
    tagWidth = 0,
    tagHeight = 0
  const occupied = tag =>
    (tag.top < Math.max(136, height * 0.28) && tag.right > width - Math.min(380, width * 0.36)) ||
    (tag.top < Math.max(88, height * 0.26) && tag.left < Math.min(220, width * 0.21))
  return (camera, w, h, active) => {
    if (active && (width !== w || height !== h)) {
      width = w
      height = h
      tagWidth = labels[0].node.offsetWidth
      tagHeight = labels[0].node.offsetHeight
    }
    for (const d of visible) d.on = false
    visible.length = 0
    if (active) {
      const { cars, tick } = race.race
      const pos = camera.position
      for (let i = 0; i < cars.length; i++) {
        if (i === race.me) continue
        const c = cars[i]
        const distance2 = (c.x - pos.x) ** 2 + (c.z - pos.z) ** 2
        if (distance2 >= 225 || distance2 < 1.44 || (c.finished && tick / HZ - c.finished > 4))
          continue
        point.set(c.x, c.y + 1.24, c.z).project(camera)
        if (
          point.z >= 1 ||
          point.z < -1 ||
          Math.abs(point.x) > 0.94 ||
          Math.abs(point.y) > 0.8 ||
          pack.veil?.left(i) < 0.5
        )
          continue
        const tag = drivers[i]
        const distance = Math.sqrt(distance2)
        tag.order = distance - (tag.owner ? 0.55 : 0)
        tag.width = tagWidth
        tag.height = tagHeight
        tag.scale = Math.min(1, 5.4 / distance + 0.35)
        tag.x = (point.x * 0.5 + 0.5) * w
        tag.y = (0.5 - point.y * 0.5) * h
        tag.on = true
        visible.push(tag)
      }
      separateTags(
        visible,
        w,
        h,
        w < 520 || h <= 360 ? 2 : w < 890 ? 3 : 4,
        Math.max(60, h * 0.16),
        occupied,
      )
    }
    for (const slot of labels)
      if (slot.driver && !slot.driver.on) {
        slot.driver.owner = null
        slot.driver = null
        slot.node.classList.remove('on')
      }
    for (const tag of visible)
      if (tag.on) {
        if (!tag.owner) {
          const slot = labels.find(s => !s.driver)
          const { node } = slot
          tag.owner = slot
          slot.driver = tag
          if (node.dataset.tag !== String(tag.i)) {
            node.dataset.tag = tag.i
            node.style.setProperty('--paint', host.paint[tag.player.loadout.skin])
            node.innerHTML = avatar(tag.player) + `<b>${esc(tag.player.name)}</b>`
          }
          node.classList.add('on')
        }
        tag.owner.node.style.transform = `translate(${tag.x.toFixed(1)}px,${tag.y.toFixed(1)}px) translate(-50%,-100%) scale(${tag.scale.toFixed(3)})`
      }
  }
}

/** The two nearest rivals by distance along the race. No sorting, even on a full grid. */
export function nearestRivals(cars, me) {
  let ahead = -1,
    behind = -1
  const car = cars[me]
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i]
    if (i === me || c.out || c.finished) continue
    if (c.progress > car.progress || (c.progress === car.progress && c.place < car.place)) {
      if (ahead < 0 || c.progress < cars[ahead].progress) ahead = i
    } else if (behind < 0 || c.progress > cars[behind].progress) behind = i
  }
  return [ahead, behind]
}

export function hud(host, race, pack) {
  const { icon, ui } = host
  const plan = race.plan
  const root = ui.querySelector('.hud')
  if (!root || !plan) return null
  const actual = race.local.actual
  const many = dense(race)
  root.classList.toggle('big-field', many)
  const me = race.me
  const had = k => !!((pack.profile.nuts[race.track.id] || 0) & (1 << k))
  const wrap = document.createElement('div')
  wrap.className = 'pack-hud'
  wrap.innerHTML = `
  <div class="tags" aria-hidden="true">${many ? '' : race.players.map((p, i) => (i === me ? '' : `<span data-tag="${i}" style="--paint:${host.paint[p.loadout.skin]}">${avatar(p)}${esc(p.name)}</span>`)).join('')}</div>
  <div class="gaps"></div>
  ${plan.items?.nuts || plan.items?.cells ? `<div class="nuts"><span class="purse"><i>${coinIcon}</i><b>0</b></span>${(plan.items?.nuts ? [0, 1, 2] : []).map(k => `<i data-nut="${k}">${bigCoinIcon}</i>`).join('')}</div>` : ''}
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
  const pool = many ? fieldNames(host, pack, race, $('.tags')) : null
  const touch = host.settings().touch
  let width = 0,
    height = 0
  const nuts = [...wrap.querySelectorAll('[data-nut]')]
  const word = caller($('.call'))
  const purse = $('.purse')
  if (!many && race.players.length > 10) {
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
    const n = actual.creditsOf?.(me) ?? actual.moves?.count.cell ?? 0
    if (n < sent) {
      sent = landed = due.length = 0
      purse.lastChild.textContent = '0'
    }
    for (; sent < n; sent++) due.push(now + LANDING)
    const before = landed
    while (due.length && due[0] <= now) {
      due.shift()
      landed++
    }
    if (landed === before) return
    purse.lastChild.textContent = '+' + landed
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

      const { w, h } = host.view ?? pack.perf?.view ?? page
      if (now - gapAt > 0.22 || now < gapAt) {
        gapAt = now
        const showGaps = !touch || (w > 520 && h > 470)
        if (showGaps && race.players.length > 1 && now > 1.5 && !car.finished) {
          const cars = race.race.cars
          const [ahead, behind] = nearestRivals(cars, me)
          const line = (i, sign) => {
            if (i < 0) return '<div></div>'
            const t = Math.abs(cars[i].progress - car.progress) / Math.max(2.5, car.speed)
            if (t >= 20) return '<div></div>'
            const p = race.players[i]
            return `<div><i style="--paint:${host.paint[p.loadout.skin]}"></i><span>${avatar(p)}${esc(p.name)}</span><b>${t < 0.005 ? 'Even' : sign + t.toFixed(t < 0.1 ? 2 : 1) + 's'}</b></div>`
          }
          const html = line(ahead, '+') + line(behind, '−')
          if (before !== html) gaps.innerHTML = before = html
        } else if (before) gaps.innerHTML = before = ''
        for (const [k, node] of nuts.entries())
          if (!node.classList.contains('found') && actual.found?.().includes(k)) {
            node.className = 'found'
            bounce(node, 0.9)
          } else if (!node.className && had(k)) node.className = 'had'
      }

      // Names stand over the rovers ahead.
      const camera = host.stage().camera
      if (purse && countdown < 3) {
        find({ w, h })
        pay(now)
      }
      if (pool) {
        pool(camera, w, h, countdown < -0.5 && race.cam < 2 && !car.finished)
        word.tick(now)
        return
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
