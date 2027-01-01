import { avatar } from '../avatar.mjs'
import { esc } from '../hud.mjs'
import { HZ } from '../wire.mjs'
import { MODES } from './timing.mjs'

export const SHOTS = [
  [8, 'Auto', 'TV, chase and low shots'],
  [0, 'Chase', 'Behind the rover'],
  [5, 'TV', 'Trackside cameras'],
  [9, 'Front', 'Face the driver'],
  [2, 'Aerial', 'Overhead view'],
  [1, 'Onboard', 'From the roof'],
]

export const RATES = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 4]
export const label = (list, key) => list.find(row => row[0] === key)?.[1] ?? ''
const iconData = {
  close: 'M5 5l14 14M19 5L5 19',
  down: 'M6 9l6 6 6-6',
  movie: 'M4 8h16v12H4z M3 4l15-2 1 3L4 8z M4 12h16 M8 8l2 4m3-4 2 4',
  save: 'M12 3v12m-5-5 5 5 5-5 M4 15v5h16v-5',
  lens: 'M3 7h5l2-3h4l2 3h5v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  grid: 'M4 5h1m4 0h11M4 12h1m4 0h10M4 19h1m4 0h8',
  flag: 'M5 21V4c5-6 10 5 16-1v10c-6 6-11-5-16 1',
  previous: 'M5 5v14M19 5 8 12l11 7Z',
  next: 'M19 5v14M5 5l11 7-11 7Z',
  rewind: 'M4 4v6h6M4 10a8.5 8.5 0 1 1 1 7M15 8h-5v4h3a2 2 0 1 1 0 4h-3',
  forward: 'M20 4v6h-6M20 10a8.5 8.5 0 1 0-1 7M14 8h-5v4h3a2 2 0 1 1 0 4H9',
  hide: 'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5',
  speed: 'M4 18a9 9 0 1 1 16 0M12 14l5-6M14 14a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  share: 'M5 10v10h14V10 M12 14V2 M7 7l5-5 5 5',
  back: 'M20 12H4m7-7-7 7 7 7',
  cut: 'M5 5v14m14-14v14M3 5h5m8 0h5M3 19h5m8 0h5M9 12h6',
}
export const glyph = k =>
  `<svg class="rv-glyph" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${iconData[k] ?? ''}"/></svg>`
export const playIcon = playing =>
  `<svg class="rv-glyph" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${playing ? 'M6 4H10V20H6ZM14 4H18V20H14Z' : 'M6 3 21 12 6 21Z'}"/></svg>`
export const duration = seconds => {
  const tenths = Math.round(Math.max(0, seconds) * 10)
  return (
    Math.floor(tenths / 600) +
    ':' +
    String(Math.floor(tenths / 10) % 60).padStart(2, '0') +
    '.' +
    (tenths % 10)
  )
}
export const rateText = n => n + '×'
export const paint = (node, value) => {
  const text = String(value)
  if (node && node.textContent !== text) node.textContent = text
}
export const kmh = car => Math.round(Math.abs(car.speed || 0) * 3.6)
const placeOf = (r, i) => r.players[i]?.name || 'Driver ' + (i + 1)
const plateOf = (host, p) => p.loadout?.plate ?? host.plates?.[p.loadout?.skin]
const btn = (act, text, title, cls = '') =>
  `<button type="button" class="${cls}" data-act="${act}" aria-label="${esc(title)}">${text}</button>`
const play = () => btn('toggle-play', playIcon(true), 'Play or pause', 'rv-play')
const options = (rows, key, action) =>
  rows
    .map(
      ([value, text, hint]) =>
        `<button type="button" data-act="${action}:${value}" aria-pressed="${key === value}" aria-label="${esc(hint ?? text)}">${esc(text)}${hint ? `<small>${esc(hint)}</small>` : ''}</button>`,
    )
    .join('')

export function gapAt(clock, i, at) {
  const point = clock.split(i, at)
  if (!point) return ['—', '']
  return [
    point.gap < 0.0005 ? 'Fastest' : '+' + point.gap.toFixed(3),
    point.finish ? 'FIN' : 'CP ' + point.index,
  ]
}

export function markup({ race, mode, shot }, supported) {
  const many = race.players.length > 1
  const who = race.record ? 'Verified lap' : race.photo ? 'Photo finish' : 'Replay'
  const trim = btn(
    'clip',
    glyph('movie') + '<b>Export</b>',
    supported ? 'Export video' : 'Video export options',
    'rv-export',
  )
  return `<section class="rv" data-many="${many}" aria-label="Replay studio">
    <header class="rv-header">
      ${btn('standings', glyph('back') + `<b>${race.record ? 'Back' : 'Results'}</b>`, race.record ? 'Back to records' : 'Race results', 'rv-return')}
      <div class="rv-event"><b>${who}</b><span>${esc(race.track.name)}</span></div>
      <div>${btn('clean-review', glyph('hide'), 'Hide controls', 'rv-clean')}
      ${btn('photo', glyph('lens') + '<span>Photo</span><span>Done</span>', 'Photo mode', 'take-photo')}
      ${trim}${btn('photo-save', glyph('save') + 'Save photo', 'Save photo', 'photo-save')}</div>
    </header>
    <div class="rv-title replay-title">
      <button type="button" data-act="review-grid" aria-expanded="false" aria-controls="rv-field" aria-label="${many ? 'Positions and driver selection' : 'Split times'}">
        <span class="rv-position"><b id="review-place">1</b>${many ? `<span>/ ${race.players.length}</span>` : ''}</span>
        <span class="rv-portrait"></span><span class="rv-driver"><b dir="auto"></b><small></small></span>
        ${glyph('grid')}
      </button>
      <div class="rv-speed">
        <div class="rv-metric"><span data-speed>0</span><small>km/h</small></div>
        <strong class="rv-nitro" data-nitro hidden><svg aria-hidden="true" viewBox="0 0 18 18"><path d="M10 0 2 10h6l-1 8L16 7h-6z"/></svg>Nitro</strong>
      </div>
    </div>
    <aside id="rv-field" class="rv-field" hidden>
       <div class="rv-field-head"><b>${many ? 'Drivers' : 'Split times'}</b>
       ${many ? btn('review-self', 'My rover', 'Follow my rover', 'rv-self') : ''}
       ${btn('review-grid', glyph('close'), 'Close timing')}</div>
       ${
         many
           ? `<div class="rv-strategy">${options(MODES, mode, 'review-mode')}</div>
       <div class="rv-search"><input aria-label="Find driver or number" placeholder="Name or number" maxlength="24" autocomplete="off" autocorrect="off" spellcheck="false" data-search>
          ${btn('review-top', 'Top', 'Jump to first place')}${btn('review-here', 'Focus', 'Jump to camera target')}</div>
       <div class="rv-labels"><span>Pos</span><span>Driver</span><span>Gap at split</span></div>`
           : '<div class="rv-labels"><span>Checkpoint</span><span>Sector</span><span>Total</span></div>'
       }
       <div class="rv-order"><div></div></div>
       <div class="rv-caption">${many ? 'Gaps to the fastest time at each checkpoint' : 'Recorded at the timing lines'}</div>
    </aside>
    <div class="rv-dock reel">
      <div class="rv-track"><button type="button" class="rv-clock-open" data-act="review-points" aria-label="Jump to highlight"><output id="stamp"></output></button>
      <div><div class="rv-marks"></div><input id="seek" aria-label="Replay time" type="range" min="${race.from}" max="${race.to}" step=".05" value="${race.at}"></div>
      <time>${duration(race.to / HZ)}</time></div>
      <div class="rv-bar">
       <div class="rv-transport">
       ${btn('review-jump:-1', glyph('previous'), 'Previous highlight', 'rv-skip')}
       ${btn('review-nudge:-5', glyph('rewind'), 'Back 5 seconds', 'rv-five')}
       ${play()}
       ${btn('review-nudge:5', glyph('forward'), 'Forward 5 seconds', 'rv-five')}
       ${btn('review-jump:1', glyph('next'), 'Next highlight', 'rv-skip')}
       </div>
       <div class="rv-tools">
        ${btn('rate', '<b>' + rateText(race.rate) + '</b>', 'Playback speed', 'rv-pick')}
        ${btn('camera', glyph('lens') + '<b>' + label(SHOTS, shot) + '</b>', 'Camera angle', 'rv-pick')}
        ${btn('review-grid', glyph(many ? 'grid' : 'flag') + '<b>' + (many ? label(MODES, mode) : 'Splits') + '</b>', many ? 'Select driver and direction' : 'Checkpoint times', 'rv-pick rv-grid-open')}
       </div>
      </div>
    </div>
    <div class="rv-options" hidden></div>
    ${btn('clean-review', glyph('hide'), 'Show controls', 'rv-restore')}
  </section>`
}

// Rows belong to driver ids. Changes of order translate the existing node,
// so an overtake never takes away the pressed driver or keyboard focus.
export function timingBoard(root, session, host) {
  const { race, clock } = session,
    players = race.players
  const stage = root.querySelector('.rv-order'),
    lane = stage.firstElementChild
  const search = root.querySelector('[data-search]')
  const nodes = new Map()
  const order = Array(players.length)
  const identity = players.map((p, i) =>
    (placeOf(race, i) + ' ' + (plateOf(host, p) ?? '')).toLowerCase(),
  )
  let view = [],
    stamp = -Infinity,
    pinned = false,
    frame,
    queued
  const height = () => Number(getComputedStyle(root).getPropertyValue('--line')) || 46
  const indexOf = i => view.indexOf(i)
  function jump(i) {
    if (search) search.value = ''
    if (frame) draw(frame, true)
    const h = height()
    stage.scrollTop = Math.max(0, (indexOf(i) - Math.floor(stage.clientHeight / h / 2)) * h)
    if (frame) draw(frame, true)
  }
  function single(at) {
    const n = clock.marks.length
    if (!lane.firstElementChild)
      lane.innerHTML = clock.marks
        .map(
          (_, k) =>
            `<div class="rv-split"><b>${k === n - 1 ? 'Finish' : 'CP ' + (k + 1)}</b><span></span><strong></strong></div>`,
        )
        .join('')
    let last = 0
    for (let k = 0; k < n; k++) {
      const row = lane.children[k]
      const t = clock.crossings[k]
      row.classList.toggle('passed', t <= at)
      paint(row.children[1], t <= at ? host.time((t - last) / HZ) : '—')
      paint(row.children[2], t <= at ? host.time(t / HZ) : '—')
      last = t
    }
  }
  function mount(i) {
    const p = players[i]
    const node = document.createElement('button')
    node.type = 'button'
    node.dataset.act = 'review-car:' + i
    node.className = 'rv-row'
    const id = plateOf(host, p)
    node.innerHTML = `<b></b>${avatar({ ...p, mine: !race.watch && i === race.me })}<span class="rv-name" dir="auto">${esc(placeOf(race, i))}${id ? `<small>#${esc(id)}</small>` : ''}</span><span class="rv-gap"><strong></strong><small></small></span>`
    nodes.set(i, node)
    lane.append(node)
    return node
  }
  function draw(next, force = false) {
    frame = next
    if (root.hidden || pinned) return
    const { at, cars, focus } = next
    if (!force && at >= stamp && at - stamp < 12) return
    stamp = at
    if (!search) return single(at)
    for (let i = 0; i < players.length; i++) order[i] = i
    order.sort((a, b) => cars[a].place - cars[b].place || a - b)
    const query = search.value.trim().toLowerCase().replace(/^#/, '')
    view = query ? order.filter(i => identity[i].includes(query)) : order
    const h = height()
    const start = Math.max(0, Math.floor(stage.scrollTop / h) - 3)
    const end = Math.min(view.length, Math.ceil((stage.scrollTop + stage.clientHeight) / h) + 4)
    const fitted = Math.max(1, Math.floor(stage.clientHeight / h))
    lane.style.height = h * view.length + Math.max(0, stage.clientHeight - h * fitted) + 'px'
    lane.classList.toggle('rv-empty', !view.length)
    for (const [i, node] of nodes) {
      const k = indexOf(i)
      if (k < 0 || ((k < start || k >= end) && node !== document.activeElement)) {
        node.remove()
        nodes.delete(i)
      }
    }
    for (let k = start; k < end; k++) {
      const i = view[k],
        c = cars[i],
        node = nodes.get(i) ?? mount(i)
      const y = `translateY(${k * h}px)`
      if (node.style.transform !== y) node.style.transform = y
      if (node.getAttribute('aria-pressed') !== String(focus === i))
        node.setAttribute('aria-pressed', String(focus === i))
      paint(node.firstElementChild, c.place)
      const [gap, code] = gapAt(clock, i, at)
      paint(node.lastElementChild.firstElementChild, c.out ? 'Out' : gap)
      paint(node.lastElementChild.lastElementChild, c.out ? '' : code)
    }
  }
  function refresh() {
    if (queued) return
    queued = requestAnimationFrame(() => {
      queued = 0
      if (frame) draw(frame, true)
    })
  }
  const observer = new ResizeObserver(refresh)
  observer.observe(stage)
  stage.addEventListener('scroll', refresh, { passive: true })
  stage.addEventListener('pointerdown', () => (pinned = true))
  const unpin = () => {
    if (pinned) {
      pinned = false
      refresh()
    }
  }
  addEventListener('pointerup', unpin)
  addEventListener('pointercancel', unpin)
  search?.addEventListener('input', () => {
    stage.scrollTop = 0
    refresh()
  })
  return {
    draw,
    jump,
    show(visible) {
      root.hidden = !visible
      if (visible) {
        if (frame) draw(frame, true)
        jump(frame?.focus ?? race.me)
      } else search?.blur()
    },
    dispose() {
      observer.disconnect()
      cancelAnimationFrame(queued)
      removeEventListener('pointerup', unpin)
      removeEventListener('pointercancel', unpin)
    },
  }
}

export function transport(root, session, host) {
  const { race, clock } = session
  const grid = root.querySelector('.rv-field')
  const sidebar = timingBoard(grid, session, host)
  if (race.players.length === 1) grid.style.setProperty('--checkpoints', clock.marks.length)
  const pick = root.querySelector('.rv-options')
  const rank = root.querySelector('#review-place')
  const portrait = root.querySelector('.rv-portrait')
  const title = root.querySelector('.rv-driver b')
  const info = root.querySelector('.rv-driver small')
  const metric = root.querySelector('[data-speed]')
  const nitro = root.querySelector('[data-nitro]')
  const stamp = root.querySelector('#stamp')
  const input = root.querySelector('#seek')
  const total = root.querySelector('.rv-track time')
  const marks = root.querySelector('.rv-marks')
  const play = root.querySelector('.rv-play')
  let last = -1,
    rolling,
    extent = -1,
    points = [],
    until = 0
  function showGrid(value = grid.hidden) {
    root.dataset.grid = String(value)
    sidebar.show(value)
    session.align?.(value ? grid : null)
    for (const b of root.querySelectorAll('[data-act="review-grid"]'))
      b.setAttribute('aria-expanded', String(value))
    if (value) pick.hidden = true
  }
  function present(key) {
    const open = pick.hidden || pick.dataset.pick !== key
    showGrid(false)
    pick.hidden = !open
    pick.dataset.pick = key
    if (open)
      pick.innerHTML =
        key === 'rate'
          ? options(
              RATES.map(n => [n, rateText(n)]),
              race.rate,
              'review-rate',
            )
          : options(SHOTS, session.shot, 'review-shot')
  }
  function moments() {
    const open = pick.hidden || pick.dataset.pick !== 'points'
    showGrid(false)
    pick.hidden = !open
    pick.dataset.pick = 'points'
    if (open)
      pick.innerHTML = points
        .map(
          (p, k) =>
            '<button type="button" data-act="review-point:' +
            k +
            '"><b>' +
            duration(p.at / HZ) +
            '</b><span>' +
            esc(p.kind) +
            '<small>' +
            esc(placeOf(race, p.i)) +
            '</small></span></button>',
        )
        .join('')
  }
  function close() {
    if (!pick.hidden) {
      pick.hidden = true
      return true
    }
    if (!grid.hidden) {
      showGrid(false)
      return true
    }
    if (root.classList.contains('cleared')) {
      root.classList.remove('cleared')
      return true
    }
    return false
  }
  function change() {
    paint(root.querySelector('[data-act=rate] b'), rateText(race.rate))
    paint(
      root.querySelector('[data-act=camera] b'),
      race.photo && session.shot === 3 ? 'Line' : label(SHOTS, session.shot),
    )
    if (race.players.length > 1)
      paint(root.querySelector('.rv-grid-open b'), label(MODES, session.mode))
    for (const b of root.querySelectorAll('.rv-strategy button'))
      b.setAttribute('aria-pressed', String(b.dataset.act.endsWith(':' + session.mode)))
    const mine = grid.querySelector('.rv-self')
    if (mine) mine.hidden = !!race.watch
    pick.hidden = true
  }
  function playing() {
    if (rolling === race.playing) return
    rolling = race.playing
    play.innerHTML = playIcon(rolling)
    play.setAttribute('aria-label', rolling ? 'Pause replay' : 'Play replay')
    root.dataset.playing = String(rolling)
  }
  function chapters() {
    points = clock.highlights(race.from, race.to, 9)
    stamp.parentElement.disabled = !points.length
    const span = Math.max(1, race.to - race.from)
    marks.innerHTML = points
      .map(p => `<i style="left:${(100 * (p.at - race.from)) / span}%" title="${esc(p.kind)}"></i>`)
      .join('')
  }
  function draw(frame, force = false) {
    const { at, focus, cars } = frame
    const c = cars[focus]
    if (last !== focus) {
      const p = race.players[focus]
      portrait.innerHTML = avatar({ ...p, mine: !race.watch && !race.record && focus === race.me })
      paint(title, placeOf(race, focus))
      last = focus
    }
    paint(rank, c.place || 1)
    const [gap, line] = gapAt(clock, focus, at)
    const lap = 'Lap ' + Math.min(race.laps, (c.lap ?? 0) + 1) + ' / ' + race.laps
    const text = c.out
      ? 'Out'
      : c.finished
        ? 'Finish · ' + host.time(c.finished)
        : race.record
          ? 'Record · ' + host.time(race.results[0].finished)
          : line && race.players.length > 1
            ? (innerWidth < 365 ? '' : lap + ' · ') + line + ' ' + gap
            : lap
    paint(info, text)
    paint(metric, kmh(c))
    if (nitro.hidden === frame.nitro) nitro.hidden = !frame.nitro
    if (extent !== race.to) {
      extent = race.to
      input.max = race.to
      paint(total, duration(race.to / HZ))
      chapters()
    }
    if (race.record && race.players.length === 1) rank.parentNode.classList.add('rv-public')
    paint(stamp, host.time(at / HZ))
    input.value = at
    input.setAttribute('aria-valuetext', host.time(at / HZ))
    input.style.setProperty(
      '--pct',
      (100 * (at - race.from)) / Math.max(0.0001, race.to - race.from) + '%',
    )
    playing()
    sidebar.draw(frame, force)
  }
  change()
  return {
    showGrid,
    present,
    close,
    change,
    playing,
    draw,
    chapters,
    moments,
    point: k => points[k],
    toggle() {
      showGrid(false)
      pick.hidden = true
      root.classList.toggle('cleared')
    },
    top() {
      sidebar.jump(0)
      root.querySelector('.rv-order').scrollTop = 0
    },
    here() {
      sidebar.jump(session.focus)
    },
    jump(dir) {
      const event =
        dir > 0 ? points.find(e => e.at > race.at + HZ) : points.findLast(e => e.at < race.at - HZ)
      if (event) {
        if (performance.now() > until) {
          host.notice(event.kind + ' · ' + placeOf(race, event.i), 1250)
          until = performance.now() + 200
        }
        return Math.max(race.from, event.at - HZ * 0.75)
      }
      return dir > 0 ? race.to : race.from
    },
    dispose() {
      sidebar.dispose()
    },
  }
}
