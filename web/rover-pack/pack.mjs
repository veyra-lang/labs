// Rally pack: turbo, style, daily dash, cups, knockout, express, duels.
// The game calls these hooks. See README.md for the list of places.
import { tuned, layout, ranking, HZ } from './race.mjs'
import { flow as styleOf } from './flow.mjs'
import { PALETTES, KIN, GRADES } from './skies.mjs'
import {
  today,
  daily,
  cup,
  weekly,
  knockout,
  orders,
  medal,
  receipt,
  PARCELS,
  PEOPLE,
  POINTS,
} from './calendar.mjs'
import { KEY, revive, morning, settle, TRAILS, GLOWS, HORNS, unlocked } from './driver.mjs'
import { encode, decode, line, SAMPLE } from './duel.mjs'
import { post } from './post.mjs'
import { scenery } from './scenery.mjs'
import { radio } from './radio.mjs'
import { director, INTRO } from './director.mjs'
import { ride } from './ride.mjs'
import { beacon } from './beacon.mjs'
import { lookBack } from './behind.mjs'
import { lower } from './hull.mjs'
import { hud as display } from './hud.mjs'
import { screens } from './screens.mjs'
import { garage } from './garage.mjs'
import { ground } from './ground.mjs'
import { world, SCOUT } from './world.mjs'
import { WINTER, winter } from './winter.mjs'
import { online } from './online.mjs'
import { menus } from './menus.mjs'
import { paint } from './paint.mjs'
import { parts } from './parts.mjs'
import { smash } from './smash.mjs'
import { tracks } from './tracks.mjs'
import { physics } from './physics.mjs'
import { light } from './light.mjs'
import { perf } from './perf.mjs'
import { sound } from './sound.mjs'
import { weather } from './weather.mjs'
import { editor } from './editor.mjs'
import { music as songs } from './music.mjs'
import { drama } from './drama.mjs'
import { types } from './types.mjs'
import { survival } from './survival.mjs'

// The game reads these before it makes the pack: circuit 51 is one of its circuits.
export { WINTER, winter, SCOUT }

const NAMES = {
  championship: 'Championship',
  quick: 'Quick race',
  trial: 'Time trial',
  daily: 'Daily Dash',
  cup: 'Cup',
  knockout: 'Knockout',
  express: 'Express',
  duel: 'Duel',
}
const RIVALS = ['Juno', 'Kit', 'Ollie', 'Sol', 'Max']
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))

export function create(host) {
  host.now ??= () => Date.now()
  const read = () => {
    try {
      return localStorage.getItem(KEY) ?? '{}'
    } catch {
      return '{}'
    }
  }
  const profile = morning(revive(read()), today(host.now()))
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(profile))
    } catch {
      /* The game still runs. Progress lasts until the page closes. */
    }
  }
  const pack = { profile, INTRO }
  const pages = screens(host, pack)
  let plan = null // what the next race is
  let live = null // the race that is running
  let display2 = null
  let music = null
  let duel = null
  let order = null
  let knock = 0
  let cupId = null
  let finish = null
  let fx = null
  let cameras = null
  let flash = 0
  let wasFlash = 0
  let shotFov = 0
  let photo = { yaw: 2.6, pitch: 0.22, distance: 2.1, lift: 0, fov: 38, tilt: 0 }
  let intro = 0
  let pressed = null
  let orbit = 0
  const references = new Map()

  const cupOf = id =>
    id.startsWith('week-') ? weekly(+id.slice(5)) : cup(...id.split('-').map(Number))
  pack.cupOpen = (region, tier) => !tier || (profile.cups[region + '-' + (tier - 1)] || 9) <= 3
  pack.cupTable = run =>
    run.points
      .map((points, i) => ({
        points,
        me: !i,
        name: i ? RIVALS[i - 1] : host.profile().name,
        skin: i ? (host.profile().kit.skin + i) % 8 : host.profile().kit.skin,
      }))
      .sort((a, b) => b.points - a.points || b.me - a.me)

  /** The time of a clean bot lap with turbo: the measure for medals. */
  pack.reference = id => {
    if (references.has(id)) return references.get(id)
    const track = host.circuit(id)
    const kit = {
      ...host.kit(),
      tires:
        track.region === 3 || track.region === 5
          ? 2
          : track.region === 1 || track.region === 2
            ? 1
            : 0,
    }
    const race = tuned(
      host.sim(host.wasm(), track, { players: [kit], laps: 1, skill: 2, seed: 7 }),
      track,
      { skill: 2, items: layout(track, { nuts: false }), weather: pack.weather.trial(track) },
    )
    while (!race.cars[0].finished && race.tick < 120 * HZ) race.step([null])
    const time = race.cars[0].finished || 60
    references.set(id, time)
    return time
  }

  /** The rules, light and rivals of the next race. */
  pack.plan = mode => {
    const both = { cells: true, nuts: true }
    const p = profile
    plan = null
    if (mode === 'championship') plan = { turbo: true, items: { nuts: true } }
    else if (mode === 'quick' || mode === 'test') plan = { turbo: true, items: both }
    else if (mode === 'daily') {
      const d = daily(p.daily.day)
      plan = {
        track: d.track,
        sky: d.sky,
        count: 1,
        laps: 1,
        skill: 2,
        seed: d.day,
        turbo: true,
        items: both,
        reference: pack.reference(d.track),
      }
    } else if (mode === 'duel' && duel)
      plan = {
        track: duel.track,
        sky: duel.sky,
        count: 1,
        laps: 1,
        skill: 2,
        seed: 11,
        turbo: true,
        items: both,
        duel,
        reference: 0,
      }
    else if (mode === 'cup' && cupId) {
      const c = cupOf(cupId)
      if (p.cup?.id !== cupId || p.cup.race >= c.races.length)
        p.cup = { id: cupId, race: 0, points: [0, 0, 0, 0, 0, 0], bonus: 0 }
      const leg = c.races[p.cup.race]
      plan = {
        track: leg.track,
        sky: leg.sky,
        count: 6,
        laps: Math.max(2, host.list[leg.track].laps),
        skill: c.skill,
        seed: 5000 + leg.track * 13 + c.tier,
        turbo: true,
        items: both,
        names: RIVALS,
        cup: c,
      }
    } else if (mode === 'knockout') {
      const k = knockout(p.daily.day)[knock]
      plan = {
        track: k.track,
        sky: k.sky,
        count: 6,
        laps: 40,
        skill: Math.min(2, Math.floor(p.knock.wins / 3)),
        seed: p.daily.day * 7 + knock,
        turbo: true,
        items: both,
        rules: { kind: 'knockout', first: k.first, every: k.every },
      }
    } else if (mode === 'express' && order) {
      const what = PARCELS.find(x => x.id === order.parcel)
      const limit = Math.round(pack.reference(order.track) * what.time * 10) / 10
      plan = {
        track: order.track,
        sky: order.sky,
        count: 3,
        laps: 1,
        skill: 0,
        seed: 900 + order.track,
        turbo: true,
        items: both,
        order,
        parcel: what,
        limit,
        rules: { kind: 'express', fragile: what.fragile },
      }
    }
    if (plan) plan.mode = mode
    return plan
  }
  pack.count = mode =>
    mode === 'test' ? 0.82 : 3 + (profile.intro && plan && !host.settings().reduced ? INTRO : 0)
  pack.sky = (track, usual) => (PALETTES[track.sky] ? track.sky : usual)
  pack.kin = sky => KIN[sky] ?? sky
  pack.palettes = PALETTES

  /** Wrap a simulation. Live races also feed the style score. */
  pack.lower = lower
  pack.steady = ride()
  pack.blink = beacon()
  Object.assign(pack, lookBack())
  pack.wrap = (race, track, p, alive, skill) => {
    if (!p) return race
    const items = layout(track, { cells: !!p.items?.cells, nuts: !!p.items?.nuts })
    const all = tuned(race, track, {
      skill,
      turbo: p.turbo,
      items,
      rules: p.rules,
      weather: p.weather,
    })
    if (!alive) return all
    const style = styleOf(track)
    const trace = []
    const step = all.step
    all.style = style
    all.trace = trace
    all.hear(event => {
      style.hear(event)
      react(event)
    })
    all.step = inputs => {
      const car = all.cars[0]
      if (all.tick % SAMPLE === 0 && trace.length < 1500)
        trace.push({ s: car.s, d: car.d, yaw: car.yaw })
      const result = step(inputs)
      style.step(all)
      const last = all.cars[0]
      if (last.lap === (host.race()?.laps ?? 0) - 1 && all.finalPlace === undefined)
        all.finalPlace = last.place
      return result
    }
    return all
  }
  pack.over = race => !!race.over
  pack.rank = (race, results) => (race.rules ? ranking(race, results) : results)

  function react(event) {
    const now = live?.race.tick / HZ || 0
    const car = live?.race.cars[0]
    if (event.kind === 'turbo') music?.cue('turbo')
    else if (event.kind === 'launch') {
      music?.cue('launch')
      display2?.call('Perfect start', 'good', now)
    } else if (event.kind === 'cell') {
      music?.cue('cell', (react.run = now - (react.at ?? -9) < 1 ? (react.run || 0) + 1 : 0))
      react.at = now
    } else if (event.kind === 'nut') {
      music?.cue('nut')
      display2?.call('Kefir', 'gold', now)
    } else if (event.kind === 'pass') {
      music?.cue('pass')
      if (event.place === 1) display2?.call('Into the lead', 'good', now)
    } else if (event.kind === 'out') {
      music?.cue('out')
      const who = live?.players[event.index]
      display2?.call(
        event.index === 0 ? 'You are out' : (who?.name ?? 'Rover') + ' is out',
        event.index === 0 ? 'bad' : '',
        now,
        2,
      )
      const other = live?.race.cars[event.index]
      if (other) fx?.burst(other.x, other.y + 0.4, other.z, [1, 0.3, 0.1], 40, 2.8)
    } else if (event.kind === 'knock') {
      music?.cue('knock')
      if (event.harm > 0.05) display2?.call('Mind the parcel', 'bad', now, 1)
    }
  }

  // ---- the running race ----
  pack.begin = race => {
    live = race.net ? null : race
    race.modeName = race.plan?.cup ? race.plan.cup.name : (NAMES[race.mode] ?? '')
    pressed = null
    finish = null
    intro = race.countdown > 3.05 ? INTRO : 0
    if (race.plan?.duel) return line(race.track, race.plan.duel.path)
    if (race.mode === 'daily' && profile.ghost?.day === race.plan.seed)
      try {
        return line(race.track, decode(profile.ghost.link, host.circuit).path)
      } catch {
        profile.ghost = null
      }
    return null
  }
  pack.hud = (race, base) => {
    display2 = display(host, race, race.local?.actual.style ?? {}, {
      cue: name => music?.cue(name),
      had: k => !!((profile.nuts[race.track.id] || 0) & (1 << k)),
      pop: p => (p.bank ? music?.cue('bank', p.times) : p.lost ? music?.cue('lost') : 0),
    })
    return (state, countdown, net, quiet) => {
      base(state, countdown, net, quiet)
      display2?.update(countdown)
    }
  }
  /** Adds turbo to the input of a frame and judges the start. */
  pack.input = (race, input) => {
    if (!race.plan || race.net) {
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
  pack.mood = race => {
    if (!music) return
    if (!race || race.results) return music.mood(0, race?.track.region ?? 0)
    const car = race.race.cars[race.me]
    if (!car || race.countdown > 0.2) return music.mood(1, race.track.region)
    const a = race.local?.actual
    const last = race.laps > 1 && car.lap >= race.laps - 1
    const close =
      race.players.length > 1 &&
      race.race.cars.some((c, i) => i !== race.me && Math.abs(c.progress - car.progress) < 4)
    music.mood(
      last || a?.burning?.(race.me) || a?.style?.times > 3 ? 3 : close || car.speed > 7.5 ? 2 : 1,
      race.track.region,
    )
  }

  // ---- the stage ----
  pack.mount = stage => {
    fx?.dispose()
    cameras = director(host.T, stage.track)
    const race = host.race()?.net ? null : live
    const items = race?.plan
      ? layout(stage.track, { cells: !!race.plan.items?.cells, nuts: !!race.plan.items?.nuts })
      : []
    fx = scenery(host.T, host.W, {
      ...stage,
      items,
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
    orbit = 0
  }
  pack.unmount = () => {
    fx?.dispose()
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
    else if (cam === 5) cameras.tv(camera, cars, me, time, reset)
    else if (cam === 6) cameras.photo(camera, cars, me, photo)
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
    const aside = info.cam === 4 && host.screen() === 'award' && camera.aspect > 1
    const full = 1000 * camera.aspect
    if (aside) camera.setViewOffset(full, 1000, 0.13 * full, 0, full, 1000)
    const draw = () => {
      renderer.render(scene, camera)
      ghost()
    }
    if (info.quality > 0 && profile.glow && info.sunDir) {
      finisher ??= post(host.T, renderer)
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
    if (aside) camera.clearViewOffset()
    if (shotFov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
  }
  /** Keep the finish alive behind the results. */
  pack.idle = (race, dt) => {
    if (!race?.results || host.screen() !== 'award' || race.net) return
    orbit += dt
    host.stage().frame(race.race.cars, race.me, 4, race.race.tick / HZ + orbit, dt)
  }

  // ---- the end of a race ----
  pack.reward = (race, car, base) => {
    const actual = race.local?.actual
    const p = race.plan
    if (!p || !actual?.style) return base()
    const mode = race.mode
    const style = actual.style.close()
    const result = race.results.find(r => r.index === race.me)
    const seconds = result.out || car.finished || actual.tick / HZ
    const known = ['championship', 'quick', 'trial'].includes(mode)
    const reward = known ? base() : { stars: 0, credits: 0, improved: false }
    const rivals = race.results.filter(r => r.index !== race.me)
    const finished = mode === 'knockout' ? 0 : car.finished
    const second = race.results.find(r => r.place === 2)
    const run = {
      mode,
      track: race.track.id,
      region: mode === 'knockout' ? knock : race.track.region,
      laps: race.laps,
      sky: p.sky,
      place: result.place,
      field: race.players.length,
      finished: finished || 0,
      bestLap: car.bestLap,
      seconds,
      metres: car.progress,
      score: style.score,
      chain: style.best,
      grade: style.grade(seconds),
      count: style.count,
      air: style.count.air,
      nuts: actual.found(),
      margin: result.place === 1 && second?.finished && finished ? second.finished - finished : 0,
      comeback:
        result.place === 1 &&
        race.laps > 1 &&
        actual.finalPlace === race.players.length &&
        race.players.length > 3,
      beaten:
        known || mode === 'cup'
          ? rivals.filter(r => r.place > result.place).map(r => race.players[r.index].name)
          : [],
      lostTo:
        known || mode === 'cup'
          ? rivals.filter(r => r.place < result.place).map(r => race.players[r.index].name)
          : [],
    }
    const best = profile.daily.best
    if (mode === 'daily') {
      run.medal = medal(finished, p.reference)
      race.improved = finished && (!best || finished < best)
      reward.credits = run.medal ? { ace: 120, gold: 90, silver: 60, bronze: 40 }[run.medal] : 15
    } else if (mode === 'duel') {
      run.won = !!finished && finished < p.duel.time
      reward.credits = run.won ? 80 : 20
    } else if (mode === 'knockout') reward.credits = [120, 70, 45, 30, 20, 15][run.place - 1]
    else if (mode === 'express') {
      const bill = receipt(p.order, {
        parcel: actual.parcel,
        time: finished,
        limit: p.limit,
        delivered: !!finished && actual.parcel > 0,
      })
      Object.assign(run, bill, {
        parcel: actual.parcel,
        slot: profile.express.slot * 10 + order.k,
        who: p.order.who,
      })
      reward.credits = bill.pay + bill.tip
      const who = PEOPLE.find(x => x.id === p.order.who)
      if (bill.stars >= 3) {
        run.note = who.notes[Math.min(3, profile.people[who.id] || 0)]
        run.noteFrom = who.name
      }
    } else if (mode === 'cup') {
      const c = profile.cup
      const fastest = race.results.filter(r => r.bestLap).sort((a, b) => a.bestLap - b.bestLap)[0]
      for (const r of race.results)
        c.points[r.index] +=
          (r.finished ? POINTS[r.place - 1] : 0) + (r.index === fastest?.index ? 1 : 0)
      c.race++
      reward.credits = [70, 55, 45, 35, 30, 25][run.place - 1]
      if (c.race >= p.cup.races.length) {
        const at = pack.cupTable(c).findIndex(x => x.me) + 1
        run.cupPlace = at
        const old = profile.cups[p.cup.id]
        if (!old || at < old) profile.cups[p.cup.id] = at
        if (at <= 3) reward.credits += Math.round(p.cup.prize * [1, 0.6, 0.4][at - 1])
        if (at === 1 && p.cup.week !== undefined && old !== 1) profile.tours++
      }
    }
    if ((mode === 'daily' || mode === 'duel') && finished)
      race.link = encode({
        track: race.track,
        sky: p.sky,
        time: finished,
        name: host.profile().name,
        skin: host.profile().kit.skin,
        path: actual.trace,
      })
    if (mode === 'daily' && race.improved) profile.ghost = { day: p.seed, link: race.link }
    race.run = run
    race.settled = settle(profile, run, today(host.now()))
    reward.credits += race.settled.credits
    if (!known) host.credit(reward.credits)
    else if (race.settled.credits) host.credit(race.settled.credits)
    if (race.settled.after.level > race.settled.before.level) music?.cue('level')
    else if (race.settled.stickers.length) music?.cue('sticker')
    finish = {
      party: run.place === 1 && run.field > 1 ? true : !!(run.medal || run.won || run.stars >= 4),
    }
    save()
    return reward
  }
  pack.award = (race, usual) => (race.run ? pages.award(race) : usual)

  // ---- menus ----
  const screen = {
    events: () => host.menu(pages.events(), 'events', 'assets/pit/26-poster.jpg'),
    dash: () => {
      const d = daily(profile.daily.day)
      host.menu(pages.dash(), 'track', shotOf(d.track))
    },
    duel: () => host.menu(pages.duel(duel), 'track', shotOf(duel.track)),
    cups: () => host.menu(pages.cups(), 'cups', shotOf(41)),
    cup: () => {
      const c = cupOf(cupId)
      host.menu(
        pages.cup(c, profile.cup?.id === cupId ? profile.cup : null),
        'cups',
        shotOf(
          c.races[Math.min(c.races.length - 1, profile.cup?.id === cupId ? profile.cup.race : 0)]
            .track,
        ),
      )
    },
    knock: () => host.menu(pages.knock(), 'cups', shotOf(knockout(profile.daily.day)[4].track)),
    express: () =>
      host.menu(
        pages.express(),
        'cups',
        shotOf(orders(profile.express.day, profile.express.slot)[0].track),
      ),
    regulars: () => host.menu(pages.regulars(), 'cups', shotOf(21)),
    driver: () => host.garage(pages.driver(), 'driver', 'garage'),
    stickers: () => host.garage(pages.stickers(), 'driver', 'garage'),
    style: () => host.garage(pages.style(), 'driver', 'garage'),
  }
  const shotOf = id =>
    id === WINTER.id ? SCOUT : 'assets/scout/' + String(id).padStart(2, '0') + '.jpg'
  pack.pages = pages
  pack.home = base => {
    morning(profile, today(host.now()))
    return pages.home(base)
  }
  pack.open = name => {
    morning(profile, today(host.now()))
    host.leaveRace()
    screen[name]()
  }

  async function share(link, id, time) {
    const url = new URL(location.href)
    url.search = ''
    url.hash = 'duel=' + link
    const text = `I drove ${host.list[id].name} in ${host.time(time)}. Your turn.`
    try {
      if (navigator.share && matchMedia('(pointer:coarse)').matches)
        return await navigator.share({ title: 'Rover Rally', text, url: url.href })
      await navigator.clipboard.writeText(text + ' ' + url.href)
      host.notice('Challenge copied. Paste it to a friend.')
    } catch (error) {
      if (error?.name !== 'AbortError') host.notice('Your browser blocked the clipboard.')
    }
  }

  /** Commands of the pack. Returns true when it handled one. */
  pack.act = (name, value, all) => {
    const race = host.race()
    switch (name) {
      case 'dash':
      case 'cups':
      case 'knock':
      case 'express':
      case 'regulars':
      case 'driver':
      case 'stickers':
      case 'style':
        pack.open(name)
        return true
      case 'cup': {
        const [region, tier] = value.split('-').map(Number)
        if (!value.startsWith('week-') && !pack.cupOpen(region, tier)) {
          host.notice(`Finish in the top three of the ${['', 'Rookie', 'Sport'][tier]} cup first.`)
          return true
        }
        cupId = value
        pack.open('cup')
        return true
      }
      case 'cup-table':
        cupId = profile.cup?.id ?? cupId
        if (race?.run?.cupPlace)
          host.notice(
            race.run.cupPlace === 1
              ? 'You won the cup!'
              : `You finished ${race.run.cupPlace}${['', 'st', 'nd', 'rd'][race.run.cupPlace] ?? 'th'} in the cup.`,
            4200,
          )
        pack.open('cup')
        return true
      case 'cup-drop':
        profile.cup = null
        save()
        pack.open('cup')
        return true
      case 'go':
        if (value === 'cup' && profile.cup?.id !== cupId) profile.cup = null
        host.start(value)
        return true
      case 'knock-go':
        knock = +value
        host.start('knockout')
        return true
      case 'express-go': {
        const k = +value
        order = { ...orders(profile.express.day, profile.express.slot)[k], k }
        host.start('express')
        return true
      }
      case 'more-orders':
        profile.express.slot++
        save()
        pack.open('express')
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
      case 'share':
        share(race.link, race.track.id, race.run.finished)
        return true
      case 'share-daily':
        if (profile.ghost?.link)
          share(profile.ghost.link, daily(profile.daily.day).track, profile.daily.best)
        else host.notice('Drive the lap once more to make a link.')
        return true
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
    const to = { daily: 'dash', duel: 'dash', cup: 'cup', knockout: 'knock', express: 'express' }[
      mode
    ]
    if (!to) return false
    if (mode === 'cup') cupId = profile.cup?.id ?? cupId
    pack.open(to)
    return true
  }

  // ---- replay cameras and photos ----
  pack.nextCam = (cam, where) => {
    const list = where === 'replay' ? [5, 0, 1, 2, 6] : [0, 1, 2]
    const next = list[(list.indexOf(cam) + 1) % list.length]
    document.documentElement.classList.toggle('photo-mode', next === 6 && where === 'replay')
    if (next === 6) host.notice('Drag to turn. Scroll to zoom.', 2200)
    return next
  }
  pack.reel = html =>
    html +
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
  let drag = null
  host.canvas.addEventListener('pointerdown', e => {
    if (document.documentElement.classList.contains('photo-mode')) {
      drag = { x: e.clientX, y: e.clientY }
      host.canvas.setPointerCapture(e.pointerId)
    }
  })
  host.canvas.addEventListener('pointermove', e => {
    if (!drag) return
    photo.yaw += (e.clientX - drag.x) * 0.008
    photo.pitch = clamp(photo.pitch + (e.clientY - drag.y) * 0.006, 0.02, 1.4)
    drag = { x: e.clientX, y: e.clientY }
    host.redraw()
  })
  host.canvas.addEventListener('lostpointercapture', () => (drag = null))
  host.canvas.addEventListener(
    'wheel',
    e => {
      if (!document.documentElement.classList.contains('photo-mode')) return
      photo.distance = clamp(photo.distance * (1 + Math.sign(e.deltaY) * 0.08), 0.9, 7)
      host.redraw()
    },
    { passive: true },
  )
  pack.leaveReplay = () => document.documentElement.classList.remove('photo-mode')

  // ---- sound and settings ----
  pack.sound = context => {
    music?.stop()
    music = radio(context, context.destination, () => ({
      muted: host.settings().muted,
      effects: host.settings().effects,
      music: profile.music,
    }))
    music.apply()
  }
  pack.rows = tab =>
    tab === 'audio'
      ? host.h.gr('pack-music', 'Music', profile.music)
      : host.h.Gi('pack-glow', 'Glow and speed effects', profile.glow) +
        host.h.Gi('pack-intro', 'Opening flight', profile.intro)
  pack.option = (input, key) => {
    if (!key?.startsWith('pack-')) return false
    if (key === 'pack-music') {
      profile.music = Number(input.value) / 100
      const out = document.getElementById('value-pack-music')
      if (out) out.textContent = input.value
      music?.apply()
    } else profile[key.slice(5)] = input.checked
    save()
    return true
  }
  pack.boot = () => {
    const from = new URLSearchParams(location.hash.slice(1)).get('duel')
    if (!from) return
    try {
      duel = decode(from, host.circuit)
      history.replaceState(null, '', location.pathname + location.search)
      pack.open('duel')
    } catch (error) {
      host.notice(error.message, 4500)
    }
  }
  pack.setDuel = value => (duel = value)
  for (const area of [
    garage,
    ground,
    world,
    online,
    menus,
    paint,
    parts,
    smash,
    tracks,
    physics,
    light,
    perf,
    sound,
    weather,
    editor,
    songs,
    drama,
    types,
    survival,
  ])
    area(host, pack)
  return pack
}
