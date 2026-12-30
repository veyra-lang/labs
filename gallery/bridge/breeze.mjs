// Wind, water, paper and steam around the crossing. It only listens to the
// simulation: a strip was placed, a rail tore, a wheel met the river.
import { ease, sheet, Shake } from '../juice.mjs'
import { tones } from '../tones.mjs'

export function breeze(app, view) {
  const { a, get } = app
  const air = sheet(app),
    shake = new Shake(8)
  const river = tones.bed('river', { hz: 520, rate: 0.32, q: 0.3 }),
    rails = tones.bed('rails', { hz: 190, rate: 0.7, q: 1.1 })
  let last = 0,
    count = 0,
    status = 0,
    torn = 0,
    chug = 0,
    creak = 0,
    fresh = { i: -1, t: -9 },
    wet = new Set(),
    quiet = true
  const paper = ['#fff6d8', '#ffd86d', '#f06346', '#e6c69a']
  function whistle(long) {
    for (const [hz, gain] of [
      [622, 0.09],
      [740, 0.08],
      [932, 0.05],
    ]) {
      tones.note(hz, { type: 'triangle', dur: 0.24, gain, attack: 0.04, wet: 0.9 })
      if (long)
        tones.note(hz, { type: 'triangle', dur: 0.62, gain, attack: 0.05, after: 0.34, wet: 0.9 })
    }
    tones.noise({ dur: 0.5, gain: 0.05, attack: 0.05, from: 2400, to: 1900, q: 0.8 })
  }
  function strip(i, t) {
    const [p, q] = view.pair(i),
      fold = a['beam.kind'][i] === 1
    fresh = { i, t }
    for (const k of [0.1, 0.5, 0.9])
      air.sparks.burst(p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, {
        n: 5,
        speed: 90,
        life: 0.55,
        size: 3,
        colors: fold ? ['#fff6d8', '#ffd86d'] : ['#f06346', '#ffedc5'],
        kind: 'paper',
        gravity: 170,
      })
    tones.noise({ dur: 0.09, gain: 0.15, from: fold ? 1700 : 3600, to: 900, wet: 0.2 })
    tones.note(fold ? 330 : 520, {
      type: 'triangle',
      dur: 0.13,
      gain: 0.2,
      to: fold ? 440 : 780,
      after: 0.03,
      wet: 0.3,
    })
  }
  function frame(t, state) {
    const dt = Math.min(0.05, Math.max(0, t - last))
    last = t
    const l = view.layout,
      u = l.unit,
      now = get('status'),
      beams = get('beams'),
      tick = get('p2Tick')
    river.set(0.02)
    if (now === 0) {
      if (beams === count + 1 && status === 0) strip(beams - 1, t)
      else if (beams === count - 1 && status === 0)
        tones.noise({ dur: 0.13, gain: 0.12, from: 900, to: 2600, wet: 0.2 })
    }
    count = beams
    const moving = now === 1 && state.rolling
    rails.set(moving ? 0.05 : 0)
    if (status !== 1 && now === 1) {
      wet = new Set()
      torn = 0
      chug = 0
      if (moving) whistle(false)
    }
    if (now > 0 && tick < 2) wet = new Set()
    if (moving || (now > 1 && status === 1)) {
      const head = view.point(a.axle[0])
      chug += dt * get('speed') * 2.6
      if (chug > 1 && !get('failure')) {
        chug -= 1
        tones.noise({ dur: 0.1, gain: 0.1, from: 520, to: 180, q: 0.7, wet: 0.3 })
        air.sparks.burst(head[0] - 0.04 * u, head[1] - 0.74 * u, {
          n: 3,
          speed: 46,
          spread: 0.8,
          angle: -1.9,
          life: 1.2,
          size: 0.075 * u,
          colors: ['#fffbe8', '#e9eadf'],
          kind: 'puff',
          gravity: -26,
        })
      }
      creak -= dt
      if (get('strain') > 0.7 && creak <= 0 && !get('failure')) {
        creak = 0.2 + Math.random() * 0.2
        const k = get('strain')
        tones.note(120 + 90 * k, { type: 'sawtooth', dur: 0.11, gain: 0.045 * k, to: 90, wet: 0.4 })
      }
      const tear = get('firstBreak')
      if (tear && tick >= tear && torn !== tear) {
        torn = tear
        const k = get('breakJoint'),
          p = view.point(a['p2Link.a'][k]),
          q = view.point(a['p2Link.b'][k])
        air.sparks.burst((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, {
          n: 34,
          speed: 250,
          life: 1.1,
          size: 4.5,
          colors: paper,
          kind: 'paper',
          gravity: 330,
        })
        shake.add(0.6)
        tones.noise({ dur: 0.34, gain: 0.34, from: 2800, to: 500, q: 0.5 })
        tones.note(170, { type: 'square', dur: 0.12, gain: 0.1, to: 60 })
      }
    }
    // The water line is a line on the picture, so it is checked in pixels.
    if (now > 0 && l.water < l.h && (moving || status === 1)) {
      const wheels = [...a.axle].slice(0, get('cars') * 2)
      if (get('sent')) wheels.push(...[...a.returnAxle].slice(0, get('returnCars') * 2))
      for (const w of wheels) {
        const [x, y] = view.point(w)
        if (y < l.water || wet.has(w)) continue
        wet.add(w)
        air.sparks.burst(x, l.water, {
          n: 26,
          speed: 330,
          spread: 1.1,
          life: 1,
          size: 4.6,
          colors: ['#f4fffb', '#9fdcdc', '#d3f3ee'],
          gravity: 620,
          drag: 0.5,
        })
        air.sparks.burst(x, l.water, {
          n: 9,
          speed: 90,
          spread: 2.6,
          life: 0.9,
          size: 0.14 * u,
          colors: ['#e9fbf7'],
          kind: 'puff',
          gravity: 30,
        })
        shake.add(0.35)
        tones.noise({ dur: 0.6, gain: 0.24, from: 1500, to: 260, q: 0.4, wet: 0.8 })
        tones.note(110, { dur: 0.34, gain: 0.26, to: 44 })
      }
    }
    if (status === 1 && now === 3 && get('firstBreak') === 0) {
      whistle(true)
      const [x, y] = view.point(a.axle[0])
      air.sparks.burst(x, y - u * 0.6, {
        n: 30,
        speed: 300,
        life: 1.4,
        size: 5,
        colors: ['#ffd86d', '#f06346', '#fff6d8', '#69bfc1'],
        kind: 'paper',
        gravity: 260,
        spread: 2.6,
      })
    }
    status = now
    quiet = !air.sparks.alive && !shake.trauma
    shake.step(dt, t)
    air.frame(dt)
  }
  return {
    air,
    shake,
    frame,
    get quiet() {
      return quiet
    },
    // A new strip unrolls from its first pin.
    grow: (i, t) =>
      i !== fresh.i || get('status') ? 1 : ease.back(Math.min(1, (t - fresh.t) / 0.22)),
  }
}
