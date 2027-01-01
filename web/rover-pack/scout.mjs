// What the lidar tells the driver: who is beside them, who comes from behind, how sharp
// the next corner is, and where to brake. It only tells: no input changes, the
// simulation knows nothing of it, and bots and other players get nothing. Each hint has a
// switch in the settings. A lidar that flew off tells nothing.
//
// The first half is plain numbers for the tests, the second half draws them.
import { lidded } from './parts/scope.mjs'
import { spec } from './upgrades.mjs'

const G = 9.81
const GRIP = 0.69 // like figures.mjs
const BRAKE = 0.62 // how much of the grip a careful driver uses to brake
const BENDS = 0.055 // curves tighter than this are corners, 1/m
/** The step of the lidar that each hint needs. */
export const HINTS = { spots: 1, rear: 2, corners: 3, line: 4 }

/**
 * How fast one can be at every node of a circuit, m/s, for a rover with this grip.
 * Goes backwards twice round the lap, so that it knows the corner after the straight.
 */
export function pace(track, grip) {
  const { nodes } = track
  const n = nodes.length
  const each = track.length / n
  const most = new Float64Array(n)
  const hold = k => (grip[nodes[k].surf ?? nodes[k].surface ?? 0] ?? 1) * GRIP * G
  for (let k = 0; k < n; k++) {
    // The mean over two metres: one sharp node is not a corner.
    let bend = 0
    for (let q = -2; q <= 2; q++) bend += nodes[(k + q + n) % n].curve / 5
    // The line cuts the corner, so that it is wider than the middle of the road.
    most[k] = Math.sqrt(hold(k) / Math.max(0.004, Math.abs(bend) * 0.72))
  }
  for (let k = 2 * n - 1; k >= 0; k--) {
    const i = k % n
    const next = most[(i + 1) % n]
    most[i] = Math.min(most[i], Math.sqrt(next * next + 2 * BRAKE * hold(i) * each))
  }
  return most
}

/** The next corner: { way: 1 right, -1 left, metres, hard: 1 to 3, round: 1 to 3 } or null. */
export function corner(track, s, far) {
  const { nodes } = track
  const n = nodes.length
  const each = track.length / n
  const from = Math.floor(s / each)
  const bend = k => nodes[(((from + k) % n) + n) % n].curve
  let k = 0
  // The one it is in does not count any more.
  const now = Math.sign(bend(0))
  while (k * each < far && Math.abs(bend(k)) > BENDS && Math.sign(bend(k)) === now) k++
  while (k * each < far && Math.abs(bend(k)) <= BENDS) k++
  if (k * each >= far) return null
  const way = Math.sign(bend(k))
  const metres = k * each
  let turn = 0
  let tight = 0
  for (let q = 0; q < 200 && Math.sign(bend(k)) === way && Math.abs(bend(k)) > BENDS; q++, k++) {
    turn += Math.abs(bend(k)) * each
    tight = Math.max(tight, Math.abs(bend(k)))
  }
  if (turn < 0.35) return null
  // How sharp it is gives the colour, how far round it goes the arrow.
  const hard = tight > 0.24 ? 3 : tight > 0.13 ? 2 : 1
  return { way, metres, hard, round: turn > 2.2 ? 3 : turn > 1 ? 2 : 1 }
}

/** Who is near: { left, right, rear: { i, metres } or null }. `sight` in metres. */
export function near(cars, me, sight) {
  const out = { left: false, right: false, rear: null }
  const car = cars[me]
  const sin = Math.sin(car.yaw),
    cos = Math.cos(car.yaw),
    limit = sight * sight
  let soon = 2.4
  for (let i = 0; i < cars.length; i++) {
    const other = cars[i]
    if (i === me || other.finished || other.out) continue
    const x = other.x - car.x,
      z = other.z - car.z
    if (x * x + z * z > limit || Math.abs(other.y - car.y) > 1.2) continue
    const side = x * cos + z * sin
    const ahead = x * sin - z * cos
    // Beside and a little behind: there no camera shows it well.
    if (ahead < 0.25 && ahead > -1.9 && Math.abs(side) > 0.28 && Math.abs(side) < 1.7)
      out[side > 0 ? 'right' : 'left'] = true
    if (ahead > -1.2 || Math.abs(side) > 5) continue
    const closing = other.speed - car.speed
    const time = -ahead / Math.max(0.01, closing)
    if (closing > 0.5 && time < soon) {
      soon = time
      out.rear = { i, metres: Math.hypot(x, z) }
    }
  }
  return out
}

/** Where the line runs at a place: metres from the middle, inside in a corner. */
export function lineAt(track, s) {
  const { nodes } = track
  const n = nodes.length
  const each = track.length / n
  const at = Math.round(s / each)
  const half = Math.max(1, Math.round(3.5 / each))
  let bend = 0
  for (let q = -half; q <= half; q++) bend += nodes[(((at + q) % n) + n) % n].curve
  bend /= 2 * half + 1
  const wide = nodes[((at % n) + n) % n].width
  return Math.max(-1, Math.min(1, bend * 5)) * wide * 0.5
}

// ---- the display ----
const ROWS = 30 // of the line on the road
const EACH = 0.8 // metres
const TURN = [
  '',
  '<path d="M8 21V13q0-5 5-5h3"/><path d="M14 3.5 19 8l-5 4.5"/>',
  '<path d="M7 21V9q0-3 3-3h5"/><path d="M13.5 1.5 18 6l-4.500 4.500"/>',
  '<path d="M6 21V8q0-4.500 4.500-4.500T15 8v6"/><path d="M10.500 11.500 15 16l4.500-4.500"/>',
]

function ribbon(T) {
  const at = new Float32Array(ROWS * 2 * 3)
  const colour = new Float32Array(ROWS * 2 * 4)
  const g = new T.Geometry()
  g.setAttribute('position', new T.Attribute(at, 3))
  g.setAttribute('tone', new T.Attribute(colour, 4))
  const index = []
  // Dashes: every second piece is empty.
  for (let k = 0; k + 1 < ROWS; k += 2)
    index.push(k * 2, k * 2 + 1, k * 2 + 3, k * 2, k * 2 + 3, k * 2 + 2)
  g.setIndex(index)
  const material = new T.Shader({
    vertexShader:
      'attribute vec4 tone; varying vec4 vTone; void main(){ vTone=tone; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader:
      'varying vec4 vTone; void main(){ gl_FragColor=vTone;\n#include <colorspace_fragment>\n}',
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: 2,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  })
  const mesh = new T.Mesh(g, material)
  mesh.name = 'Line of the lidar'
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  return { mesh, at, colour, g, material }
}
const FAST = [0.35, 0.95, 0.3]
const SLOW = [1, 0.72, 0.08]
const STOP = [1, 0.1, 0.05]

export function scout(host, pack) {
  let strip = null
  let scene = null
  const clear = () => {
    strip?.mesh.removeFromParent()
    strip?.g.dispose()
    strip?.material.dispose()
    strip = null
  }
  const mount = pack.mount
  pack.mount = stage => {
    mount(stage)
    clear()
    scene = stage.scene
  }
  /** Settings: only for somebody who has a lidar. */
  const rows = pack.rows
  pack.rows = tab =>
    rows(tab) +
    (tab !== 'audio' && (pack.garage?.own?.build?.lidar ?? 0) > 0
      ? host.h.Gi('pack-spots', 'Lidar: rovers around you', pack.profile.spots) +
        host.h.Gi('pack-corners', 'Lidar: the next corner', pack.profile.corners) +
        host.h.Gi('pack-line', 'Lidar: line on the road', pack.profile.line)
      : '')

  const hud = pack.hud
  pack.hud = (race, base) => {
    const update = hud(race, base)
    clear()
    const { me, track } = race
    const loadout = race.players[me]?.loadout ?? {}
    const level = loadout.build?.lidar ?? 0
    const root = host.ui.querySelector('.hud')
    if (!level || race.watch || !root) return update
    const s = spec(loadout.build, loadout.kind)
    const wrap = document.createElement('div')
    wrap.className = 'scout'
    wrap.setAttribute('aria-hidden', 'true')
    wrap.innerHTML =
      '<i class="beside is-left"></i><i class="beside is-right"></i><div class="bend"><svg viewBox="0 0 24 24"></svg><b></b></div><div class="rear"><i></i><b></b></div>'
    root.append(wrap)
    const $ = q => wrap.querySelector(q)
    const [left, right, bend, rear] = ['.is-left', '.is-right', '.bend', '.rear'].map($)
    const art = bend.querySelector('svg')
    const most = level >= HINTS.line && track.nodes?.length ? pace(track, s.grip) : null
    // Two kinds carry it on the lid.
    const carried = lidded(loadout.kind)
    const shown = new Map()
    const put = (node, key, value, write) => {
      const id = shown.get(node) ?? {}
      if (id[key] === value) return
      id[key] = value
      shown.set(node, id)
      write(value)
    }
    const flag = (node, on) => put(node, 'on', on, v => node.classList.toggle('on', v))
    let last = -1
    let stop = false
    return (...all) => {
      update(...all)
      const cars = race.race.cars
      const car = cars[me]
      const p = pack.profile
      const lost = pack.smash?.lost?.(me) ?? []
      const broken = lost.includes('lidar') || (carried && lost.includes('lid'))
      const live = !broken && !car.finished && !!car.progress && race.race.tick > 120
      const now = race.race.tick
      if (Math.abs(now - last) >= 10) {
        last = now
        const see = live && p.spots ? near(cars, me, s.sight) : null
        flag(left, !!see?.left)
        flag(right, !!see?.right)
        const back = level >= HINTS.rear ? see?.rear : null
        flag(rear, !!back)
        if (back) {
          const paint = host.paint[race.players[back.i].loadout.skin]
          put(rear, 'who', paint, v => rear.style.setProperty('--paint', v))
          put(rear, 'm', Math.round(back.metres), v => (rear.lastChild.textContent = v + ' m'))
        }
        const place = ((car.progress % track.length) + track.length) % track.length
        const next =
          live && p.corners && level >= HINTS.corners ? corner(track, place, s.sight) : null
        stop =
          !!most &&
          live &&
          car.speed >
            most[
              Math.floor(((place + car.speed * 0.25) / track.length) * most.length) % most.length
            ] +
              0.4
        flag(bend, !!next)
        if (next) {
          put(bend, 'art', next.round, v => (art.innerHTML = TURN[v]))
          put(bend, 'way', next.way, v => bend.classList.toggle('to-left', v < 0))
          put(bend, 'hard', next.hard, v => (bend.dataset.hard = v))
          // Steps of five metres: numbers that run are hard to read.
          put(bend, 'm', Math.max(5, Math.round(next.metres / 5) * 5), v => {
            bend.querySelector('b').textContent = v + ' m'
          })
        }
        put(bend, 'stop', stop && !!p.corners, v => bend.classList.toggle('brake', v))
      }
      const draw = most && live && p.line && race.cam < 3
      if (!draw) {
        if (strip) strip.mesh.visible = false
        return
      }
      if (!scene) return
      if (!strip) {
        strip = ribbon(host.T)
        scene.add(strip.mesh)
      }
      strip.mesh.visible = true
      const { at, colour, g } = strip
      const place = ((car.progress % track.length) + track.length) % track.length
      // It stands still on the road, and only its window moves.
      const first = Math.ceil((place + 1.6) / (EACH * 2)) * 2
      for (let k = 0; k < ROWS; k++) {
        const m = (first + k) * EACH
        const off = lineAt(track, m % track.length)
        const ahead = m - place
        const top =
          most[Math.floor(((m % track.length) / track.length) * most.length) % most.length]
        const over = car.speed - top
        const tone = over > 0.5 ? STOP : over > -0.7 ? SLOW : FAST
        const fade =
          0.85 * Math.min(1, (ahead - 1.4) / 1.5) * Math.min(1, (ROWS * EACH - ahead) / 9)
        for (let q = 0; q < 2; q++) {
          const a = track.sample(m % track.length, off + (q ? 0.12 : -0.12))
          const i = k * 2 + q
          at[i * 3] = a.x
          at[i * 3 + 1] = (a.y ?? 0) + 0.018
          at[i * 3 + 2] = a.z
          colour[i * 4] = tone[0]
          colour[i * 4 + 1] = tone[1]
          colour[i * 4 + 2] = tone[2]
          colour[i * 4 + 3] = Math.max(0, fade)
        }
      }
      g.attributes.position.needsUpdate = g.attributes.tone.needsUpdate = true
    }
  }
}
