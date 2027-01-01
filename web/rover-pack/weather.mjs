// Weather: rain, fog, storms that come and go during a race.
// What comes and what it does to a tire stands in forecast.mjs. This file
// gives it to the race, to the stage, to the display and to the menus.
import { KINDS, weatherOf, worthOf } from './forecast.mjs'
import { overcast } from './overcast.mjs'
import { rainfall } from './rainfall.mjs'
import { voices } from './weathersound.mjs'
import { layers, weatherPlants, weatherSite, weathered } from './wetroad.mjs'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const mix = (a, b, k) => a + (b - a) * k
const ease = k => ((k = clamp(k)), k * k * (3 - 2 * k))
/** Modes where every try finds the same weather. */
const CONSTANT = new Set(['trial', 'daily', 'duel', 'test'])

const CLOUD =
  '<path d="M7 17.5h10.2a3.8 3.8 0 0 0 .5-7.6 5.6 5.6 0 0 0-10.7-1A4.4 4.4 0 0 0 7 17.5Z"/>'
const PICTURES = {
  clear:
    '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.6v2.6M12 18.8v2.6M2.6 12h2.6M18.8 12h2.6M5.4 5.4l1.8 1.8M16.8 16.8l1.8 1.8M18.6 5.4l-1.8 1.8M7.2 16.8l-1.8 1.8"/>',
  cloud: CLOUD,
  wind: '<path d="M3 9h11.2a2.7 2.7 0 1 0-2.6-3.4M3 13h15.4a2.9 2.9 0 1 1-2.8 3.7M3 17h7.6a2.2 2.2 0 1 1-2.1 2.8"/>',
  rain: `<g transform="translate(0 -3)">${CLOUD}</g><path d="M8.6 17.6l-1.1 3.2M12.6 17.6l-1.1 3.2M16.6 17.6l-1.1 3.2"/>`,
  storm: `<g transform="translate(0 -3)">${CLOUD}</g><path d="M13 15.6l-2.8 3.5h3.4l-2 3"/>`,
  fog: `<g transform="translate(0 -4)">${CLOUD}</g><path d="M4 17h16M6.5 20.4h11"/>`,
  dust: '<path d="M4 6h16M6 10h12M8 14h9M10.5 18h5M12.5 21.4h1.6"/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.6 4.6 12 7l2.4-2.4M9.6 19.4 12 17l2.4 2.4"/>',
  blizzard:
    '<path d="M9 5v9M5.1 7.2l7.8 4.6M12.9 7.2l-7.8 4.6M3 17.4h12.6a2.4 2.4 0 1 1-2.3 3M17 5h4M16 9h5M17.4 13H21"/>',
}

/** All that one sees and hears of the weather at a moment. */
export function still() {
  return {
    t: 0,
    cover: 0,
    gloom: 0,
    sun: 1,
    rain: 0,
    snowfall: 0,
    dust: 0,
    fogbank: 0,
    wet: 0,
    pool: 0,
    snow: 0,
    sand: 0,
    fallen: 0,
    fog: { density: 0, color: [0.6, 0.65, 0.7], floor: 0, bank: 0 },
    wind: [0, 0],
    gale: 0,
    flash: 0,
    flashAt: [0, 0.4, -0.9],
    bolt: null,
    front: { kind: 'rain', way: [1, 0], away: 0, high: 1, power: 0 },
    thunder: 0,
    thunderNear: 0,
    thunderX: 0,
    thunderZ: 0,
    inside: false,
  }
}

/** Fill `now` for the race clock t. `low` is the lowest point of the road. */
export function moment(w, t, now, low = 0) {
  now.t = t
  if (!w) return now
  const { kinds, bolts, fronts } = w
  const storm = kinds.has('storm')
  const blizzard = kinds.has('blizzard')
  now.rain = w.rain(t)
  now.snowfall = w.snowfall(t)
  now.dust = w.dust(t)
  const mist = w.fog(t)
  now.fogbank = mist
  now.cover = w.cover(t)
  const heavy = storm ? 1 : kinds.has('dust') ? 0.5 : kinds.has('rain') ? 0.45 : 0.2
  now.gloom = heavy * ease(now.cover * 1.1)
  now.sun = clamp(1 - now.cover * (kinds.has('fog') && !now.rain ? 0.8 : 0.95))
  now.sun *= 1 - 0.8 * now.dust
  const levels = w.levels(t)
  now.wet = levels[0]
  now.pool = levels[1]
  now.snow = levels[3]
  now.sand = levels[4]
  now.fallen = levels[5]
  now.fog.density =
    0.012 * now.rain * (storm ? 1.7 : 1) +
    (blizzard ? 0.05 : 0.016) * now.snowfall +
    0.075 * now.dust +
    0.026 * mist
  now.fog.floor = low + 0.15
  now.fog.bank = 0.16 * mist + 0.012 * now.rain * now.wet
  w.wind(t, now.wind)
  now.gale = clamp((Math.hypot(now.wind[0], now.wind[1]) - 2.5) / 14)

  // Lightning, and the thunder that comes after it.
  now.flash = 0
  now.bolt = null
  let heard = 0
  for (let k = 0; k < bolts.length; k++) {
    const b = bolts[k]
    const x = t - b.t
    if (x < 0) break
    if (x < 0.8) {
      const power = 0.5 + 0.5 * b.near
      now.flash = power * Math.exp(-x * 13)
      if (b.twice && x > 0.17)
        now.flash = Math.max(now.flash, power * 0.8 * Math.exp(-(x - 0.17) * 8))
      const l = Math.hypot(b.x, b.z) || 1
      now.flashAt[0] = (b.x / l) * 0.88
      now.flashAt[1] = 0.47
      now.flashAt[2] = (b.z / l) * 0.88
      now.bolt = b
    }
    if (x > 0.35 + (1 - b.near) * 3.4) {
      heard++
      now.thunderNear = b.near
      now.thunderX = b.x
      now.thunderZ = b.z
    }
  }
  now.thunder = heard

  // The front of a storm can be seen long before it arrives.
  const { front } = now
  front.power = 0
  for (let k = 0; k < fronts.length; k++) {
    const f = fronts[k]
    const dense = DENSE[f.kind]
    const left = f.from + 2 - t
    if (!dense || f.from <= 0 || left > 24 || left < -7) continue
    front.kind = f.kind
    front.way = w.way
    front.away = 12 + left * 7.2
    front.high = f.kind === 'dust' ? 1 : 2
    front.power = dense * ease((24 - left) / 9) * ease((left + 7) / 5)
  }
  return now
}
/** How solid the front of a storm looks from far away. */
const DENSE = { dust: 1, blizzard: 0.85, storm: 0.6, rain: 0.42, snow: 0.45 }

export function weather(host, pack) {
  const { profile } = pack
  const now = still()
  const uniforms = layers(host.T)
  uniforms.skyGale = { value: 0.2 }
  let race = null // the weather of the race on the stage
  let site = null // the stage while it is built and shown
  let sky = null
  let air = null
  let map = null
  let low = 0
  let calmClock = 0
  let sounds = null
  /** The next race with bots has this seed for its weather. Menus can show the forecast. */
  const seedNow = () => (profile.weather ??= 1 + Math.floor(Math.random() * 1e6))

  const make = (track, mode, laps, seed, sky) =>
    weatherOf(track, { seed, laps, mode: CONSTANT.has(mode) ? 'trial' : 'race', sky })

  const api = (pack.weather = {
    now,
    KINDS,
    /** Water and snow on the rovers, read by their shader. */
    skin: { value: new host.T.V2(0, 0) },
    get race() {
      return race
    },
    /** The weather of the race that one would start now. */
    next(id, mode, laps, sky) {
      const track = host.circuit(id)
      return make(track, mode, laps ?? track.laps, seedNow(), sky)
    },
    /** The weather of a time attack, the same for everybody and every day. */
    trial: (track, sky) => make(track, 'trial', 1, 0, sky),
    /** The mean grip of a tire over a whole race in that weather. */
    worth: worthOf,
    /** Tires of a list, the best for a weather first: [{ tire, worth }]. */
    tires: (w, list) =>
      list.map(tire => ({ tire, worth: worthOf(w, tire) })).sort((a, b) => b.worth - a.worth),
    /** Called once, when the page may make sound. */
    sound(context, out = context.destination) {
      sounds?.stop()
      sounds = voices(context, out)
    },
    icon: kind =>
      `<svg class="weather-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PICTURES[kind] ?? PICTURES.clear}</svg>`,
  })

  // ---- the race ----
  /**
   * The weather of a planned race: made once and kept in the plan. Whoever needs
   * it before the race exists (tires of the rivals) may ask first.
   */
  api.of = (plan, track, laps = plan.laps ?? track.laps, seed = 1) => {
    const given = plan.weather
    if (given === undefined)
      plan.weather = make(
        track,
        plan.mode,
        laps,
        plan.weatherSeed ?? (CONSTANT.has(plan.mode) ? 0 : seedNow()),
        plan.sky,
      )
    else if (given && !given.road)
      // { kind, seed, mode } from a challenge or a test.
      plan.weather = weatherOf(track, { seed, laps, ...given })
    return plan.weather
  }
  const wrap = pack.wrap
  pack.wrap = (sim, track, plan, alive, skill, players, seed = 1, laps = 1) => {
    if (plan) {
      const w = api.of(plan, track, laps, seed)
      if (alive && w && !CONSTANT.has(plan.mode) && w.seed === profile.weather) {
        // The race after this one gets other weather.
        profile.weather = (Math.imul(w.seed, 48271) % 1e6) + 1e6
        pack.save?.()
      }
    }
    return wrap(sim, track, plan, alive, skill, players, seed, laps)
  }

  // ---- the stage ----
  const prints = pack.prints
  pack.prints = stage => {
    prints(stage)
    site = stage
    const now1 = host.race()
    race = now1?.plan?.weather ?? now1?.weather ?? null
    if (!race?.road) race = null
    const T = { ...host.T, Data: host.Data }
    low = Math.min(...stage.track.nodes.map(q => q.y))
    Object.assign(now, still())
    uniforms.skyLay.value.set(0, 0, 0, 0)
    uniforms.skyMore.value.set(0, race ? 0.16 : 1, 0, race ? race.map.nodes : 1)
    uniforms.skyDrift.value.set(0, 0, 0, 0)
    uniforms.skySite.value.set(0, 0, 0, 0)
    uniforms.skyGale.value = 0.1
    const made = race
      ? new T.Data(race.map.data, race.map.across, race.map.nodes)
      : new T.Data(new Uint8Array(4), 1, 1)
    made.magFilter = made.minFilter = 1006
    made.wrapT = 1000
    made.needsUpdate = true
    map = stage.maps.weather = made
    uniforms.skyMap.value = made
    Object.assign(stage.roadUniforms, uniforms)
    weatherSite(stage.materials.structure, uniforms)
    weatherPlants(stage.materials.foliage, uniforms)
    weatherPlants(stage.materials.branchDepth, uniforms)
  }
  const paving = pack.paving
  pack.paving = stage => weathered(paving(stage))

  /** Wheels on a wet road throw up water, whatever the road is made of. */
  const spray = pack.spray
  pack.spray = (...given) => {
    const made = spray(...given)
    const update = made.update
    const road = { wet: 0, pool: 0, snow: 0, sand: 0 }
    const changed = []
    const was = []
    made.update = (cars, me, dt) => {
      if (!race || now.wet + now.snow + now.sand < 0.02) return update(cars, me, dt)
      let n = 0
      for (let i = 0; i < cars.length; i++) {
        const car = cars[i]
        race.road(car.s, car.d, now.t, road)
        const on = road.snow > 0.4 ? 5 : road.sand > 0.4 ? 3 : road.wet > 0.35 ? 7 : -1
        if (on < 0) continue
        for (let w = 0; w < car.wheels.length; w++) {
          const wheel = car.wheels[w]
          if (wheel.surface > 2 && wheel.surface !== 8) continue
          changed[n] = wheel
          was[n++] = wheel.surface
          wheel.surface = on
        }
      }
      update(cars, me, dt)
      for (let k = 0; k < n; k++) changed[k].surface = was[k]
    }
    return made
  }

  const mount = pack.mount
  pack.mount = stage => {
    if (race) {
      // The rain that the game made for six circuits falls without end.
      const old = site.precipitation
      if (old) {
        old.removeFromParent()
        old.geometry.dispose()
        old.material.dispose()
        site.precipitation = null
        site.roadUniforms.rainTime.value = 0
      }
      const T = { ...host.T, Data: host.Data }
      if (!pack.light?.weather)
        sky = overcast(T, { scene: stage.scene, site, sun: site.sun, hemi: stage.hemi })
      air = rainfall(T, {
        scene: stage.scene,
        camera: stage.camera,
        track: stage.track,
        quality: stage.quality,
        clouds: site.maps.noise,
      })
      air.reset()
    }
    mount(stage)
  }
  const unmount = pack.unmount
  pack.unmount = () => {
    sounds?.hush()
    sky?.restore()
    air?.dispose()
    sky = air = null
    site = map = null
    race = null
    api.skin.value.set(0, 0)
    Object.assign(now, still())
    unmount()
  }

  const drift = [0, 0]
  const light = {
    drop: new host.T.V3(),
    dust: new host.T.V3(),
    fog: new host.T.V3(),
    ground: new host.T.V3(),
  }
  const look = { calm: false, inside: false }
  const tell = (cars, me, time, dt) => {
    const w = race
    if (!w || !site) return
    moment(w, time, now, low)
    calmClock += dt
    const car = cars[me]
    now.inside = w.open(car.s, car.d) < 0.5
    now.shelter = pack.sound?.shelter?.() ?? +now.inside
    const { snow, sand } = now
    // Lids get wet with the first drops and dry in the wind of driving.
    api.skin.value.set(clamp(now.wet * 1.7 - 0.25), 0.62 * snow * (0.4 + 0.6 * now.snowfall))
    uniforms.skyLay.value.set(now.wet, now.pool, w.levels(time)[2], snow)
    const more = uniforms.skyMore.value
    more.x = sand
    more.z = now.rain
    const x = now.wind[0]
    const z = now.wind[1]
    const speed = Math.hypot(x, z) || 1
    drift[0] += x * 0.62 * dt
    drift[1] += z * 0.62 * dt
    const creep = Math.max(now.dust * 1.15, now.snowfall * now.gale * 1.7, now.sand * now.gale)
    uniforms.skyDrift.value.set(drift[0], drift[1], creep, now.dust + now.sand > 0.02 ? 1 : 0)
    uniforms.skyWind.value.set(x / speed, z / speed, calmClock, now.fallen)
    uniforms.skySite.value.set(
      now.wet,
      Math.max(snow, now.fallen * 0.06),
      Math.max(sand, now.dust * 0.7),
      0,
    )
    uniforms.skyGale.value = 0.12 + now.gale * 1.1
    site.roadUniforms.rainTime.value = now.rain > 0.02 ? calmClock : 0
  }

  const effects = pack.effects
  pack.effects = (cars, me, time, dt) => {
    effects(cars, me, time, dt)
    if (!race || !site) return
    tell(cars, me, time, dt)
    const calm = !!host.settings().reduced
    const { scene } = site
    sky?.apply(now, dt, calm)
    const { r, g, b } = scene.fog.color
    const f = 1 + 2.2 * now.flash
    const luma = 0.3 * r + 0.55 * g + 0.15 * b
    light.fog.set(r * f, g * f, b * f)
    light.ground.set(r * 0.22, g * 0.22, b * 0.22)
    light.dust.set(1.42 * luma * f, 0.97 * luma * f, 0.59 * luma * f)
    light.drop.set(
      (r + 0.86 * luma) * 0.78 * f + 0.05,
      (g + 0.94 * luma) * 0.78 * f + 0.05,
      (b + luma) * 0.78 * f + 0.05,
    )
    look.calm = calm
    look.inside = now.inside
    air?.update(now, light, cars, me, dt, look)
    const { muted, world: volume = 0.5 } = host.settings()
    const quiet = host.screen() === 'race' ? 1 : host.screen() === 'replay' ? 0.7 : 0.35
    sounds?.update(now, muted || !dt ? 0 : volume * quiet, site.camera?.matrixWorld?.elements)
  }
  const reset = pack.resetStage
  pack.resetStage = () => {
    air?.reset()
    reset()
  }

  // ---- the sign ----
  const hud = pack.hud
  pack.hud = (running, base) => {
    const inner = hud(running, base)
    const w = running.plan?.weather ?? running.weather
    const root = host.ui.querySelector('.hud')
    if (!w?.sign || !root) return inner
    const sign = document.createElement('div')
    sign.className = 'weather-sign'
    sign.hidden = true
    sign.setAttribute('role', 'status')
    root.append(sign)
    let shown = ''
    return (state, countdown, net, quiet) => {
      inner(state, countdown, net, quiet)
      const t = countdown > 0 ? 0 : (running.race?.tick ?? 0) / 120
      const next = w.sign(t)
      // Before the start and for a moment after it: the forecast.
      const early = !next && countdown < 3.02 && t < 2.5 && (w.turns.length || w.main !== 'clear')
      const key = next ? `${next.kind}|${next.text}` : early ? 'forecast' : ''
      if (key === shown) return
      const same = next && shown.startsWith(next.kind + '|')
      shown = key
      sign.hidden = !key
      if (!key) return
      if (!same) {
        const steps = next
          ? [next.on ? next.kind : w.event ? 'clear' : 'cloud']
          : w.event
            ? [w.main]
            : w.forecast.map(f => f.kind)
        sign.innerHTML = steps.map(api.icon).join('<i></i>') + '<span></span><small></small>'
      }
      // A narrow screen has room for the icon and the seconds only.
      const [words, brief] = [...sign.children].slice(-2)
      words.textContent = next ? next.text : (w.event ?? w.text)
      brief.textContent = next ? next.brief : ''
      sign.classList.toggle('soon', !!next?.on)
      sign.classList.toggle('early', !next)
    }
  }
}
