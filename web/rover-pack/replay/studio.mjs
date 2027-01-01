// Keep the driver's identity immutable. Camera selection belongs to this
// viewing session only, never to scores, lap submissions or a live room.
import { HZ } from '../wire.mjs'
import { timeline, timingFor, indexOnline, MODES } from './timing.mjs'
import { markup, transport, RATES, SHOTS } from './presentation.mjs'
import { publicRace } from './record.mjs'
import { openFilm } from './video.mjs'
import { supported } from './capture.mjs'
import { wake } from './wake.mjs'
import { roadHistory } from './road.mjs'

const clamp = (v, l, h) => Math.max(l, Math.min(v, h))
const sequence = [0, 5, 9, 0, 2, 5]
function lens(shot, at, host) {
  if (shot !== 8) return shot
  const hold = host.settings().reduced ? 7 : 4
  return sequence[Math.floor(at / (hold * HZ)) % sequence.length]
}

export function studio(host, pack) {
  let session = null
  let loading = false
  let scene = null
  const mount = pack.mount,
    unmount = pack.unmount
  pack.mount = stage => {
    const result = mount(stage)
    scene = stage.scene
    return result
  }
  pack.unmount = () => {
    session?.wake?.dispose()
    if (session) session.wake = null
    scene = null
    unmount()
  }
  const { ui } = host
  const installed = () => session && host.screen() === 'replay' && session.race === host.race()
  const wrap = pack.wrap
  pack.wrap = (sim, track, plan, alive, skill, players, seed, laps) => {
    const race = wrap(sim, track, plan, alive, skill, players, seed, laps)
    if (alive && plan?.mode !== 'test' && !plan?.record) timingFor(race, track, laps || 1)
    return race
  }
  // A backward-facing tracking shot follows the road, not the chassis yaw.
  // This keeps the field visible behind a sliding rover.
  const eye = pack.eye
  const subject = new host.T.V3()
  pack.eye = (camera, cars, me, cam, time, dt, reset) => {
    eye(camera, cars, me, cam, time, dt, reset)
    if (!installed()) return
    const shift = session.film ? 0 : session.offset
    if (session.shift || cam === 0) camera.clearViewOffset()
    let x = -shift * 0.5,
      y = 0
    if (cam === 0) {
      const c = cars[me]
      subject.set(c.x, c.y + 0.33, c.z).project(camera)
      x += clamp((subject.x - clamp(subject.x, -0.24, 0.24)) * 0.5, -0.22, 0.22)
      // Keep wheels, jets and their light above the transport controls,
      // particularly on a phone in landscape. Use a fixed framing target
      // so pressing the throttle cannot make the camera bob.
      const low = session.film ? -0.07 : innerHeight < 450 ? 0.15 : 0.045
      y = clamp((clamp(subject.y, low, 0.25) - subject.y) * 0.5, -0.28, 0.39)
    }
    session.shift = !!(x || y)
    if (session.shift) {
      const full = 1000 * camera.aspect
      camera.setViewOffset(full, 1000, x * full, y * 1000, full, 1000)
    }
    if (cam !== 9) return
    const c = cars[me],
      track = session.race.track
    const reach = camera.aspect < 0.9 ? 3.15 : 2.55
    const forward = track.sample(c.s + reach)
    const room = Math.max(0.15, forward.width - 0.35)
    const lane = clamp((c.d ?? 0) * 0.7 + Math.sin(time * 0.62) * 0.55, -room, room)
    const point = track.sample(c.s + reach, lane)
    if (!session.shift) camera.clearViewOffset()
    camera.position.set(point.x, Math.max(point.y + 0.58, c.y + 0.42), point.z)
    camera.up.set(0, 1, 0)
    camera.fov = camera.aspect < 0.9 ? 57 : 42
    camera.lookAt(c.x, c.y + 0.37, c.z)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  const legacy = pack.leaveReplay
  pack.leaveReplay = () => {
    const old = session
    session = null
    old?.dispose()
    legacy()
  }
  pack.reel = () => {
    session?.dispose()
    const race = host.race()
    const clock =
      race.local?.actual?.timing ??
      race.replay.timing ??
      timeline(race.track, race.laps, race.players.length, race.me)
    race.replay.timing = clock
    race.cam = race.photo ? 3 : 8
    const now = (session = {
      race,
      clock,
      ground: roadHistory(race),
      mode: 'manual',
      manual: race.me,
      focus: race.me,
      shot: race.cam,
      offset: 0,
      shift: false,
      align(node) {
        const size = node?.getBoundingClientRect()
        const next = size && size.width < innerWidth * 0.62 ? size.right / innerWidth : 0
        if (now.offset === next) return
        now.offset = next
        frame(race, 0, true)
      },
      film: null,
      bar: null,
      last: null,
      dispose() {
        if (now.shift) host.stage()?.camera?.clearViewOffset()
        now.wake?.dispose()
        now.stop?.()
        now.bar?.dispose()
        now.film?.dispose()
      },
    })
    return markup(now, supported())
  }
  function display(state, at, dt, cut, settings = state) {
    const { race, clock } = state
    const angle = lens(settings.shot, at, host)
    const contact = state.ground(state, settings, angle, at, cut)
    const { cars, focus } = contact
    // seek() returns the display snapshot, never the live simulation.
    // The existing renderer and audio read 'boost' on these copies. Its
    // native timer includes launches and pads, and outlives the jet.
    const burning = race.replay.nitro ?? clock.nitro
    for (let i = 0; i < cars.length; i++) {
      const bit = burning?.(i, at) ?? null
      cars[i].replayNitro = bit
      cars[i].boost = bit ? 1 : 0
    }
    const nitro = cars[focus]?.replayNitro === true
    if (nitro && !state.wake && scene) state.wake = wake(host.T, scene)
    state.wake?.show(nitro ? cars[focus] : null, at / HZ)
    const reset = !!contact.samples
    let zone
    pack.ground.review = contact
    try {
      zone = host.stage().frame(cars, focus, angle, at / HZ, reset ? 0 : contact.step, reset)
    } finally {
      pack.ground.review = null
    }
    return (state.last = { at, cars, focus, angle, zone, nitro })
  }
  function frame(race, dt, cut = false) {
    const s = session
    if (!s || s.race !== race) return false
    if (!s.bar) {
      const root = ui.querySelector('.rv')
      if (!root) return false
      s.bar = transport(root, s, host)
      s.stop = indexOnline(race, s.clock, done => {
        if (session !== s || !done) return
        s.bar.chapters()
        if (!s.film) frame(race, 0, true)
      })
      cut = true
    }
    if (s.film) return true
    if (race.playing) {
      if (race.at >= race.to && !race.replay.pending) race.at = race.from
      race.at = clamp(race.at + dt * HZ * race.rate, race.from, race.to)
      if (race.at >= race.to && !race.replay.pending) race.playing = false
    } else if (!cut) return true
    const result = display(s, race.at, race.playing ? dt : 0, cut, { ...s, shot: race.cam })
    s.focus = result.focus
    if (race.playing && race.rate === 1 && dt > 0)
      host.review.audio(result.cars, s.focus, result.zone, dt)
    else host.review.pause()
    s.bar.draw(result, cut)
    return true
  }
  function playing() {
    if (!installed()) return false
    session.bar?.playing()
    if (!session.race.playing) host.review.pause()
    return true
  }
  function jump(t, pause = true) {
    const { race } = session
    if (!Number.isFinite(t)) return
    if (pause) race.playing = false
    race.at = clamp(t, race.from, race.to)
    frame(race, 0, true)
  }
  const change = (name, fn) => {
    const before = pack.acts[name]
    pack.acts[name] = (...args) => {
      if (!installed()) return before ? before(...args) : false
      if (!session.film) fn(session, args[0], before)
      return true
    }
  }
  function back() {
    if (!installed()) return false
    const { bar, race, film } = session
    if (film) {
      film.close()
      return true
    }
    if (race.cam === 6) {
      pack.acts.photo()
      return true
    }
    if (bar?.close()) return true
    if (race.record) {
      host.review.pause()
      race.returnTo?.()
      return true
    }
    return false
  }
  change('photo', (s, v, apply) => {
    s.bar.close()
    s.race.playing = false
    apply()
    playing()
  })
  change('toggle-play', s => {
    if (s.race.cam === 6) return
    s.race.playing = !s.race.playing
    if (s.race.at >= s.race.to && s.race.playing) jump(s.race.from, false)
    playing()
  })
  change('camera', s => s.bar.present('camera'))
  change('rate', s => s.bar.present('rate'))
  change('review-rate', (s, k) => {
    if (!RATES.includes(+k)) return
    s.race.rate = +k
    s.bar.change()
  })
  change('review-shot', (s, k) => {
    if (!SHOTS.some(([id]) => id === +k)) return
    s.race.cam = s.shot = +k
    s.bar.change()
    frame(s.race, 0, true)
  })
  change('clean-review', s => s.bar.toggle())
  change('review-grid', s => s.bar.showGrid())
  change('review-here', s => s.bar.here())
  change('review-top', s => s.bar.top())
  function select(s, i, close) {
    if (!Number.isInteger(i) || i < 0 || i >= s.race.players.length) return
    s.manual = i
    s.mode = 'manual'
    s.bar.change()
    if (close && innerWidth < 800) s.bar.showGrid(false)
    frame(s.race, 0, true)
  }
  change('review-self', s => select(s, s.race.me, true))
  change('review-car', (s, k) => select(s, +k, true))
  change('review-mode', (s, k) => {
    if (!MODES.some(([id]) => id === k)) return
    if (k === 'manual') s.manual = s.focus
    s.mode = k
    s.bar.change()
    if (k !== 'manual' && innerWidth < 800) s.bar.showGrid(false)
    frame(s.race, 0, true)
  })
  change('review-points', s => s.bar.moments())
  change('review-point', (s, k) => {
    const point = s.bar.point(+k)
    if (!point) return
    s.manual = point.i
    s.mode = 'manual'
    s.bar.change()
    jump(point.at - HZ * 0.85, false)
  })
  change('review-nudge', (s, k) => jump(s.race.at + Number(k) * HZ, false))
  change('review-jump', (s, k) => jump(s.bar.jump(+k), false))
  const standings = pack.acts.standings
  pack.acts.standings = (...args) => {
    if (installed() && session.race.record) return back()
    return standings ? standings(...args) : false
  }
  change('clip', s => {
    s.bar.close()
    const playing = s.race.playing
    s.race.playing = false
    host.review.pause()
    s.bar.playing()
    const original = s.race.at
    const restore = () => {
      s.film = null
      if (session !== s) return
      host.stage().dimensions()
      host.stage().reset()
      s.race.at = original
      s.race.playing = playing && !document.hidden
      frame(s.race, 0, true)
    }
    try {
      s.film = openFilm(
        host,
        s,
        (at, dt, cut, settings) => display(s, at, dt, cut, settings),
        restore,
      )
    } catch {
      restore()
      host.notice('Video export is unavailable on this device.')
    }
  })
  pack.acts['watch-lap'] = async k => {
    if (loading || !Number.isSafeInteger(+k) || +k <= 0 || pack.net?.room) return
    const from = host.screen()
    if (!['tables', 'player', 'circuit', 'built'].includes(from)) return
    // The same lap can be visible in a profile over its ranking. Keep
    // pending state and cancellation on the button the user can see.
    const pane = ui.querySelector('.card-box') || ui
    const button = pane.querySelector('[data-act="watch-lap:' + k + '"]')
    if (!button) return
    loading = true
    button.setAttribute('aria-busy', 'true')
    let go
    try {
      const race = await publicRace(
        host,
        pack,
        +k,
        () => host.screen() === from && button.isConnected,
      )
      if (!race || !button.isConnected || host.screen() !== from) return
      go =
        from === 'built'
          ? () => {
              host.leaveRace()
              pack.editor.revisit()
            }
          : pack.returnToRecords()
      race.returnTo = go
      await host.review.mount(race)
    } catch {
      if (go) go()
      if (button.isConnected || go)
        host.notice(
          pack.net?.state.link === 'on'
            ? 'Replay unavailable. This record may have changed.'
            : 'Reconnect to watch verified laps.',
          3500,
        )
    } finally {
      loading = false
      button.removeAttribute('aria-busy')
    }
  }
  pack.studio = {
    frame,
    back,
    playing,
    get size() {
      return session?.film?.size
    },
    get driver() {
      return session?.focus
    },
    get strategy() {
      return session?.mode
    },
  }
  document.addEventListener(
    'keydown',
    e => {
      if (!installed()) return
      if (session.film) {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopImmediatePropagation()
          back()
        }
        return
      }
      if (e.target.matches('input,select,textarea') || e.metaKey || e.altKey || e.ctrlKey) return
      const rate = e.shiftKey ? 5 : 1
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        e.stopImmediatePropagation()
        jump(session.race.at + (e.key === 'ArrowRight' ? 1 : -1) * rate * HZ, false)
      }
    },
    true,
  )
}
