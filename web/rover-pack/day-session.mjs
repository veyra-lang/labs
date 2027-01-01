// Live, non-contact daily drivers. Only road-relative samples travel to the
// server. No packet touches the clock, replay, lap inputs, physics or wallet.
import { DAILY_RIVALS, today } from './calendar.mjs'
import { KINDS } from './kinds.mjs'
import { dayModels } from './day-models.mjs'
import { esc, separateTags } from './hud.mjs'
import { avatar } from './avatar.mjs'

const interval = 180
const clamp = (n, low, high) => Math.max(low, Math.min(n, high))
const turn = a => Math.atan2(Math.sin(a), Math.cos(a))
const cm = n => Math.round(n * 100)

export function dayPose(track, car, tick) {
  const s = (car.s + track.length) % track.length
  const road = track.sample(s, car.d)
  return [
    tick,
    cm(s),
    cm(car.d),
    cm(car.y - road.y),
    cm(turn(car.yaw)),
    cm(turn(car.pitch)),
    cm(turn(car.roll)),
  ]
}

function peer([tag, name, skin, kind]) {
  return {
    tag,
    name,
    skin,
    kind,
    from: new Float32Array(6),
    to: new Float32Array(6),
    pose: new Float32Array(6),
    at: null,
    span: 250,
    shown: false,
    on: false,
  }
}
function sample(p, pos, time) {
  p.from.set(p.to)
  for (let k = 0; k < 6; k++) p.to[k] = pos[k] * 0.01
  if (
    p.at === null ||
    time - p.at > 700 ||
    Math.hypot(p.from[0] - p.to[0], p.from[1] - p.to[1], p.from[2] - p.to[2]) > 8
  ) {
    p.from.set(p.to)
  } else p.span = clamp(time - p.at, 130, 420)
  for (let k = 3; k < 6; k++) p.from[k] = p.to[k] + turn(p.from[k] - p.to[k])
  p.at = time
}
export function peers() {
  let roster = [],
    rev = -1
  let active = []
  const clear = () => {
    active = []
    roster = []
    rev = -1
  }
  function read(event, mine, time) {
    if (!mine || !Array.isArray(event.frame) || event.frame.length > DAILY_RIVALS + 1) return
    if (event.rev !== rev) {
      if (!Array.isArray(event.roster) || event.roster.length !== event.frame.length) return
      const had = new Map(active.map(p => [p.tag, p]))
      roster = event.roster.map(r => (r[0] === mine ? null : (had.get(r[0]) ?? peer(r))))
      if (!roster.includes(null)) return clear()
      active = roster.filter(Boolean)
      rev = event.rev
    }
    if (event.frame.length !== roster.length) return
    for (let i = 0; i < roster.length; i++) if (roster[i]) sample(roster[i], event.frame[i], time)
  }
  function update(now) {
    for (const p of active) {
      const k = clamp((now - p.at) / p.span, 0, 1.26)
      for (let i = 0; i < 6; i++) p.pose[i] = p.from[i] + (p.to[i] - p.from[i]) * k
      p.fade = clamp((1150 - (now - p.at)) / 460, 0, 1)
    }
    return active
  }
  return {
    read,
    update,
    clear,
    get count() {
      return active.length
    },
  }
}

function crowd(host, pack, field) {
  const { ui } = host
  const hud = ui.querySelector('.hud.attack')
  if (!hud) return
  const count = document.createElement('span')
  count.className = 'day-live-count'
  count.hidden = true
  hud.querySelector('.aim')?.append(count)
  const labels = document.createElement('div')
  labels.className = 'day-labels'
  labels.setAttribute('aria-hidden', 'true')
  hud.append(labels)
  const names = Array.from({ length: 4 }, () => {
    const node = document.createElement('span')
    node.hidden = true
    labels.append(node)
    return node
  })
  const dots = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  dots.setAttribute('class', 'day-dots')
  dots.setAttribute('fill', 'none')
  dots.setAttribute('stroke', '#60eaff')
  dots.setAttribute('stroke-linecap', 'round')
  dots.setAttribute('stroke-width', '6')
  const map = hud.querySelector('.chase-map .course')
  map?.append(dots)
  const point = new host.T.V3()
  const candidates = []
  const surfaces = new Set()
  const spot = host.spot(host.race().track)
  let models = null
  let next = 0
  let total = 0
  function draw(renderer, camera, own, now, cam) {
    const { w, h } = pack.perf.view
    const low = pack.perf.level < 0.72 || pack.profile.touch?.saver
    const near = low ? 10 : 18
    const cards = field.update(now)
    if (!cards.length && !total) return 0
    const refresh = now >= next || !cards.length
    candidates.length = 0
    surfaces.clear()
    let visible = 0,
      path = ''
    models?.begin()
    for (const p of cards) {
      p.on = false
      if (!p.fade) continue
      visible++
      const [x, y, z] = p.pose
      if (refresh && map) {
        const [u, v] = spot({ x, z })
        path += 'M' + Math.round(u) + ' ' + Math.round(v) + 'h.1'
      }
      const dist = Math.hypot(x - own.x, y - own.y, z - own.z)
      // A shared start must not hide the local rover or the upcoming bend.
      if (dist < 0.32 || dist > 100) continue
      const d = Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z)
      if (d < 0.55) continue
      point.set(x, y + 0.33, z).project(camera)
      const width = 1.08 + 1.8 / d
      if (point.z > 1 || point.z < -1 || Math.abs(point.x) > width || Math.abs(point.y) > width)
        continue
      // Two coincident bodies at the same depth would otherwise accumulate
      // opacity at the start. Keep all map dots and the correct count.
      const cell = Math.round(x * 20) * 16777216 + Math.round(z * 20) * 4096 + Math.round(y * 20)
      if (surfaces.has(cell)) continue
      surfaces.add(cell)
      const opacity = clamp((dist - 0.32) * 1.6, 0, 0.84) * p.fade * clamp((d - 0.55) * 1.1, 0, 1)
      models ??= dayModels(host)
      models.add(p, d > near, opacity)
      if (d > 20 || dist < 0.79 || d < 1.2 || cam > 2 || opacity < 0.27) continue
      point.set(x, y + 1.14, z).project(camera)
      p.x = (point.x * 0.5 + 0.5) * w
      p.y = (0.5 - point.y * 0.5) * h
      if (p.y < Math.min(160, h * 0.22) && (p.x < w * 0.38 || p.x > w * 0.62)) continue
      p.width = clamp(34 + p.name.length * 7.8, 48, 162)
      p.height = 24
      p.scale = clamp(6 / d + 0.38, 0.79, 1)
      p.order = d - (p.shown ? 1.25 : 0)
      p.on = true
      candidates.push(p)
    }
    if (refresh) {
      next = now + 225
      if (map) dots.setAttribute('d', path)
    }
    if (total !== visible) {
      total = visible
      count.hidden = !total
      count.textContent = total + ' live'
    }
    // Each dot has a live name. Keep the nearest readable labels and avoid
    // creating a DOM node per connection. Use the game's regular avatar cache.
    separateTags(candidates, w, h)
    for (const p of cards) p.shown = p.on
    let at = 0
    for (const p of candidates) {
      if (!p.on) continue
      const node = names[at++]
      node.hidden = false
      if (node.dataset.driver !== p.tag) {
        node.dataset.driver = p.tag
        node.innerHTML = avatar(p) + '<b>' + esc(p.name) + '</b>'
      }
      node.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0) translate(-50%,-100%) scale(${p.scale.toFixed(3)})`
    }
    for (; at < names.length; at++) names[at].hidden = true
    return visible && models ? models.draw(renderer, camera) : 0
  }
  function dispose() {
    models?.dispose()
    labels.remove()
    dots.remove()
    count.remove()
  }
  return { draw, dispose, hud }
}

/** A small lifecycle wrapper around the ordinary time-trial game. */
export function dailySession(host, pack, net) {
  const field = peers()
  const view = () => host.race()
  let scene = null
  let current = null
  let last = 0
  let lastTick = -1
  let timer = 0
  let sent = false
  let visible = 0
  function stop() {
    if (sent) pack.net?.dayCast?.({ leave: true })
    sent = false
    current = null
    visible = 0
    last = 0
    lastTick = -1
    field.clear()
    scene?.dispose()
    scene = null
    clearInterval(timer)
    timer = 0
  }
  const enabled = race =>
    race?.mode === 'daily' &&
    !!race.plan?.marks &&
    !race.results &&
    host.screen() === 'race' &&
    !document.hidden &&
    !pack.profile.seen.hideDaily
  const paint = pack.paint
  pack.paint = (renderer, stage, camera, ghost, info) => {
    const race = view()
    if (!enabled(race)) {
      if (current) stop()
      return paint(renderer, stage, camera, ghost, info)
    }
    if (current && (current !== race || !scene?.hud.isConnected)) stop()
    const now = performance.now()
    if (!current) {
      current = race
      scene = crowd(host, pack, field)
      timer = setInterval(() => {
        if (!enabled(view())) stop()
      }, 400)
    }
    if (now >= last) {
      const track = race.track
      const day = race.plan.course.day
      const actual = race.local.actual
      if (net.can('dayLive') && day === today(host.now())) {
        const me = race.players[0].loadout
        const pose = dayPose(track, actual.cars[0], actual.tick)
        sent =
          pack.net.dayCast({
            day,
            track: track.id,
            skin: me.skin,
            kind: Math.max(
              0,
              KINDS.findIndex(k => k.id === me.kind),
            ),
            pose,
          }) || sent
        last = now + (lastTick === actual.tick ? 570 : interval)
        lastTick = actual.tick
      } else last = now + 500
    }
    return paint(
      renderer,
      stage,
      camera,
      () => {
        ghost()
        visible = scene?.draw(renderer, camera, info.cars[0], now, info.cam) ?? 0
      },
      info,
    )
  }
  const unmount = pack.unmount
  pack.unmount = () => {
    if (current) stop()
    unmount()
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && current) stop()
  })
  pack.net?.on?.(event => {
    if (event.type === 'day-live' && current && current.plan.course.day === event.day)
      field.read(event, net.me?.tag, performance.now())
    if (event.type === 'link' && current && net.link !== 'on') stop()
  })
  pack.daily = {
    get rivals() {
      return field.count
    },
    get visible() {
      return visible
    },
  }
  pack.acts['day-traffic'] = () => {
    const hide = (pack.profile.seen.hideDaily = !pack.profile.seen.hideDaily)
    pack.save()
    const b = host.ui.querySelector('[data-act="day-traffic"]')
    b?.setAttribute('aria-pressed', String(!hide))
    const status = b?.querySelector('b')
    if (status) status.textContent = hide ? 'Off' : 'On'
  }
}
