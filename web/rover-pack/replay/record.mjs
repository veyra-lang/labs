// Reproduce a server-verified public line at 30 poses/s. Only the body,
// movement and track are public. No controls, private decals or save files.
import { HZ, LIMIT } from '../wire.mjs'
import { COURSE_COUNT } from '../course/catalog.mjs'
import { archivedMelt, oldRoad } from '../course/index.mjs'
import { issue } from '../course/limits.mjs'
import { build } from '../course/build.mjs'
import { loadout } from '../arena.mjs'
import { SKIES } from '../calendar.mjs'
import { esc } from '../hud.mjs'
import { timeline } from './timing.mjs'
import { nitroTrace } from './nitro-log.mjs'
import { contactTrace } from './contact.mjs'

export const watchButton = (ghost, name = '') =>
  Number.isSafeInteger(ghost) && ghost > 0
    ? `<button type="button" class="rv-watch" data-act="watch-lap:${ghost}" aria-label="Watch ${esc(name)} replay" data-control-hint="Watch replay" data-watch="${esc(name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4 21 12 8 20Z" fill="currentColor"/></svg></button>`
    : ''
const clip = (n, a, b) => Math.max(a, Math.min(n, b))
const delta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
const mix = (a, b, t) => a + (b - a) * t
const tau = 2 * Math.PI

// Public packets contain the car pose and travelled distance. Infer only
// visual secondary motion. This cannot affect a clock, prize or collision.
export function recordPlayer(track, laps, car, path, time, contact) {
  const duration = time * HZ
  if (
    !Number.isFinite(time) ||
    duration <= 4 ||
    duration > LIMIT ||
    !Array.isArray(path) ||
    Math.abs(path.length - duration / 4) > 2 ||
    !path.every(q => Array.isArray(q) && q.length === 7 && q.every(Number.isFinite))
  )
    throw Error('Missing replay')
  const first = [car.x, car.y, car.z, car.yaw, car.pitch, car.roll, car.progress]
  const line = [first, ...path]
  const end = line.length - 1
  const distance = new Float32Array(line.length)
  for (let i = 1; i <= end; i++) {
    const a = line[i - 1],
      b = line[i]
    const dx = b[0] - a[0],
      dz = b[2] - a[2]
    distance[i] = distance[i - 1] + clip(dx * Math.sin(b[3]) - dz * Math.cos(b[3]), -0.7, 0.7)
  }
  const view = { cars: [car], tick: 0 }
  const clock = timeline(track, laps, 1)
  const step = { tick: 0, cars: [{ place: 1, speed: 0 }] }
  for (let i = 0; i <= end; i++) {
    step.tick = Math.min(4 * i, Math.floor(duration))
    step.cars[0].progress = line[i][6]
    clock.sample(step)
  }
  step.tick = Math.ceil(duration)
  step.cars[0].finished = time
  step.cars[0].progress = track.length * laps
  clock.sample(step)
  function seek(t) {
    view.tick = clip(t, 0, duration)
    const i = clip(Math.floor(view.tick / 4), 0, end - 1),
      k = clip(view.tick / 4 - i, 0, 2)
    const a = line[i],
      b = line[i + 1]
    car.x = mix(a[0], b[0], k)
    car.y = mix(a[1], b[1], k)
    car.z = mix(a[2], b[2], k)
    car.yaw = car.heading = a[3] + delta(a[3], b[3]) * k
    car.pitch = a[4] + delta(a[4], b[4]) * k
    car.roll = a[5] + delta(a[5], b[5]) * k
    car.progress = mix(a[6], b[6], k)
    car.lap = clip(Math.floor(car.progress / track.length), 0, laps - 1)
    car.place = 1
    car.finished = view.tick >= duration ? time : 0
    car.s = ((car.progress % track.length) + track.length) % track.length
    const center = track.sample(car.s, 0)
    car.d = (car.x - center.x) * Math.cos(center.yaw) + (car.z - center.z) * Math.sin(center.yaw)
    const next = Math.min(i + 2, end),
      last = Math.max(0, i - 1)
    const q = line[next],
      p = line[last],
      rate = 30 / (next - last)
    car.vx = (q[0] - p[0]) * rate
    car.vy = (q[1] - p[1]) * rate
    car.vz = (q[2] - p[2]) * rate
    car.yawRate = delta(p[3], q[3]) * rate
    car.speed = clip(Math.hypot(car.vx, car.vz), 0, 25)
    const along = car.vx * Math.sin(car.yaw) - car.vz * Math.cos(car.yaw)
    const arc = mix(distance[i], distance[i + 1], k)
    const road = track.sample(car.s, car.d)
    const turn = clip(Math.atan((0.48 * car.yawRate) / Math.max(1, Math.abs(along))), -0.58, 0.58)
    for (const w of car.wheels) {
      const radius = w.radius || 0.103
      const [x, z] = w.hub ?? [0, 0]
      w.turn = turn * clip(-z * 3.6, -0.4, 1)
      w.spin = (arc / radius) % tau
      w.omega = along / radius
      const at = track.sample(car.s - z, car.d + x)
      w.contactY = at.y
      w.surface = at.surface ?? road.surface ?? 0
      w.load = car.y - road.y > 0.18 ? 0 : 1
      w.travel = clip(
        at.y - car.y + z * Math.sin(car.pitch) - x * Math.sin(car.roll),
        -0.035,
        0.035,
      )
    }
    contact?.(car, view.tick, along)
    // Keep the mast rooted. Its tip leans under speed and lateral load.
    if (car.mast)
      for (let n = 1; n < car.mast.length; n++) {
        const u = n / 4,
          m = car.mast[n]
        m.x = -clip(car.yawRate * 0.04, -0.12, 0.12) * u * u
        m.z = (car.speed * 0.009 + Math.sin(t * 0.06) * 0.006) * u * u
        m.y = Math.sqrt(Math.max(0, 0.62 * 0.62 * u * u - m.x * m.x - m.z * m.z))
      }
    car.mastX = car.mast?.[4]?.x ?? 0
    car.mastZ = car.mast?.[4]?.z ?? 0
    return view
  }
  return { timing: clock, tick: duration, seek }
}

export async function publicRace(host, pack, id, active) {
  const row = await pack.net.ghost(id)
  const view = row.view
  if (
    !view ||
    !Number.isSafeInteger(view.track) ||
    view.track < 0 ||
    (view.track >= COURSE_COUNT && view.track < 1000) ||
    !Number.isInteger(view.laps) ||
    view.laps < 1 ||
    view.laps > 9
  )
    throw Error('Old replay')
  await pack.fuel()
  if (!active()) return null
  // A published workshop number identifies the server entry, not the
  // local track. Fetch that exact plan instead of resolving a shelf copy.
  const custom = view.track >= 1000
  const note = custom ? (await pack.net.circuit(view.track))?.plan : null
  if (!active()) return null
  if (custom && (!note || issue(note))) throw Error('Circuit unavailable')
  const light = view.sky ?? note?.sky
  const sky = Object.hasOwn(SKIES, light) ? light : null
  const track = custom
    ? build(note)
    : { ...(oldRoad(view) ? archivedMelt() : host.circuit(view.track)), sky }
  if (custom) track.sky = sky
  const { laps } = view
  const own = loadout({ kind: view.kind, skin: view.skin, flag: view.flag, build: view.build })
  const players = [{ name: String(row.name).slice(0, 32), tag: row.tag, loadout: own }]
  const plan = {
    mode: 'trial',
    record: true,
    legacyCoins: view.legacyCoins === true,
    sky,
    items: { cells: false, nuts: false },
    laps,
  }
  const raw = pack.sim(host.wasm(), track, { players: [own], seed: 7, laps, skill: 2 })
  const actual = pack.wrap(raw, track, plan, true, 2, [own], 7, laps)
  const snapshot = host.copies.ps(actual)
  const replay = recordPlayer(
    track,
    laps,
    snapshot.cars[0],
    row.path,
    row.time,
    contactTrace(view.contact, row.time),
  )
  replay.nitro = nitroTrace(view.nitro, row.time)
  return {
    mode: 'record',
    record: true,
    watch: true,
    daily: !!view.daily,
    players,
    track,
    laps,
    plan,
    local: { actual },
    race: replay.seek(0),
    me: 0,
    cam: 5,
    countdown: 0,
    replay,
    results: [{ index: 0, name: row.name, place: 1, finished: row.time }],
  }
}
