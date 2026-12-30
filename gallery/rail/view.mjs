import { enterCampaign } from '../campaign-map.mjs'
import { nightMail } from './campaign.mjs'
import { Shift } from './ledger.mjs'
import { ticketDesk } from './tickets.mjs'
import { worksDesk } from './planner.mjs'
import * as R from '../../packages/engine/render/index.mjs'
import { cloudSea, hours, railAir } from './sky.mjs'
import { nightExpress } from './night.mjs'
import { Shake, chase } from '../juice.mjs'
import { tones } from '../tones.mjs'
import { world, carriage, colors, locate, linePath, passengers, cableway } from './models.mjs'

export default function make(app) {
  const express = nightExpress(app)
  if (!express && enterCampaign(app)) return nightMail(app)
  const { c, e, a, get, $, extra } = app
  document.body.classList.add('rail')
  const renderer = new R.Renderer({
    canvas: c,
    antialias: true,
    alpha: false,
    powerPreference: 'low-power',
  })
  renderer.shadowMap.enabled = true
  const scene = new R.Scene(),
    camera = new R.Orthographic(-1, 1, 1, -1, 0.1, 180)
  scene.background = new R.RGB('#83bcac')
  const sky = new R.Hemisphere('#fff8dc', '#dccac0', 1.64)
  const sun = new R.Sun('#fff5da', 2.2)
  sun.position.set(-11, 24, 7)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, {
    left: -22,
    right: 22,
    bottom: -19,
    top: 19,
    near: 0.2,
    far: 65,
  })
  sun.shadow.bias = -0.0002
  sun.shadow.normalBias = 0.025
  const ground = new R.Mesh(R.plane(400, 400), new R.Flat({ color: '#8fd0cf' }))
  ground.position.y = -16
  ground.rotation.x = -Math.PI * 0.5
  scene.add(sky, sun, ground, world())
  const clouds = cloudSea(scene)
  const tags = ['Pine', 'Lime', 'Light']
  const symbols = ['●', '◆', '▲']
  let memo = ''
  function badge(cls, tag = 'div') {
    const el = document.createElement(tag)
    el.className = cls
    extra.append(el)
    return el
  }
  const station = [
    [4.64, -7.65],
    [13.46, -5.13],
    [12.35, 7.7],
  ].map(([x, z], k) => {
    const node = badge('station')

    node.textContent = symbols[k] + ' ' + tags[k]

    node.style.setProperty('--tone', colors[k])
    return { x, z, node }
  })
  const levers = [
    [-6, -1],
    [3, 1.6],
  ].map(([x, z], i) => {
    const node = badge('lever', 'button')
    node.id = 'points' + i
    node.onclick = () => {
      node.blur()
      flip(i)
    }
    return { x, z, node }
  })
  const spots = [0, 1, 2, 3].map(i => {
    const mesh = new R.Mesh(linePath(i), new R.Flat({ color: '#fff55c' }))
    scene.add(mesh)
    return mesh
  })
  // The fourth set hides a destination in the fog.
  const plain = '#93a1ab'
  const models = [...colors, plain].map(col => [carriage(col, true), carriage(col)])
  const passenger = passengers()
  const crowd = new R.Instances(passenger.geometry, passenger.material, 18 * 14)
  crowd.frustumCulled = false
  crowd.castShadow = true
  scene.add(crowd)
  const coats = colors.map(c => new R.RGB(c))
  const trains = Array.from({ length: 18 }, () => {
    const flag = badge('flag')
    return { flag, parts: [], col: -1 }
  })
  const steam = new R.Instances(
    R.icosahedron(0.2),
    new R.Flat({ color: '#fff5dc', opacity: 0.8, transparent: true }),
    100,
  )
  steam.frustumCulled = false
  scene.add(steam)
  const tmp = new R.Node()
  let home = [8, 38, 33]
  let clock = 0,
    carry = 0,
    tempo = 1,
    fixed = false,
    prev = -1
  const score = badge('scoreboard')
  score.innerHTML =
    '<span id="services"></span><span id="people"></span><span id="fare"></span><em id="chances"></em>'
  const log = express ?? new Shift(app.vm)
  const idle = { button: document.createElement('span'), active: false }
  const desk = express
    ? { ...idle, update() {} }
    : ticketDesk(app, log, { tags, symbols, adopt: refresh })
  const planner = express
    ? { ...idle, refresh() {} }
    : worksDesk(app, log, {
        tags,
        symbols,
        change() {
          updateTrains()
          memo = ''
          sync()
        },
        begin() {
          difficulty.value = '3'
          reset()
        },
      })
  let links
  const note = badge('instruction')
  const caption = document.createElement('span')
  note.append(caption)
  const status = badge('terminal')
  status.setAttribute('role', 'status')
  const dispatch = app.button(
    'dispatch',
    'Dispatch',
    () => {
      if (get('phase') !== 0) reset()
      log.command(8)
      sync()
    },
    'action',
  )
  const swapA = app.button('routeA', '', () => flip(0))
  const swapB = app.button('routeB', '', () => flip(1))
  const brake = app.button('brake', 'Brake', () => {
    log.command(16)
    sync()
  })
  const difficulty = app.select(
    'shift',
    [
      [0, () => 'Morning'],
      [1, () => 'Rush hour'],
      [2, () => 'Express'],
      [3, () => 'Sky lifts'],
      [4, () => 'Crosswind'],
    ],
    () => {
      reset()
      if (log.night) planner.open()
    },
  )
  difficulty.setAttribute('aria-label', 'Shift')

  difficulty.hidden = !!express
  const speed = app.select(
    'pace',
    [
      [1, '1×'],
      [1.75, '1.75×'],
      [3, '3×'],
      [0.6, '0.6×'],
    ],
    v => (tempo = Number(v)),
  )
  speed.setAttribute('aria-label', 'Speed')
  // Medals compare runs at one speed.
  speed.hidden = !!express

  const hold = app.button('waitGroup', '', () => {
    log.command(4)
    sync()
  })
  function flip(i) {
    if (get('phase') < 0 || get('phase') > 1) return
    if (log.command(1 << i)) {
      tones.note(i ? 330 : 262, { type: 'square', dur: 0.05, gain: 0.1, wet: 0.3 })
      tones.note(i ? 494 : 392, { type: 'triangle', dur: 0.12, gain: 0.16, after: 0.05 })
      const { x, z } = levers[i],
        at = screen(x, 0.4, z)
      air.sparks.burst(at.x, at.y, { n: 9, speed: 130, colors: ['#fff3b0', '#ffce54'], size: 3 })
    } else {
      app.say('Wait for the last carriage to clear.', 850)
      tones.play('no')
    }
    sync()
  }
  function route(i, n, terminal) {
    const button = i ? swapB : swapA,
      lever = levers[i].node
    const name = i ? 'B' : 'A'
    const state = get(i ? 'east' : 'west')
    const locked = !!get(i ? 'busyB' : 'busyA')
    const path = i ? (state ? 2 : 1) : state ? 0 : 3
    const hidden = veiled(n)
    const target = e.routeTo(n)
    const needs = target < 0 || (i && target === 0) ? -1 : !i && target !== 0 ? 3 : target
    const label = v => (v < 0 ? '—' : v === 3 ? 'B' : symbols[v] + ' ' + tags[v])
    const destination = label(path)
    const request = hidden
      ? 'Sign in the fog'
      : needs < 0
        ? 'No service'
        : String(n + 1).padStart(2, '0') + ' · ' + label(needs)
    button.innerHTML =
      '<strong>' + name + ' → ' + destination + '</strong> <small>' + request + '</small>'
    button.classList.toggle('change', !hidden && needs >= 0 && path !== needs)
    button.classList.toggle('ready', !hidden && path === needs)
    const description = 'Toggle switch ' + name
    button.setAttribute('aria-description', description)
    button.setAttribute('aria-pressed', String(!!state))
    button.title = locked ? 'Train on the points' : description + '. Next train ' + request
    lever.classList.toggle('locked', locked && !terminal)
    lever.setAttribute('aria-pressed', String(!!state))
    lever.textContent =
      name + ' ' + (locked && !terminal ? '×' : path === 3 ? '→ B' : symbols[path])
    lever.setAttribute('aria-label', lever.textContent + ' · ' + description)
    lever.title = button.title
    button.disabled = lever.disabled = locked || terminal
    const blocked = get('signal') === i + 1
    button.classList.toggle('blocked', blocked)
    lever.classList.toggle('blocked', blocked)
  }
  function sync() {
    const phase = get('phase'),
      remaining = 3 - get('misses')
    const terminal = phase === 2 || phase === -1
    const nextA = e.nextTrain(0),
      nextB = e.nextTrain(1)
    const tag = [
      phase,
      get('west'),
      get('east'),
      remaining,
      get('score'),
      get('rescue'),
      get('braking') > 0,
      get('busyA'),
      get('busyB'),
      app.phone,
      get('level'),
      get('signal'),
      get('walking'),
      get('airborne'),
      get('lifted'),
      get('stranded'),
      get('revised'),
      log.night ? Math.floor(get('elapsed')) : 0,
      get('platform'),
      get('waiting'),
      get('connected'),
      get('departureHeld'),
      get('waitForAll'),
      get('queued'),
      nextA,
      nextB,
      veiled(nextA),
    ].join()
    if (tag === memo) return
    memo = tag
    fixed = false
    const closed = e.activeClosure()
    for (const [k, { node }] of station.entries()) {
      node.classList.toggle('works', k === closed)
      node.textContent = (k === closed ? '×' : symbols[k]) + ' ' + tags[k]
      node.setAttribute(
        'aria-label',
        tags[k] + (k === closed ? ' closed to this train' : ' station'),
      )
    }
    $('services').textContent = 'Trains ' + get('delivered') + '/18'
    $('people').textContent = 'Home ' + get('home') + '/' + get('seats')
    $('fare').textContent = String(get('score')).padStart(4, '0') + ' pt'
    if (express) {
      $('services').textContent = 'Hour ' + get('nightHour') + (express.daily ? ' / 4' : '')
      $('people').textContent = 'Trains home ' + get('nightHome')
      dispatch.textContent = 'Dispatch'
      hold.hidden = true
    }
    $('chances').textContent = '♥'.repeat(remaining) + '♡'.repeat(get('misses'))
    $('chances').setAttribute('aria-label', 'Mistakes left ' + remaining)
    dispatch.hidden = phase === 1
    dispatch.textContent = phase === 0 ? 'Dispatch' : 'New shift'
    brake.hidden = phase !== 1
    brake.disabled = phase !== 1 || get('rescue') === 0 || get('braking') > 0
    brake.textContent = 'Brake ×' + get('rescue')
    route(0, nextA, terminal)
    route(1, nextB, terminal)
    hold.disabled = terminal
    hold.textContent = get('waitForAll') ? '✓ Wait for all' : 'On time'
    hold.title = 'Wait for transfers or leave on schedule'
    hold.setAttribute('aria-pressed', String(!!get('waitForAll')))
    spots.forEach(
      (s, i) => (s.visible = i < 2 ? i === (get('west') ? 0 : 1) : i === (get('east') ? 3 : 2)),
    )
    note.hidden = terminal
    status.hidden = !terminal || !!express
    if (terminal && express) {
      dispatch.hidden = true
    } else if (terminal) {
      const summary = phase === 2 ? 'Shift complete' : 'Three wrong turns'
      const missed = get('lost') + get('waiting')
      const detail =
        phase === 2 && missed
          ? 'Did not get home ' + missed
          : phase === 2
            ? 'Everyone made it home'
            : 'Set the route before the points.'
      status.innerHTML =
        '<b>' +
        summary +
        '</b><span>' +
        detail +
        '</span><span>Connections ' +
        get('connected') +
        ' / ' +
        get('transfers') +
        ' · ' +
        get('score') +
        ' points</span>' +
        (log.night
          ? '<span>By lift ' + get('lifted') + ' · Missed lift ' + get('stranded') + '</span>'
          : '')
    } else if (!phase) {
      caption.textContent = log.night
        ? 'Plan the lifts, then follow the lower line at each switch.'
        : 'Match each switch to the train on its lower line. Set A, then dispatch.'
    } else {
      const queued = get('queued')
      const waiting = get('waiting')
      const lead =
        get('braking') > 0
          ? 'Slow motion'
          : get('departureHeld')
            ? 'Holding for transfer'
            : queued
              ? 'Queued ' + queued
              : 'On platform ' + waiting
      if (express) {
        caption.textContent =
          get('braking') > 0
            ? 'Slow motion'
            : get('nightCombo') > 1
              ? 'Combo × ' + get('nightCombo')
              : 'Set the points for the next train.'
        return
      }
      const held = get('signal')
      const disruption = closed < 0 ? '' : tags[closed] + ' closed'
      caption.textContent = held
        ? disruption + ' · Change ' + (held === 1 ? 'A' : 'B') + ' to resume.'
        : log.night
          ? Math.floor(get('elapsed')) +
            's · ' +
            (disruption || lead) +
            ' · ' +
            (get('airborne')
              ? 'Aloft ' + get('airborne')
              : get('walking')
                ? 'At lifts ' + get('walking')
                : 'By lift ' + get('lifted'))
          : lead + ' · Connected ' + get('connected') + '/' + get('transfers')
      note.classList.toggle('held', !!held)
      if (held) $('message').hidden = true
    }
    if (terminal || !phase) note.classList.remove('held')
    const host = terminal ? status : note
    planner.refresh(terminal)
    if (planner.button.parentNode !== host) host.append(planner.button)
    if (desk.button.parentNode !== host) host.append(desk.button)
    desk.update()
  }
  function reset() {
    log.reset(+difficulty.value)
    refresh()
  }
  function refresh() {
    difficulty.value = String(log.get('level'))
    prev = log.get('last')
    clock = log.ticks / 60
    carry = 0
    memo = ''
    if (log.night && !links) links = cableway(scene, log)
    const wind = get('level') === 4
    const hour = !express
      ? wind
        ? 'mist'
        : log.night
          ? 'dusk'
          : 'day'
      : express.twist === 1
        ? 'mist'
        : ['dusk', 'night', 'night', 'dawn', 'day'][(get('nightHour') - 1) % 5]
    const [skyTone, sunTone, power, sea, cloud, dark] = hours[hour]
    sky.color.set(skyTone)
    sky.intensity = 1.64 - dark * 0.86
    sun.color.set(sunTone)
    sun.intensity = power
    sun.position.set(log.night ? -17 : -11, log.night ? 20 : 24, log.night ? 11 : 7)
    ground.material.color.set(sea)
    clouds.paint.color.set(cloud)
    air.set(dark, express?.twist === 1 ? 1 : 0)
    $('area').style.background = sea
    sync()
    updateTrains()
  }
  function updateTrains() {
    for (let i = 0; i < 18; i++) {
      const type = veiled(i) ? 3 : e.routeTo(i),
        m = trains[i]
      if (m.col === type) continue
      m.parts.forEach(p => scene.remove(p))
      m.col = type
      m.flag.textContent =
        String(i + 1).padStart(2, '0') +
        ' ' +
        (symbols[type] ?? '?') +
        (express?.mail(i) ? ' ✉' : '') +
        (express?.fast(i) ? ' »' : '')
      m.flag.style.setProperty('--tone', colors[type] ?? plain)
      m.flag.classList.toggle('mail', !!express?.mail(i))
      m.parts = [0, 1, 1].map(n => {
        const p = models[type][n].clone()
        scene.add(p)
        return p
      })
    }
  }
  // A sign is hidden until the train leaves the interchange.
  function veiled(i) {
    return (
      !!express?.fog &&
      i >= 0 &&
      !a['train.done'][i] &&
      !(a['train.called'][i] && !a['train.stopped'][i])
    )
  }
  function resize() {
    renderer.setPixelRatio(app.ratio)
    renderer.setSize(app.px, app.py, false)
    const phone = app.phone,
      r = app.px / app.py
    const clear = phone ? Math.max(1, app.py - 120) : app.py
    const width = phone ? Math.max(22.8, (37 * app.px) / clear) : Math.max(37, 23.5 * r)
    home = phone ? [23, 55, 1.6] : [8, 38, 33]
    camera.position.set(...home)
    camera.lookAt(0, 0, 0)
    Object.assign(camera, {
      left: -width / 2,
      right: width / 2,
      top: width / (2 * r),
      bottom: -width / (2 * r),
    })
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    fixedLabels.length = 0
    for (const { node, x, z } of station) place(node, x, 2.4, z, false)
    for (const { node, x, z } of levers) place(node, x, 0.6, z, true)
    fixed = false
    sync()
  }
  const projected = new R.Vec3()
  function screen(x, y, z) {
    projected.set(x, y, z).project(camera)
    return { x: ((projected.x + 1) * app.px) / 2, y: ((1 - projected.y) * app.py) / 2 }
  }
  const shake = new Shake(0.5)
  const eye = { x: 0, y: 0, z: 0 }
  const air = railAir(app, screen)
  // Steam engines are heard as a low bed that follows the traffic.
  const chug = tones.bed('rail', { hz: 300, rate: 0.6 })
  const fixedLabels = [],
    occupied = []
  function place(node, x, y, z, lever) {
    projected.set(x, y, z).project(camera)
    const px = ((projected.x + 1) * app.px) / 2,
      py = ((1 - projected.y) * app.py) / 2
    node.style.left = px + 'px'
    node.style.top = py + 'px'
    // Keep room for the longest route label as a switch changes state.
    const compact = app.px <= 850
    const radius = compact ? 33 : 47
    fixedLabels.push(
      lever
        ? { left: px - radius, right: px + radius, top: py - 7, bottom: py + (compact ? 36 : 43) }
        : { left: px - radius, right: px + radius, top: py - (compact ? 27 : 31), bottom: py + 6 },
    )
  }
  // Project train numbers just once per frame. When an engine passes a
  // switch, move its flag to a clear slot without reading the DOM layout.
  function trainLabel(node, x, z) {
    projected.set(x, 1.79, z).project(camera)
    const compact = app.px <= 850
    const rx = compact ? 21 : 28,
      ry = compact ? 12 : 15
    const px = ((projected.x + 1) * app.px) / 2,
      py = ((1 - projected.y) * app.py) / 2 - ry * 0.75
    let best = null,
      penalty = Infinity
    for (const [dx, dy] of slots) {
      const X = px + dx * rx,
        Y = py + dy * ry
      const box = { left: X - rx, right: X + rx, top: Y - ry, bottom: Y + ry }
      if (box.left < 0 || box.right > app.px || box.top < 0 || box.bottom > app.py) continue
      let overlap = 0
      for (const other of occupied) {
        const w = Math.min(other.right, box.right) - Math.max(other.left, box.left)
        const h = Math.min(other.bottom, box.bottom) - Math.max(other.top, box.top)
        if (w > 0 && h > 0) overlap += w * h
      }
      if (overlap < penalty) {
        penalty = overlap
        best = { X, Y, box }
      }
      if (overlap === 0) break
    }
    if (!best) return
    node.style.left = best.X + 'px'
    node.style.top = best.Y + 'px'
    occupied.push(best.box)
  }
  const slots = [
    [0, 0],
    [0, -1.2],
    [-1.2, -1],
    [1.2, -1],
    [0, -2.2],
    [-2.2, 0],
    [2.2, 0],
    [-2.2, -1.5],
    [2.2, -1.5],
    [0, 2.1],
    [-3, 0],
    [3, 0],
    [0, -3.3],
  ]
  function update(dt) {
    if (get('phase') !== 1 || desk.active || planner.active) return
    const revised = !!get('revised')
    carry += dt * tempo
    while (carry >= 1 / 60) {
      if (!log.step()) {
        carry = 0
        break
      }
      clock += 1 / 60
      carry -= 1 / 60
      if (!revised && get('revised')) {
        planner.open()
        carry = 0
        break
      }
    }
    const k = get('last')
    if (express?.fog) updateTrains()
    if (k !== prev) {
      prev = k
      arrive(k)
      if (get('phase') === 1) {
        const correct = a['train.path'][k] === e.routeTo(k)
        if (!log.night || app.px > 480)
          app.say(
            correct
              ? '+' +
                  get('award') +
                  ' · ' +
                  tags[e.routeTo(k)] +
                  ' · ' +
                  get('lastGroup') +
                  ' riders'
              : 'Wrong station',
            850,
          )
      }
    }
    if (express && get('phase') !== 1) express.end(refresh)
    sync()
  }
  function arrive(k) {
    const path = a['train.path'][k],
      town = e.routeTo(k)
    const { x, z } = station[path] ?? station[0]
    const at = screen(x, 1.6, z)
    if (path === town) {
      const combo = express ? get('nightCombo') : get('streak')
      const points = get('award') + (express ? get('nightBonus') : 0)
      air.floats.add(at.x, at.y - 26, '+' + points, '#fff6d8', app.phone ? 20 : 26)
      if (combo > 1)
        air.floats.add(at.x, at.y + 6, 'Combo × ' + combo, '#ffe980', app.phone ? 14 : 17)
      air.sparks.burst(at.x, at.y, {
        n: 26,
        speed: 250,
        spread: 2.4,
        gravity: 420,
        size: 5,
        life: 1.3,
        kind: 'paper',
        colors: [colors[path], '#fff6d8', '#ffe980'],
      })
      tones.chain(Math.min(9, combo + 1), { root: 62 })
      tones.chain(Math.min(11, combo + 3), { root: 62, after: 0.09 })
    } else {
      shake.add(0.9)
      air.hurt()
      air.floats.add(at.x, at.y - 20, 'Wrong station', '#ffc1b4', app.phone ? 17 : 22)
      tones.play('hurt')
    }
  }
  const heads = []
  function draw(t, dt = 0) {
    shake.step(dt, t)
    clouds.step(t)
    heads.length = 0
    let moving = 0
    for (let i = 0; i < 18; i++) {
      if (a['train.done'][i] || !a['train.active'][i]) continue
      const [x, z, turn] = locate(a['train.path'][i], a['train.s'][i])
      heads.push({ x, z, turn, color: '#fff0b4' })
      if (!a['train.stopped'][i]) moving++
    }
    if (get('phase') !== 1) moving = 0
    chug.set(moving ? 0.035 + 0.018 * moving : 0, 240 + 60 * Math.abs(Math.sin(t * 9)))
    const sway = Math.sin(t * 0.21) * 0.35
    eye.x = chase(eye.x, sway, 2, dt)
    camera.position.set(home[0] + eye.x + shake.x, home[1] + shake.y, home[2] + eye.x * 0.4)
    camera.updateMatrixWorld()
    air.frame(t, dt, heads)
    desk.update()
    links?.step()
    let at = 0,
      hub = 0
    const waiting = [0, 0, 0]
    for (let i = 0; i < get('seats'); i++) {
      const state = a['ticket.status'][i]
      if (state === 4 || state === 6) {
        const bay = a['lift.bay'][a['passage.route'][i]]
        links.pedestrian(i, waiting[bay]++, tmp)
      } else if (state === 1) {
        const wait = Math.max(0, a['ticket.ready'][i] - get('elapsed'))
        const x = -12.48 + (hub % 11) * 0.305,
          z = -0.13 + Math.floor(hub / 11) * 0.26
        tmp.position.set(
          x,
          0.26 + 0.018 * Math.sin(clock * 10 + i),
          z + Math.min(0.52, wait * 0.165),
        )
        tmp.rotation.y = wait > 0 ? -Math.PI / 2 : Math.PI
        hub++
      } else continue
      tmp.scale.setScalar(0.91)
      tmp.updateMatrix()
      crowd.setMatrixAt(at, tmp.matrix)
      crowd.setColorAt(at, coats[a['ticket.destination'][i]])
      at++
    }
    crowd.count = at
    crowd.instanceMatrix.needsUpdate = true
    if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true
    let n = 0
    occupied.length = 0
    occupied.push(...fixedLabels)
    for (const [i, { parts, flag }] of trains.entries()) {
      const hide = !!a['train.done'][i] || !a['train.active'][i]
      const s = a['train.s'][i],
        path = a['train.path'][i]
      flag.hidden = hide
      for (const [j, obj] of parts.entries()) {
        const dist = s - j * 1.14
        obj.visible = !hide && dist >= 0
        if (!obj.visible) continue
        const [x, z, r] = locate(path, dist)
        obj.position.set(x, 0, z)
        obj.rotation.y = r
        if (j === 0) {
          trainLabel(flag, x, z)
          for (let k = 0; k < 6; k++) {
            const l = (t * 1.08 + k / 6) % 1
            tmp.position.set(x - 0.98 * l, 1.22 + l * 1.15, z + 0.16 * Math.sin(i + l * 7))
            tmp.scale.setScalar(0.52 + Math.sin(l * Math.PI) * 0.82 - l * 0.48)
            tmp.updateMatrix()
            if (n < 100) steam.setMatrixAt(n++, tmp.matrix)
          }
        }
      }
    }
    steam.count = n
    steam.instanceMatrix.needsUpdate = true
    renderer.render(scene, camera)
    fixed = true
  }
  app.restartNight = reset
  reset()
  resize()
  return {
    draw,
    update,
    resize,
    reset,
    result() {
      if (express) return null
      const phase = get('phase')
      return phase === 2 ? ['won', { mode: 'shift' }] : phase === -1 ? ['lost'] : null
    },
    pause(on) {
      app.bar.inert = on
      extra.inert = on
    },
    key(code, ev) {
      if (ev?.target?.closest('button') && code === 'Space') {
        ev.target.click()
        return
      }
      if (code === 'KeyP' && !planner.button.hidden) planner.button.click()
      if (code === 'KeyA') flip(0)
      if (code === 'KeyB') flip(1)
      if (code === 'Space') brake.click()
      if (code === 'KeyL') desk.open()
      if (code === 'KeyH') hold.click()
      if (code === 'Enter' && get('phase') !== 1 && !ev?.target?.closest('button')) dispatch.click()
    },
  }
}
