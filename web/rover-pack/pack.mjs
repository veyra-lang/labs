// Rally pack: turbo, time attack, races with bots, light, sound, looks.
// The game calls these hooks. See README.md for the list of places.
import { tuned, layout, HZ } from './race.mjs'
import { unlockModules, withoutModule } from './modules.mjs'
import { trimRace } from './match-trim.mjs'
import { moves } from './moves.mjs'
import { PALETTES, KIN, GRADES } from './skies.mjs'
import { loan, today } from './calendar.mjs'
import { FIRST_KIND } from './attack.mjs'
import {
  KEY,
  revive,
  settle,
  TRAILS,
  GLOWS,
  HORNS,
  earnings,
  coinPay,
  jobOf,
  levelOf,
  unlocked,
} from './driver.mjs'
import { MAX_SAMPLES, SAMPLE } from './duel.mjs'
import { money } from './decals.mjs'
import { post } from './post.mjs'
import { scenery } from './scenery.mjs'
import { radio } from './radio.mjs'
import { director, INTRO } from './director.mjs'
import { studio } from './replay/studio.mjs'
import { encore } from './encore.mjs'
import { ride } from './ride.mjs'
import { flags } from './flag/hang.mjs'
import { lookBack } from './behind.mjs'
import { latency } from './latency.mjs'
import { hooter, hud as display } from './hud.mjs'
import { teacher } from './teach.mjs'
import { screens } from './screens.mjs'
import { garage } from './garage.mjs'
import { author } from './rivals.mjs'
import { ground } from './ground.mjs'
import { world, SCOUT } from './world.mjs'
import { WINTER, winter } from './winter.mjs'
import { online } from './online.mjs'
import { accounts } from './accounts.mjs'
import { progress } from './progress/sync.mjs'
import { invites } from './invitations.mjs'
import { social } from './friends.mjs'
import { LEGACY, slotName, readProgress } from './slots.mjs'
export { LEGACY, slotName, readProgress }
export { releasePath } from './version.mjs'
import { menus } from './menus.mjs'
import { paint } from './paint.mjs'
import { parts } from './parts.mjs'
import { smash } from './smash.mjs'
import { circuit, entry, known, tracks } from './tracks.mjs'
import { archivedMelt, oldRoad } from './course/index.mjs'
import { extraCourses } from './course/index.mjs'
import { physics } from './physics.mjs'
import { light } from './light.mjs'
import { perf } from './perf.mjs'
import { sound } from './sound.mjs'
import { weather } from './weather.mjs'
import { editor } from './editor.mjs'
import { music as songs } from './music.mjs'
import { drama } from './drama.mjs'
import { types } from './types.mjs'
import { scout } from './scout.mjs'
import { survival } from './survival.mjs'
import { touch } from './touch.mjs'
import { language } from './i18n/runtime.mjs'
export { refreshLanguage, setLanguage, locale, t } from './i18n/runtime.mjs'
import { diagnostics } from './debug.mjs'
import { wallet } from './wallet.mjs'
import { remember, withRoom } from './pay-history.mjs'
import { MAX_CREDITS } from './progress/model.mjs'
import { avatars } from './avatar.mjs'
import { pitlane } from './pitlane.mjs'

// The game reads these before it makes the pack: circuit 51 is one of its circuits.
export { WINTER, winter, SCOUT, extraCourses }
// And where the roads of the other fifty come from.
export { circuit, entry, known }

const BOTH = { cells: true, nuts: true }
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))

import { dailyClock } from './day-clock.mjs'
export function create(host) {
  const calendar = dailyClock()
  const scripted = host.now
  host.now = () => scripted?.() ?? calendar.now()
  host.onUTC = calendar.sync
  const read = () => {
    try {
      return readProgress(localStorage, KEY) ?? '{}'
    } catch {
      return '{}'
    }
  }
  const profile = revive(read())
  const save = () => {
    if (pack.garage) return pack.garage.persist()
    try {
      localStorage.setItem(slotName(KEY), JSON.stringify(profile))
    } catch {
      /* The game still runs. Progress lasts until the page closes. */
    }
  }
  const pack = {
    profile,
    money,
    level: () => levelOf(profile.xp).level,
    INTRO,
    save,
    acts: {}, // commands of the areas: name -> (value, whole command, race) => handled
    screens: {}, // screens of the areas: name -> (value) => draws it
    plans: {}, // rules, light and rivals of a race: mode -> () => plan
    exits: {}, // where "Leave" goes: mode -> () => void
  }
  const pages = screens(host, pack)
  let plan = null // what the next race is
  let live = null // the race that is running
  let display2 = null
  let music = null
  let finish = null
  let fx = null
  let cameras = null
  let flash = 0
  let wasFlash = 0
  let shotFov = 0
  let photo = { yaw: 2.6, pitch: 0.22, distance: 2.1, lift: 0, fov: 38, tilt: 0 }
  let intro = 0
  let pressed = null
  const references = new Map()

  /**
   * A clean lap of a bot with turbo: its time is the author medal, its line is a ghost.
   * `what` is a circuit or { track, laps, loadout, rule, sky } for the challenge of the day.
   */
  pack.author = what => {
    const {
      track: id,
      laps = 1,
      loadout,
      rule = null,
      sky = null,
    } = typeof what === 'object' ? what : { track: what }
    const legacy = oldRoad(what)
    const key = JSON.stringify([id, laps, loadout, rule, sky, legacy])
    if (references.has(key)) return references.get(key)
    const track = legacy ? archivedMelt() : host.circuit(id)
    // Always the same rover, whatever the player drives and however broken it is.
    const kit = loadout ?? loan({ kind: FIRST_KIND, build: author(track) }, host.kit())
    const bare = pack.sim(host.wasm(), track, { players: [kit], laps, skill: 2, seed: 7 })
    const base = pack.road(bare, track, { skill: 2, seed: 7 })
    const race = tuned(base, track, {
      skill: 2,
      items: layout(track, { nuts: false }),
      rule,
      specs: pack.builds?.(base, [{ ...kit, build: withoutModule(kit.build) }]),
      weather: pack.weather?.trial?.(track, sky),
    })
    const line = []
    const [car] = race.cars
    while (!car.finished && race.tick < 180 * HZ) {
      race.step([null])
      if (race.tick % 4 === 0)
        line.push([car.x, car.y, car.z, car.yaw, car.pitch, car.roll, car.progress])
    }
    const lap = { time: car.finished || 60 * laps, line }
    // Before the new simulation is here the old one answers, once.
    if (pack.physics.ready) references.set(key, lap)
    return lap
  }
  pack.reference = what => pack.author(what).time

  /** The rules, light and rivals of the next race. */
  pack.plan = mode => {
    plan = pack.plans[mode]?.() ?? (mode === 'test' ? { turbo: true, items: BOTH } : null)
    if (plan) plan.mode = mode
    return plan
  }
  pack.count = mode =>
    mode === 'test'
      ? 0.82
      : 3 + (profile.intro && plan?.flight && !host.settings().reduced ? INTRO : 0)
  pack.sky = (track, usual) => (PALETTES[track.sky] ? track.sky : usual)
  pack.kin = sky => KIN[sky] ?? sky
  pack.palettes = PALETTES

  /** Wrap a simulation. Live races also count the moves of the player. */
  pack.steady = ride(() => {
    const race = host.race()
    return pack.types?.mounts?.(race?.players?.[race.me ?? 0]?.loadout)?.up ?? 0
  })
  pack.flag = flags(host, pack)
  Object.assign(pack, lookBack())
  pack.wrap = (race, track, p, alive, skill, players, seed, laps) => {
    if (!p) return race
    race = pack.ruled?.(race, track, p, laps) ?? race
    const apply =
      p.mode === 'bots' ||
      (p.mode === 'test' && !p.warm) ||
      (p.mode === 'online' && p.modules && (!p.ranked || Array.isArray(p.trims)))
    const specs = pack.builds?.(
      race,
      apply
        ? players
        : players?.map(r => (r?.build?.module ? { ...r, build: withoutModule(r.build) } : r)),
    )
    if (p.mode === 'online' && p.ranked) trimRace(race, specs, p.trims)
    const goods = layout(track, {
      cells: !!p.items?.cells,
      nuts: !!p.items?.nuts,
      legacy: p.record && p.legacyCoins,
    })
    const items = race.survival?.goods?.(goods) ?? goods
    const all = tuned(race, track, {
      skill,
      turbo: p.turbo,
      legacyPlaces: !!(p.record && p.legacyCoins),
      items,
      rule: p.rule,
      weather: p.weather,
      specs,
      ...pack.harm?.(track, p),
    })
    if (!alive) return all
    const count = moves()
    const trace = []
    const step = all.step
    all.moves = count
    all.trace = trace
    all.hear(event => {
      count.hear(event)
      react(event)
    })
    all.step = inputs => {
      const car = all.cars[0]
      // Behind the line it drives by itself: nothing counts any more.
      if (car.finished) return step(inputs)
      if (all.tick % SAMPLE === 0 && trace.length < MAX_SAMPLES)
        trace.push({ s: car.s, d: car.d, yaw: car.yaw })
      const result = step(inputs)
      count.step(all)
      const last = all.cars[0]
      if (last.lap === (host.race()?.laps ?? 0) - 1 && all.finalPlace === undefined)
        all.finalPlace = last.place
      return result
    }
    return all
  }
  function react(event) {
    const now = live?.race.tick / HZ || 0
    const car = live?.race.cars[live.me]
    if (event.kind === 'turbo') music?.cue('turbo')
    else if (event.kind === 'launch') {
      music?.cue('launch')
      display2?.call('Perfect start', 'good', now)
    } else if (event.kind === 'cell') {
      music?.cue('cell', (react.run = now - (react.at ?? -9) < 1 ? (react.run || 0) + 1 : 0))
      react.at = now
    } else if (event.kind === 'perfect') {
      music?.cue('perfect')
      display2?.call('Perfect row', 'gold', now, 1.1)
      react.at = -9
      if (car) fx?.shower(car)
    } else if (event.kind === 'nut') {
      music?.cue('nut')
      display2?.call('Big coin', 'gold', now, 1.3)
    } else if (event.kind === 'pass') {
      music?.cue('pass')
      if (event.place === 1) display2?.call('Into the lead', 'good', now)
    }
  }

  // ---- the running race ----
  pack.begin = race => {
    // Races of the first server have no plan: no turbo, nothing to pick up.
    live = race.net && !race.plan ? null : race
    if (race.net) race.play?.hear(react)
    pressed = null
    finish = null
    intro = race.countdown > 3.05 ? INTRO : 0
    return null
  }
  /** One short word in the middle of the picture. */
  pack.call = (...word) => display2?.call(...word)
  const teach = teacher(host, pack)
  pack.hud = (race, base) => {
    const connection = host.ui.querySelector('#connection')
    display2 = race.plan ? (race.plan.display ?? display)(host, race, pack) : null
    const signal = latency(host.ui, connection, pack)
    const hint = display2 && teach(race)
    hooter(host, pack)
    return (state, countdown, net, quiet) => {
      base(state, countdown, net, quiet)
      signal?.(net)
      display2?.update(countdown)
      hint?.()
    }
  }
  /** Adds turbo to the input of a frame and judges the start. */
  pack.input = (race, input) => {
    if (!race.plan) {
      input.turbo = false
      return input
    }
    if (race.local.actual.tick === 0) {
      // Throttle in the last moment before the green light is a perfect start.
      // The frame that crosses zero already drives, so decide before it.
      if (input.throttle > 0.5) pressed ??= Math.max(0, race.countdown)
      else pressed = null
      input.turbo = race.plan.turbo && pressed !== null && pressed < 0.42
      return input
    }
    input.turbo = !!input.turbo && race.plan.turbo && input.brake < 0.1
    return input
  }
  pack.skip = race => {
    if (race && race.countdown > 3.05) {
      race.countdown = 3.02
      return true
    }
    return false
  }
  // ---- the stage ----
  pack.mount = stage => {
    fx?.dispose()
    cameras = director(host.T, stage.track)
    const race = live
    const items = !race?.plan
      ? []
      : (race.local?.actual?.items ??
        layout(stage.track, {
          cells: !!race.plan.items?.cells,
          nuts: !!race.plan.items?.nuts,
          legacy: !!(race.plan.record && race.plan.legacyCoins),
        }))
    fx = scenery(host.T, host.W, {
      ...stage,
      items,
      // Where the counter stands on the screen, for the coins that fly to it.
      counter: () => pack.purse,
      me: stage.me,
      looks: {
        trail: TRAILS.find(x => x.id === profile.looks.trail),
        glow: GLOWS.find(x => x.id === profile.looks.glow),
      },
      sky: stage.track.sky,
      weather: pack.weather.race && pack.weather.now,
      sunDir: stage.sunDir,
    })
    stage.fx = fx
  }
  pack.unmount = () => {
    fx?.dispose()
    finisher?.release()
    fx = null
    cameras = null
    flash = wasFlash = 0
  }
  pack.resetStage = () => fx?.reset()
  /** After the game aimed its camera: opening flight, television, photo. */
  pack.eye = (camera, cars, me, cam, time, dt, reset) => {
    const race = host.race()
    if (!cameras || !race) return
    shotFov = 0
    if (!race.results && race.countdown > 3.02 && intro)
      cameras.intro(camera, cars, me, clamp(1 - (race.countdown - 3) / intro))
    else if (cam === 5) {
      if (host.screen() === 'replay') cameras.tv(camera, cars, me, time, reset)
      else cameras.show(camera, cars, me, time, dt, reset, host.settings().reduced)
    } else if (cam === 6) cameras.photo(camera, cars, me, photo)
    else if (cam === 7) {
      const now = pack.drama.frame()
      if (now) cameras.line(camera, cars, me, now.rival, now.t)
    } else if (cam === 0 || cam === 1) {
      const a = race.local?.actual
      const push = cars[me].boost > 0 ? 1 : 0
      pack.push =
        (pack.push ?? 0) + (push - (pack.push ?? 0)) * (1 - Math.exp(-dt * (push ? 13 : 2.6)))
      shotFov = host.settings().reduced ? 0 : pack.push * (cam ? 6 : 12)
      void a
    }
  }
  pack.effects = (cars, me, time, dt) => {
    const race = host.race()
    const actual = race?.results ? null : race?.local?.actual
    flash = fx ? fx.update(cars, time, dt, { ready: actual?.ready }) || 0 : 0
    if (flash > 0.7 && wasFlash <= 0.7 && !pack.weather.race) music?.cue('thunder')
    wasFlash = flash
    if (finish && !finish.done) {
      finish.done = true
      if (finish.party) fx?.confetti(cars[me].x, cars[me].y, cars[me].z)
    }
  }
  /** Beside the results nothing lies between the camera and the rover: no coins, no broken things. */
  const tidyUp = scene => {
    const loose = scene.children.filter(o => o.userData.loose)
    const all = [...(fx?.coins ?? []), ...loose].filter(o => o.visible)
    for (const o of all) o.visible = false
    return all
  }
  let finisher = null
  /** Draw the frame: directly on small devices, else through the finishing pass. */
  pack.paint = (renderer, scene, camera, ghost, info) => {
    const race = host.race()
    const fov = camera.fov
    if (shotFov) {
      camera.fov = fov + shotFov
      camera.updateProjectionMatrix()
    }
    // Beside the results the rover stands in the middle of the free space.
    const aside = info.cam >= 4 && host.screen() === 'award' && camera.aspect > 1
    const full = 1000 * camera.aspect
    if (aside) camera.setViewOffset(full, 1000, -0.17 * full, 0, full, 1000)
    const away =
      info.cam >= 4 && (host.screen() === 'award' || host.screen() === 'standings')
        ? tidyUp(scene)
        : null
    const draw = () => {
      renderer.render(scene, camera)
      ghost()
    }
    if (info.quality > 0 && profile.glow && info.sunDir) {
      finisher ??= post(host.T, renderer, host.light3d.Depth, pack.perf)
      const look = GRADES[race?.track.sky] ?? GRADES.default
      const car = info.cars[info.me]
      const reduced = host.settings().reduced
      const push = info.cam < 2 && !reduced ? (pack.push ?? 0) : 0
      const speed = info.cam < 2 && !reduced ? clamp((Math.abs(car.speed) - 7.2) / 4) : 0
      finisher.render(draw, camera, info.sunDir, look, {
        blur: push * 0.85 + speed * 0.25,
        flash: flash * 0.05,
        time: info.time,
      })
    } else draw()
    if (away) for (const o of away) o.visible = true
    if (aside) camera.clearViewOffset()
    if (shotFov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
  }
  // Behind the line the rover drives on by itself, and television shows it.
  Object.assign(pack, encore(host))

  // ---- the end of a race ----
  /** What the circuits are like, for counting. */
  pack.facts = {
    get circuits() {
      return host.list.length
    },
    region: id => host.list[id]?.region ?? 0,
    /** How many kinds of rovers there are, and how many of them have every upgrade. */
    get kinds() {
      return pack.types?.KINDS?.length ?? 1
    },
    get full() {
      return pack.garage?.full?.()
    },
  }
  /** The kind of a rover, and its name for a player: empty while there is only one kind. */
  pack.kindOf = loadout => pack.types?.kindOf?.(loadout) ?? FIRST_KIND
  pack.kindName = id => pack.types?.KINDS?.find(k => k.id === id)?.name ?? ''
  const paidRaces = new WeakMap()
  pack.reward = (race, car, base) => {
    if (paidRaces.has(race.results)) return paidRaces.get(race.results)
    const blank = { stars: 0, credits: 0, improved: false, payout: [] }
    if (race.mode === 'test' || race.watch) return blank
    const actual = race.local?.actual
    const mode = race.mode
    const result = race.results.find(r => r.index === race.me)
    const closed =
      !!result?.helped || !result || !(race.track.id >= 0 && race.track.id < pack.facts.circuits)
    const valid = !closed && !!(result.finished || (result.out && car.progress > 0))
    if (valid) pack.sync?.finish(race)
    const me = host.profile()
    const balance = me.credits
    // Only the legacy championship owns stars. Do not write a temporary
    // fixed payout before settling the same finish a second time.
    const reward = mode === 'championship' && valid ? base() : blank
    if (valid && mode === 'trial' && result.finished) {
      const id = race.track.id
      me.pace ??= {}
      reward.improved = !me.pace[id] || result.finished < me.pace[id]
      if (reward.improved) me.pace[id] = result.finished
    }
    paidRaces.set(race.results, reward)
    const coins = coinPay(
      race.net ? result?.coins : (actual?.creditsOf?.(race.me) ?? actual?.moves?.count.cell),
    )
    const second = race.results.find(r => r.place === 2)
    const run = {
      mode,
      track: race.track.id,
      laps: race.laps,
      ranked: !!race.plan?.ranked,
      skill: race.skill ?? race.plan?.skill ?? 1,
      place: result?.place ?? 0,
      field: race.players.length,
      players: race.players.filter((p, i) => i !== race.me && !p.bot).length,
      finished: result?.finished || 0,
      bestLap: car.bestLap,
      metres: car.progress,
      count: { ...actual?.moves?.count, cell: coins },
      nuts: actual?.found?.() ?? [],
      margin:
        result?.place === 1 && second?.finished && car.finished
          ? second.finished - car.finished
          : 0,
      comeback: race.laps > 1 && race.players.length > 3 && lastOnFinalLap(race),
    }
    if (mode === 'trial' || mode === 'daily') run.players = 0
    reward.payout = []
    if (!valid) {
      race.close = null
      race.run = { ...run, count: {}, nuts: [] }
      race.settled = null
      return reward
    }
    pack.finish?.(race, run, reward)
    race.run = run
    const settled = (race.settled = settle(profile, run, pack.facts, today(host.now())))
    reward.payout = withRoom(earnings(profile, run, pack.facts, settled), MAX_CREDITS - balance)
    reward.job = jobOf(profile)
    reward.unlocks = unlockModules(profile, pack.facts.circuits)
    reward.credits = reward.payout.reduce((n, l) => n + l.credits, 0)
    reward.receipt = remember(
      profile,
      run,
      reward.payout,
      settled,
      balance + reward.credits,
      reward.unlocks,
    )
    host.credit(balance + reward.credits - me.credits)
    if (race.settled.after.level > race.settled.before.level) music?.cue('level')
    else if (race.settled.stickers.length) music?.cue('sticker')
    finish = { party: run.place === 1 && run.field > 1 }
    save()
    return reward
  }
  const lastOnFinalLap = race => race.local?.actual.finalPlace === race.players.length
  pack.award = (race, usual) => pack.result?.(race) ?? usual

  // ---- menus ----
  pack.screens.style = () => host.garage(pages.style(), 'driver', 'garage')
  pack.pages = pages
  pack.open = (name, value) => {
    host.leaveRace()
    pack.screens[name](value)
  }

  /** Commands of the pack. Returns true when it handled one. */
  pack.act = (name, value, all) => {
    const race = host.race()
    if (pack.acts[name]) return pack.acts[name](value, all, race) !== false
    switch (name) {
      case 'style':
        pack.open(name)
        return true
      case 'wear': {
        const [, kind, id] = all.split(':')
        const list = { trail: TRAILS, glow: GLOWS, horn: HORNS }[kind]
        const item = list.find(x => x.id === id)
        if (!unlocked(profile, item)) host.notice(item.from ?? `Opens at level ${item.level}.`)
        else {
          profile.looks[kind] = id
          save()
          if (kind === 'horn') pack.horn()
          pack.open('style')
        }
        return true
      }
      case 'horn':
        return pack.horn()
      case 'photo-save':
        snap()
        return true
      case 'skip':
        return pack.skip(race)
    }
    return false
  }
  pack.horn = () => {
    if (profile.looks.horn === 'stock' || !music) return false
    music.cue(profile.looks.horn)
    return true
  }
  /** Where "Leave" goes after a race of the pack. */
  pack.leave = mode => {
    pack.exits[mode]?.()
    return !!pack.exits[mode]
  }

  // ---- replay cameras and photos ----
  const inPhoto = () => document.documentElement.classList.contains('photo-mode')
  const fingers = new Map()
  function setPhoto(on) {
    fingers.clear()
    document.documentElement.classList.toggle('photo-mode', on)
    if (!on) return
    if (pack.touch.handheld) host.freeze()
    host.notice(
      pack.touch.handheld ? 'Drag to turn. Pinch to zoom.' : 'Drag to turn. Scroll to zoom.',
      1800,
    )
  }
  let returnTo = 5
  pack.acts.photo = () => {
    const race = host.race()
    if (host.screen() !== 'replay' || !race) return
    if (race.cam === 6) race.cam = returnTo
    else {
      returnTo = race.cam
      race.cam = 6
    }
    setPhoto(race.cam === 6)
    host.redraw()
  }
  pack.nextCam = (cam, where) => {
    const list = where === 'replay' ? [5, 0, 1, 2, 6] : [0, 1, 2]
    const next = list[(list.indexOf(cam) + 1) % list.length]
    if (next === 6) returnTo = cam
    setPhoto(next === 6 && where === 'replay')
    return next
  }
  pack.reel = html =>
    html +
    (pack.touch.handheld
      ? `<button class="tab take-photo" data-act="photo"><span>Photo</span><span>Done</span></button>`
      : '') +
    `<button class="action photo-save" data-act="photo-save">${host.icon('save')}Save photo</button>`
  function snap() {
    const race = host.race()
    if (!race) return
    host.redraw()
    host.canvas.toBlob(blob => {
      if (!blob) return
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = 'rover-rally.png'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    }, 'image/png')
  }
  // Use incremental distances. Lifting either finger of a pinch leaves the
  // other at its own last point and the orbit never jumps.
  const span = () => {
    const [a, b] = fingers.values()
    return Math.max(12, Math.hypot(a.x - b.x, a.y - b.y))
  }
  let pending = false
  function redrawPhoto() {
    if (pending) return
    pending = true
    requestAnimationFrame(() => {
      pending = false
      if (inPhoto()) host.redraw()
    })
  }
  host.canvas.addEventListener('pointerdown', e => {
    if (!inPhoto() || fingers.size >= 2 || e.button !== 0) return
    host.canvas.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  })
  host.canvas.addEventListener('pointermove', e => {
    const drag = fingers.get(e.pointerId)
    if (!drag) return
    const before = fingers.size === 2 ? span() : 0
    if (!before) {
      photo.yaw += (e.clientX - drag.x) * 0.008
      photo.pitch = clamp(photo.pitch + (e.clientY - drag.y) * 0.006, 0.02, 1.4)
    }
    drag.x = e.clientX
    drag.y = e.clientY
    if (before) photo.distance = clamp((photo.distance * before) / span(), 0.9, 7)
    redrawPhoto()
  })
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    host.canvas.addEventListener(event, e => fingers.delete(e.pointerId))
  addEventListener('blur', () => fingers.clear())
  host.canvas.addEventListener(
    'wheel',
    e => {
      if (!inPhoto()) return
      photo.distance = clamp(photo.distance * (1 + Math.sign(e.deltaY) * 0.08), 0.9, 7)
      host.redraw()
    },
    { passive: true },
  )
  pack.leaveReplay = () => setPhoto(false)

  // ---- sound and settings ----
  pack.sound = context => {
    music?.stop()
    music = radio(context, pack.sound.master?.(context) ?? context.destination, () => ({
      muted: host.settings().muted,
      effects: host.settings().effects,
    }))
    music.apply()
  }
  pack.rows = tab =>
    tab === 'audio'
      ? host.h.gr('pack-music', 'Music', profile.music) + (pack.debug?.display() ?? '')
      : host.h.Gi('pack-glow', 'Glow and speed effects', profile.glow) +
        host.h.Gi('pack-intro', 'Opening flight', profile.intro) +
        host.h.xr('pack-diagnostics', 'Race stats', profile.diagnostics, [
          [0, 'Off'],
          [1, 'Ping only'],
          [2, 'Compact'],
          [3, 'Graphs'],
        ]) +
        '<p class="note stats-explainer"' +
        (profile.diagnostics < 2 ? ' hidden' : '') +
        '>CPU and GPU time per frame. Loss counts input packets missed in the race. A dash means no reading.</p>'
  pack.option = (input, key) => {
    if (!key?.startsWith('pack-')) return false
    if (key === 'pack-music') {
      profile.music = Number(input.value) / 100
      const out = document.getElementById('value-pack-music')
      if (out) out.textContent = input.value
    } else if (key === 'pack-diagnostics') {
      profile.diagnostics = Number(input.value)
      const hint = host.ui.querySelector('.stats-explainer')
      if (hint) hint.hidden = profile.diagnostics < 2
    } else profile[key.slice(5)] = input.checked
    save()
    return true
  }
  pack.boot = () => {}
  pack.cue = (name, value) => music?.cue(name, value)
  for (const area of [
    garage,
    ground,
    world,
    online,
    menus,
    invites,
    social,
    paint,
    parts,
    smash,
    tracks,
    physics,
    light,
    perf,
    sound,
    diagnostics,
    weather,
    editor,
    songs,
    drama,
    types,
    survival,
    scout,
    touch,
    studio,
    wallet,
    avatars,
    pitlane,
    progress,
    accounts,
    language,
  ])
    area(host, pack)
  return pack
}
