import { Shift } from './ledger.mjs'
import { ticketDesk } from './tickets.mjs'
import * as T from 'three'
import { world, carriage, colors, locate, linePath, passengers } from './models.mjs'

export default function make(app) {
  const { c, e, a, get, tr, $, extra } = app
  document.body.classList.add('rail')
  const renderer = new T.WebGLRenderer({
    canvas: c,
    antialias: true,
    alpha: false,
    powerPreference: 'low-power',
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 180)
  scene.background = new T.Color('#83bcac')
  const sky = new T.HemisphereLight('#fff8dc', '#dccac0', 1.64)
  const sun = new T.DirectionalLight('#fff5da', 2.2)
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
  const ground = new T.Mesh(
    new T.PlaneGeometry(200, 200),
    new T.MeshStandardMaterial({ color: '#78afa4' }),
  )
  ground.position.y = -1.52
  ground.rotation.x = -Math.PI * 0.5
  ground.receiveShadow = true
  scene.add(sky, sun, ground, world())
  const tags = app.labels(['Сосны', 'Липы', 'Маяк'], ['Pine', 'Lime', 'Light'])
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
    app.localize(() => {
      node.textContent = symbols[k] + ' ' + tags[k]
    })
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
    const mesh = new T.Mesh(linePath(i), new T.MeshBasicMaterial({ color: '#fff55c' }))
    scene.add(mesh)
    return mesh
  })
  const models = colors.map(col => [carriage(col, true), carriage(col)])
  const passenger = passengers()
  const crowd = new T.InstancedMesh(passenger.geometry, passenger.material, 54)
  crowd.frustumCulled = false
  crowd.castShadow = true
  scene.add(crowd)
  const coats = colors.map(c => new T.Color(c))
  const trains = Array.from({ length: 18 }, () => {
    const flag = badge('flag')
    return { flag, parts: [], col: -1 }
  })
  const steam = new T.InstancedMesh(
    new T.IcosahedronGeometry(0.2),
    new T.MeshBasicMaterial({ color: '#fff5dc', opacity: 0.8, transparent: true }),
    100,
  )
  steam.frustumCulled = false
  scene.add(steam)
  const tmp = new T.Object3D()
  let clock = 0,
    carry = 0,
    tempo = 1,
    fixed = false,
    prev = -1
  const score = badge('scoreboard')
  score.innerHTML =
    '<span id="services"></span><span id="people"></span><span id="fare"></span><em id="chances"></em>'
  const log = new Shift(app.vm)
  const desk = ticketDesk(app, log, { tags, symbols, adopt: refresh })
  const note = badge('instruction')
  const caption = document.createElement('span')
  note.append(caption)
  const status = badge('terminal')
  status.setAttribute('role', 'status')
  const dispatch = app.button(
    'dispatch',
    () => tr('Отправить', 'Dispatch'),
    () => {
      if (get('phase') !== 0) reset()
      log.command(8)
      sync()
    },
    'action',
  )
  const swapA = app.button('routeA', '', () => flip(0))
  const swapB = app.button('routeB', '', () => flip(1))
  const brake = app.button(
    'brake',
    () => tr('Тормоз', 'Brake'),
    () => {
      log.command(16)
      sync()
    },
  )
  const difficulty = app.select(
    'shift',
    [
      [0, () => tr('Утро', 'Morning')],
      [1, () => tr('Вечер', 'Rush hour')],
      [2, () => tr('Экспресс', 'Express')],
    ],
    reset,
  )
  app.localize(() => difficulty.setAttribute('aria-label', tr('Смена', 'Shift')))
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
  app.localize(() => speed.setAttribute('aria-label', tr('Скорость', 'Speed')))
  const hold = app.button('waitGroup', '', () => {
    log.command(4)
    sync()
  })
  function flip(i) {
    if (get('phase') < 0 || get('phase') > 1) return
    if (!log.command(1 << i))
      app.say(
        tr('Сначала поезд должен освободить стрелку.', 'Wait for the last carriage to clear.'),
        850,
      )
    sync()
  }
  function route(i, n, terminal) {
    const button = i ? swapB : swapA,
      lever = levers[i].node
    const name = i ? 'B' : 'A'
    const state = get(i ? 'east' : 'west')
    const locked = !!get(i ? 'busyB' : 'busyA')
    const path = i ? (state ? 2 : 1) : state ? 0 : 3
    const target = n >= 0 ? a['train.target'][n] : -1
    const needs = target < 0 || (i && target === 0) ? -1 : !i && target !== 0 ? 3 : target
    const label = v => (v < 0 ? '—' : v === 3 ? 'B' : symbols[v] + ' ' + tags[v])
    const destination = label(path)
    const request =
      needs < 0
        ? tr('Нет поезда', 'No service')
        : String(n + 1).padStart(2, '0') + ' · ' + label(needs)
    button.innerHTML =
      '<strong>' + name + ' → ' + destination + '</strong> <small>' + request + '</small>'
    button.classList.toggle('change', needs >= 0 && path !== needs)
    button.classList.toggle('ready', path === needs)
    const description = tr('Перевести стрелку ', 'Toggle switch ') + name
    button.setAttribute('aria-description', description)
    button.setAttribute('aria-pressed', String(!!state))
    button.title = locked
      ? tr('Стрелка занята поездом', 'Train on the points')
      : description + '. ' + tr('Следующий поезд ', 'Next train ') + request
    lever.classList.toggle('locked', locked && !terminal)
    lever.setAttribute('aria-pressed', String(!!state))
    lever.textContent =
      name + ' ' + (locked && !terminal ? '×' : path === 3 ? '→ B' : symbols[path])
    lever.setAttribute('aria-label', lever.textContent + ' · ' + description)
    lever.title = button.title
    button.disabled = lever.disabled = locked || terminal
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
      get('platform'),
      get('waiting'),
      get('connected'),
      get('departureHeld'),
      get('waitForAll'),
      get('queued'),
      nextA,
      nextB,
    ].join()
    if (tag === memo) return
    memo = tag
    fixed = false
    $('services').textContent = tr('Поезда ', 'Trains ') + get('delivered') + '/18'
    $('people').textContent = tr('Дома ', 'Home ') + get('home') + '/' + get('seats')
    $('fare').textContent = String(get('score')).padStart(4, '0') + ' ' + tr('очк.', 'pt')
    $('chances').textContent = '♥'.repeat(remaining) + '♡'.repeat(get('misses'))
    $('chances').setAttribute(
      'aria-label',
      tr('До конца смены ошибок ', 'Mistakes left ') + remaining,
    )
    dispatch.hidden = phase === 1
    dispatch.textContent = phase === 0 ? tr('Отправить', 'Dispatch') : tr('Ещё смена', 'New shift')
    brake.hidden = phase !== 1
    brake.disabled = phase !== 1 || get('rescue') === 0 || get('braking') > 0
    brake.textContent = tr('Тормоз', 'Brake') + ' ×' + get('rescue')
    route(0, nextA, terminal)
    route(1, nextB, terminal)
    hold.disabled = terminal
    hold.textContent = get('waitForAll')
      ? tr('✓ Ждать всех', '✓ Wait for all')
      : tr('По графику', 'On time')
    hold.title = tr(
      'Ждать пересадку или уходить по расписанию',
      'Wait for transfers or leave on schedule',
    )
    hold.setAttribute('aria-pressed', String(!!get('waitForAll')))
    spots.forEach(
      (s, i) => (s.visible = i < 2 ? i === (get('west') ? 0 : 1) : i === (get('east') ? 3 : 2)),
    )
    note.hidden = terminal
    status.hidden = !terminal
    if (terminal) {
      const summary =
        phase === 2
          ? tr('Смена завершена', 'Shift complete')
          : tr('Три ошибки', 'Three wrong turns')
      const missed = get('lost') + get('waiting')
      const detail =
        phase === 2 && missed
          ? tr('Не добрались домой ', 'Did not get home ') + missed
          : phase === 2
            ? tr('Все добрались домой', 'Everyone made it home')
            : tr('Измени маршрут до стрелки.', 'Set the route before the points.')
      status.innerHTML =
        '<b>' +
        summary +
        '</b><span>' +
        detail +
        '</span><span>' +
        tr('Пересадки ', 'Connections ') +
        get('connected') +
        ' / ' +
        get('transfers') +
        ' · ' +
        get('score') +
        ' ' +
        tr('очков', 'points') +
        '</span>'
    } else if (!phase) {
      caption.textContent = tr(
        'Сверху на кнопке маршрут, снизу — запрос поезда. Настрой A и отправь первый поезд.',
        'The top line sets the route. Below it is the next train’s request. Set A, then dispatch.',
      )
    } else {
      const queued = get('queued')
      const waiting = get('waiting')
      const lead =
        get('braking') > 0
          ? tr('Торможение', 'Slow motion')
          : get('departureHeld')
            ? tr('Ждём пересадку', 'Holding for transfer')
            : queued
              ? tr('В очереди ', 'Queued ') + queued
              : tr('На платформе ', 'On platform ') + waiting
      caption.textContent =
        lead + ' · ' + tr('Пересели ', 'Connected ') + get('connected') + '/' + get('transfers')
    }
    const host = terminal ? status : note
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
    sync()
    for (let i = 0; i < 18; i++) {
      const type = a['train.target'][i],
        m = trains[i]
      if (m.col === type) continue
      m.parts.forEach(p => scene.remove(p))
      m.col = type
      m.flag.textContent = String(i + 1).padStart(2, '0') + ' ' + symbols[type]
      m.flag.style.setProperty('--tone', colors[type])
      m.parts = [0, 1, 1].map(n => {
        const p = models[type][n].clone()
        scene.add(p)
        return p
      })
    }
  }
  function resize() {
    renderer.setPixelRatio(app.ratio)
    renderer.setSize(app.px, app.py, false)
    const phone = app.phone,
      r = app.px / app.py
    const clear = phone ? Math.max(1, app.py - 120) : app.py
    const width = phone ? Math.max(22.8, (37 * app.px) / clear) : Math.max(37, 23.5 * r)
    camera.position.set(...(phone ? [23, 55, 1.6] : [8, 38, 33]))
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
  const projected = new T.Vector3()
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
    if (get('phase') !== 1 || desk.active) return
    carry += dt * tempo
    while (carry >= 1 / 60) {
      if (!log.step()) break
      clock += 1 / 60
      carry -= 1 / 60
    }
    const k = get('last')
    if (k !== prev) {
      prev = k
      if (get('phase') === 1) {
        const correct = a['train.path'][k] === a['train.target'][k]
        app.say(
          correct
            ? '+' +
                get('award') +
                ' · ' +
                tags[a['train.target'][k]] +
                ' · ' +
                get('lastGroup') +
                tr(' чел.', ' riders')
            : tr('Ошибка маршрута', 'Wrong station'),
          850,
        )
      }
    }
    sync()
  }
  function draw(t) {
    if (fixed && get('phase') !== 1) return
    desk.update()
    let at = 0
    for (let i = 0; i < get('seats'); i++) {
      if (a['ticket.status'][i] !== 1) continue
      const wait = Math.max(0, a['ticket.ready'][i] - get('elapsed'))
      const x = -12.48 + (at % 11) * 0.305,
        z = -0.13 + Math.floor(at / 11) * 0.26
      tmp.position.set(x, 0.26 + 0.018 * Math.sin(clock * 10 + i), z + Math.min(0.52, wait * 0.165))
      tmp.scale.setScalar(0.91)
      tmp.rotation.y = wait > 0 ? -Math.PI / 2 : Math.PI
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
  reset()
  resize()
  return {
    language() {
      memo = ''
      sync()
    },
    draw,
    update,
    resize,
    reset,
    pause(on) {
      app.bar.inert = on
      extra.inert = on
    },
    key(code, ev) {
      if (code === 'KeyA') flip(0)
      if (code === 'KeyB') flip(1)
      if (code === 'Space') brake.click()
      if (code === 'KeyL') desk.open()
      if (code === 'KeyH') hold.click()
      if (code === 'Enter' && get('phase') !== 1 && !ev?.target?.closest('button')) dispatch.click()
    },
  }
}
