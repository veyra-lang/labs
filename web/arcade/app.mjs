import { readArena } from '#arcade-map'
import { machine, options, allArenas } from './runtime.mjs'
import { renderer } from './view.mjs'
import { roomMotion } from './motion.mjs'
import { controls } from './controls.mjs'
import { hud } from './hud.mjs'
import { home, modal } from './menu.mjs'
import { connect, roomCode } from './network.mjs'
import { effects } from './audio.mjs'
import { orders } from './orders.mjs'
import { orderBook, ringTick } from './order-book.mjs'
import { nightPlan, dailyMarks, finishNight } from './dusk.mjs'
import { dailyWaves } from './shifts.mjs'
const $ = id => document.getElementById(id)
const root = $('ui'),
  overlay = $('overlay'),
  canvas = $('viewport'),
  sound = effects()
const qp = new URLSearchParams(location.search)
const localKey = 'veyra.fizz.1'
function random() {
  return (crypto.getRandomValues(new Uint32Array(1))[0] % 2147483639) + 1
}
function integer(v, a, b, fallback) {
  return Number.isInteger(v) && v >= a && v <= b ? v : fallback
}
function cached() {
  try {
    return JSON.parse(localStorage.getItem(localKey)) ?? {}
  } catch {
    return {}
  }
}
async function main() {
  const memory = cached(),
    saved = memory?.settings ?? {}
  const number = (field, min, max, base) =>
    integer(qp.has(field) ? Number(qp.get(field)) : saved[field], min, max, base)
  // Earlier versions stored even the old implicit defaults. Migrate those
  // once, keeping explicit URL settings, unlocked items and expert matches.
  const returning = saved.controlsVersion === 2
  const o = {
    controlsVersion: 2,
    mode: number('mode', 0, 7, 0),
    // A previous bonus selection must not override a shared arena or mode.
    boss: qp.has('mode') || qp.has('map') ? +(qp.get('boss') === '1') : number('boss', 0, 1, 0),
    map: number('map', 0, 6, 0),
    skin: number('skin', 0, 9, 0),
    gun: number('gun', 0, 5, 0),
    level: !returning && !qp.has('level') && saved.level === 1 ? 0 : number('level', 0, 2, 0),
    seconds: number('seconds', 60, 480, 150),
    count: !returning && !qp.has('count') && saved.count === 8 ? 6 : number('count', 2, 12, 6),
    team: number('team', -1, 1, -1),
    quality: number('quality', 0, 2, 1),
    sensitivity: number('sensitivity', 20, 200, 100),
    sound: !!(saved.sound ?? true),
    touch: !!number('touch', 0, 1, +(saved.touch ?? matchMedia('(pointer:coarse)').matches)),
    reduced: !!(saved.reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches),
    steady: saved.steady !== false,
    transport: (qp.get('kind') ?? saved.transport) === 'lan' ? 'lan' : 'tabs',
  }
  if (o.boss) o.mode = 5
  const bytes = Uint8Array.from(atob(__RIOT__), c => c.charCodeAt(0)),
    program = new WebAssembly.Module(bytes)
  const vm = machine(program),
    { a, s, e } = vm
  const arena = await allArenas(readArena)
  await Promise.all(
    ['14px Pixel', '16px Display', '800 14px Body'].map(f => document.fonts.load(f)),
  )
  const view = renderer(canvas, vm, arena)
  const motion = roomMotion(vm)
  const c = {
    o,
    vm,
    view,
    me: 0,
    phase: 'loading',
    panel: '',
    covers: {},
    net: null,
    netInfo: null,
    code: '',
    ping: 0,
  }
  for (let i = 0; i < a.progress.length; i++)
    a.progress[i] = integer(memory?.progress?.[i], 0, 1e8, 0)
  if (!e.openSkin(o.skin)) o.skin = 0
  const pad = controls(canvas, c, action)
  function tickets() {
    if (!c.book) {
      let storage
      try {
        storage = window.localStorage
      } catch {}
      c.book = orderBook(program, storage)
    }
    return c.book
  }
  c.input = pad.input
  let timer,
    guide,
    activeMap = -1,
    netRound = -1,
    seq = 0,
    stamp = 0,
    frameTime = 0,
    acc = 0,
    lastSent = -Infinity,
    lastKeys = -1,
    lastGun = -1,
    lastForward = 0,
    lastSide = 0,
    events = 0,
    spin = 0,
    drag = null,
    spinGoal = 0,
    coverRun = 0
  const write = () => {
    try {
      localStorage.setItem(localKey, JSON.stringify({ settings: o, progress: [...a.progress] }))
    } catch {}
  }
  const notify = (x, ms = 2700) => {
    clearTimeout(timer)
    $('toast').textContent = x
    timer = setTimeout(() => {
      $('toast').textContent = ''
    }, ms)
  }
  function configure() {
    const map = o.map === 6 ? e.randomMap(random()) : o.map
    return options({ ...o, map, seed: random() })
  }
  function setPhase(name) {
    globalThis.veyraPassport?.show(name !== 'play' && name !== 'loading')
    c.phase = name
    document.body.dataset.phase = name
  }
  function showPanel(name) {
    c.panel = name
    document.body.dataset.panel = name
    overlay.innerHTML = name ? modal(c, name) : ''
    if (name === 'source') {
      $('notices').textContent = $('licenses').textContent
      $('sample').textContent = o.boss ? __BOTTLE_EXAMPLE__ : __SPAWN_EXAMPLE__
    }
    if (name) pad.clear()
    if (name === 'orders')
      overlay
        .querySelector('[data-act="preview-' + c.preview + '"]')
        ?.focus({ preventScroll: true })
    if (name === 'map') covers()
  }
  function redraw() {
    if (c.phase === 'menu') root.innerHTML = home(c)
    else if (c.phase === 'play') guide = hud(root, c)
    if (c.panel) showPanel(c.panel)
  }
  function camera() {
    return { skin: o.skin, gun: o.gun, spin, reduced: o.reduced }
  }
  async function setWorld() {
    const gen = ++coverRun
    await view.rebuild()
    activeMap = s.area
    if (gen !== coverRun) return false
    return true
  }
  async function lobby() {
    clearTimeout(timer)
    $('toast').textContent = ''
    setPhase('loading')
    showPanel('')
    pad.clear()
    pad.release()
    guide = null
    seq = stamp = events = acc = 0
    c.net?.close()
    c.net = c.netInfo = null
    c.session = null
    c.night = null
    c.code = ''
    netRound = -1
    motion.reset()
    c.ping = 0
    c.me = 0
    vm.start(options({ ...o, map: o.map === 6 ? 0 : o.map, seed: 42 }), arena)
    root.innerHTML = ''
    view.style(o.quality)
    await setWorld()
    spin = spinGoal = 0
    setPhase('menu')
    redraw()
    view.draw(performance.now(), camera())
  }
  async function covers() {
    const id = ++coverRun
    if (c.covers[0]) return
    const off = document.createElement('canvas')
    off.width = 400
    off.height = 225
    off.style.cssText =
      'position:fixed;left:-480px;top:-280px;width:400px;height:225px;pointer-events:none'
    document.body.append(off)
    const source = machine(program),
      camera = renderer(off, source, arena)
    try {
      for (let n of [5, 4, 0, 1, 2, 3]) {
        source.start(options({ ...o, boss: 0, map: n }), arena)
        await camera.rebuild()
        camera.draw(1000, { clear: true, reduced: true, skin: 0, gun: 0 })
        const url = off.toDataURL('image/webp', 0.88)
        c.covers[n] = url
        const el = overlay.querySelector('[data-img="' + n + '"]')
        if (el) {
          const img = new Image()
          img.alt = ''
          img.src = url
          el.replaceChildren(img)
        }
        await new Promise(resolve => requestAnimationFrame(resolve))
      }
    } finally {
      camera.destroy()
      off.remove()
    }
  }
  function align() {
    const p = a.player
    pad.clear()
    pad.input.yaw = p.yaw[c.me]
    pad.input.pitch = p.pitch[c.me]
    stamp = p.sport[c.me]
  }
  async function go(network = false, id = 0, watch = false) {
    if (
      id &&
      (c.net || !orders[id - 1] || id > tickets().unlocked() || (watch && !c.book.wins[id - 1]))
    )
      return
    setPhase('loading')
    showPanel('')
    pad.clear()
    c.session = null
    if (id) {
      c.me = 0
      c.session = c.book.start(vm, id, o.skin, o.gun, watch)
    } else if (!network) {
      vm.start(configure(), arena)
      c.me = 0
      e.seat(0, true, o.skin, o.gun)
    }
    if (!watch && (!network || c.netInfo?.owner)) pad.request()
    seq = 0
    events = s.sequence
    acc = 0
    lastSent = -Infinity
    lastKeys = -1
    root.innerHTML = ''
    if (!(await setWorld())) return
    align()
    setPhase('play')
    guide = hud(root, c)
    frameTime = performance.now()
    guide.update(frameTime)
    canvas.focus({ preventScroll: true })
  }
  // After dark. A daily run ends when its last wave is cleared.
  async function goNight(plan) {
    setPhase('loading')
    showPanel('')
    pad.clear()
    c.session = null
    c.me = 0
    c.met = null
    c.night = plan
    if (plan.mode === 'daily') plan.marks ??= dailyMarks(vm, plan)
    plan.waves = dailyWaves
    plan.lit = 0
    plan.rest = 0
    e.startNight(plan.map, plan.seed, 1, o.skin, o.gun)
    pad.request()
    seq = acc = 0
    events = s.sequence
    root.innerHTML = ''
    if (!(await setWorld())) return
    align()
    setPhase('play')
    guide = hud(root, c)
    frameTime = performance.now()
    guide.update(frameTime)
    canvas.focus({ preventScroll: true })
  }
  function nightStep(dt) {
    const plan = c.night
    if (s.nightPhase !== 1 || c.panel) return
    plan.rest += dt
    if (plan.rest < 1.3) return
    plan.rest = 0
    if (s.glowing === 3) globalThis.veyraPassport?.report('feat', { id: 'fullglow' })
    if (s.night === 6) globalThis.veyraPassport?.report('feat', { id: 'sixwaves' })
    if (plan.mode === 'daily' && s.night >= dailyWaves) {
      end(true)
      return
    }
    showPanel('syrup')
    pad.release()
  }
  function end(won = false) {
    if (c.night) {
      e.settle(0)
      c.night.result = finishNight(vm, c.night)
      Object.assign(c.night.result, { won, lit: c.night.lit / Math.max(1, s.clock) })
      write()
      setPhase('result')
      showPanel('result')
      pad.release()
      return
    }
    if (c.session) {
      if (!c.session.watch && s.result === 0) {
        try {
          c.session.result = c.book.check(c.session)
        } catch {
          c.session.error = true
        }
      }
    } else e.settle(c.me)
    const order = c.session
    if (!order?.watch)
      globalThis.veyraPassport?.report(
        (order ? s.result === 0 : e.won(c.me)) ? 'won' : 'lost',
        order ? { mode: 'order', level: order.card.id, stars: e.orderStars() } : { mode: 'match' },
      )
    write()
    setPhase('result')
    showPanel('result')
    pad.release()
  }
  function pause() {
    if (c.phase !== 'play') return
    showPanel('pause')
    pad.release()
  }
  function gear() {
    return { skin: o.skin, gun: o.gun, team: o.team }
  }
  function enter(create) {
    const code = create ? roomCode() : ($('roomInput')?.value ?? '').trim().toUpperCase()
    if (!/^[A-Z2-9]{6}$/.test(code)) {
      notify('Enter the six-character room code.')
      return
    }
    if (c.net) return
    c.code = code
    netRound = -1
    notify('Connecting…', 6000)
    const config = configure()
    c.net = connect({
      kind: o.transport,
      code,
      create,
      config,
      gear: gear(),
      program,
      arena,
      receive(message) {
        if (message instanceof Uint8Array) {
          if (c.netInfo && vm.apply(message, netRound)) motion.snapshot(performance.now())
          return
        }
        if (message.type === 'pong') {
          c.ping = performance.now() - message.at
          return
        }
        if (message.type !== 'state') return
        clearTimeout(timer)
        $('toast').textContent = ''
        const start = message.live && (!c.netInfo?.live || message.round !== netRound)
        if (!c.netInfo || netRound !== message.round) {
          motion.reset()
          vm.start(message.config, arena)
        }
        netRound = message.round
        c.netInfo = message
        c.me = message.me
        if (start) {
          go(true).catch(error)
          return
        }
        if (!message.live) showPanel('rooms')
        else if (c.phase === 'result') showPanel('result')
      },
      disconnect(reason) {
        const messages = {
          server: 'Open the page served by Fizz Riot, or choose tabs.',
          missing: 'No active room with this code.',
          version: 'Both players need the same game build.',
          full: 'Room is full.',
        }
        lobby().then(() => {
          showPanel('rooms')
          notify(messages[reason] ?? 'The host ended the room.')
        })
      },
    })
  }
  function closePanel() {
    if (c.panel === 'syrup') return
    if (c.phase === 'result') {
      if (c.session && c.panel === 'orders') showPanel('result')
      return
    }
    if (c.panel === 'rooms' && c.net) {
      lobby()
      return
    }
    if (c.phase === 'play' && !['pause', 'board'].includes(c.panel)) {
      showPanel('pause')
      return
    }
    if (c.phase === 'play') {
      showPanel('')
      if (!c.session?.watch) pad.request()
      canvas.focus({ preventScroll: true })
      return
    }
    showPanel('')
  }
  function action(name) {
    if (!name || c.phase === 'loading') return
    sound.enable(o.sound)
    if (!c.panel || name !== 'board') sound.tap()
    if (!c.net && name === 'orders') {
      const b = tickets()
      c.preview = c.session?.card.id ?? b.unlocked()
      showPanel('orders')
      return
    }
    if (!c.net && /^(page|preview|order|review)-[0-9]+$/.test(name)) {
      const [kind, raw] = name.split('-'),
        n = Number(raw)
      if (kind === 'order' || kind === 'review') {
        if (orders[n - 1]) go(false, n, kind === 'review').catch(error)
        return
      }
      if (!c.book || c.panel !== 'orders') return
      const id = kind === 'page' ? n * 10 + 1 : n
      if (orders[id - 1]) {
        c.preview = id
        showPanel('orders')
        if (kind === 'page')
          overlay.querySelector('[data-act="page-' + n + '"]')?.focus({ preventScroll: true })
      }
      return
    }
    if (name === 'encore') {
      if (s.mode !== 5 || s.result !== 0 || e.bottler()) return
      if (c.net) {
        if (c.netInfo?.owner) {
          pad.request()
          c.net.send({ type: 'start', boss: 1 })
        }
      } else {
        o.mode = 5
        o.boss = 1
        go().catch(error)
      }
      return
    }
    if (name === 'night' || name === 'nightly') {
      if (c.net) return
      goNight(nightPlan(name === 'night' ? 'rush' : 'daily', { map: o.map })).catch(error)
      return
    }
    if (/^syrup-[0-2]$/.test(name)) {
      if (c.panel !== 'syrup' || !e.takeSyrup(+name.at(-1))) return
      showPanel('')
      pad.request()
      canvas.focus({ preventScroll: true })
      return
    }
    if (name === 'restart' && c.night) {
      const { mode, day, map } = c.night
      goNight(nightPlan(mode, { day, map })).catch(error)
      return
    }
    if (name === 'play' || name === 'restart') {
      go(false, c.session?.card.id ?? 0).catch(error)
      return
    }
    if (name === 'pause') {
      pause()
      return
    }
    if (name === 'resume' || name === 'close') {
      closePanel()
      return
    }
    if (name === 'leave') {
      lobby()
      return
    }
    if (name === 'join' || name === 'createRoom') {
      enter(name === 'createRoom')
      return
    }
    if (name === 'launch') {
      pad.request()
      c.net?.send({ type: 'start' })
      return
    }
    if (name === 'copy') {
      const u = new URL(location.href)
      u.search = ''
      u.hash = ''
      u.searchParams.set('kind', o.transport)
      u.searchParams.set('room', c.code)
      const value = location.protocol === 'file:' ? c.code : u.href
      if (!navigator.clipboard) {
        notify(c.code)
        return
      }
      navigator.clipboard
        .writeText(value)
        .then(() => notify('Invite copied'))
        .catch(() => notify(c.code))
      return
    }
    if (name === 'download') {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([__VEYRA_CODE__], { type: 'text/plain;charset=utf-8' }))
      a.download = 'fizz-riot.vey'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1200)
      return
    }
    if (name === 'full') {
      const p = document.fullscreenElement
        ? document.exitFullscreen?.()
        : document.documentElement.requestFullscreen?.()
      p?.catch(() => notify('Fullscreen unavailable'))
      return
    }
    if (
      ['map', 'mode', 'rooms', 'records', 'settings', 'heroes', 'how', 'source', 'board'].includes(
        name,
      )
    ) {
      if (name === 'board' && c.panel === 'board') {
        closePanel()
        return
      }
      if (c.phase === 'play' && name === 'board' && o.touch) pad.release()
      showPanel(name)
      return
    }
    const index = name.indexOf('-'),
      key = index < 0 ? name : name.slice(0, index),
      raw = name.slice(index + 1),
      n = Number(raw)
    if (key === 'rule' || key === 'bottler') {
      const changed = o.boss !== +(key === 'bottler')
      o.boss = +(key === 'bottler')
      if (o.boss) {
        o.mode = 5
        write()
        lobby()
        return
      }
      o.mode = n
      showPanel('')
      if (changed) {
        write()
        lobby()
        return
      }
    } else if (key === 'area') {
      o.boss = 0
      o.map = n
      write()
      lobby()
      return
    } else if (key === 'transport') o.transport = raw
    else if (key === 'prevSkin' || key === 'nextSkin' || key === 'skin') {
      let chosen = n
      if (key !== 'skin') {
        chosen = o.skin
        do {
          chosen = (chosen + (key === 'nextSkin' ? 1 : 9)) % 10
        } while (!e.openSkin(chosen))
      }
      if (!e.openSkin(chosen)) {
        notify('Unlock at level ' + e.required(chosen))
        return
      }
      o.skin = chosen
      spin = -0.3
      spinGoal = 0
    } else if (['gun', 'level', 'count', 'seconds', 'team', 'quality'].includes(key)) {
      o[key] = n
      if (key === 'quality') view.style(n)
    } else if (['sound', 'touch', 'reduced', 'steady'].includes(key)) {
      o[key] = index < 0 ? !o[key] : !!n
      if (key === 'sound') sound.enable(o.sound)
    }
    write()
    redraw()
  }
  document.addEventListener('click', ev => {
    const button = ev.target.closest('[data-act]')
    if (button) action(button.dataset.act)
    else if (ev.target.classList.contains('shade')) action('close')
  })
  document.addEventListener('input', ev => {
    if (ev.target.id === 'sensitivity') {
      o.sensitivity = Number(ev.target.value)
      write()
    }
  })
  document.addEventListener('keydown', ev => {
    if (ev.code === 'Enter' && ev.target.id === 'roomInput') action('join')
    if (c.panel === 'syrup' && /^(Digit|Numpad)[123]$/.test(ev.code))
      action('syrup-' + (ev.code.at(-1) - 1))
  })
  document.addEventListener('pointerdown', ev => {
    if (
      c.phase === 'menu' &&
      (!c.panel || c.panel === 'heroes') &&
      !ev.target.closest('button,input,.panel')
    )
      drag = { id: ev.pointerId, x: ev.clientX }
  })
  document.addEventListener('pointermove', ev => {
    if (drag?.id === ev.pointerId) {
      spinGoal += (ev.clientX - drag.x) * 0.012
      drag.x = ev.clientX
    }
  })
  window.addEventListener('pointerup', () => {
    drag = null
  })
  window.addEventListener('pagehide', () => c.net?.close())
  function frame(now) {
    const dt = Math.min(0.12, Math.max(0, (now - frameTime) / 1000))
    frameTime = now
    if (c.phase === 'menu') {
      spin += (spinGoal - spin) * (1 - Math.exp(-dt * 13))
      view.draw(now, camera())
    } else if (c.phase === 'play') {
      const me = c.me
      if (stamp !== a.player.sport[me]) align()
      let input = pad.sample(dt)
      if (c.session?.watch) input = c.session.last ?? input
      if (c.net) {
        // Send a new button edge promptly, even if it falls between
        // regular samples. Bound the total below the room's rate limit.
        const edge =
          input.keys !== lastKeys ||
          input.gun !== lastGun ||
          Math.abs(input.forward - lastForward) > 0.45 ||
          Math.abs(input.side - lastSide) > 0.45
        if (now - lastSent >= (edge ? 8 : 15.5)) {
          lastKeys = input.keys
          lastGun = input.gun
          lastForward = input.forward
          lastSide = input.side
          c.net.send(vm.packet(++seq, input))
          lastSent = now
        }
      } else if (c.session) {
        if (!c.panel) {
          acc += dt
          while (acc >= 1 / 60 && s.result === -2) {
            if (c.session.watch) {
              input = c.session.tape.next()
              c.session.last = input
              c.input.yaw = input.yaw
              c.input.pitch = input.pitch
            } else c.session.tape.append(input)
            ringTick(vm, input)
            acc -= 1 / 60
          }
        }
      } else if (!c.panel || c.panel === 'board') {
        e.command(
          me,
          ++seq,
          input.forward,
          input.side,
          input.yaw,
          input.pitch,
          input.keys,
          input.gun,
        )
        acc += dt
        while (acc >= 1 / 60) {
          e.tick()
          acc -= 1 / 60
          if (c.night) c.night.lit += s.glowing
        }
        if (c.night) nightStep(dt)
      }
      events = Math.max(events, s.sequence - a.event.id.length)
      while (events < s.sequence) {
        const i = ++events % a.event.id.length
        view.effect(i, me, o.reduced)
        guide.event(i)
        sound.event(a.event, i, me, a.player.chain[me])
      }
      view.draw(now, {
        me,
        input,
        reduced: o.reduced,
        motion: c.net ? motion.sample(now, me, input) : null,
      })
      guide.update(now)
      if (s.result !== -2 && c.phase === 'play') end()
    }
    if (c.panel === 'settings') {
      const size = $('renderSize')
      if (size) {
        const label = view.dimensions.join(' × ')
        if (size.textContent !== label) size.textContent = label
      }
    }
    requestAnimationFrame(frame)
  }
  await lobby()
  if (__RIOT_INSPECT__) window.riot = { c, vm, view, action, go, canvas }
  requestAnimationFrame(frame)
  if (qp.get('campaign') === '1' && !qp.has('room')) await go(false, tickets().unlocked())
  else if (qp.has('rush') || qp.has('daily'))
    await goNight(
      nightPlan(qp.has('daily') ? 'daily' : 'rush', {
        day: Number(qp.get('day')),
        seed: Number(qp.get('seed')),
        map: qp.has('map') ? o.map : -1,
      }),
    )
  else if (qp.get('play') === '1') await go()
  else if (qp.has('room')) {
    showPanel('rooms')
    $('roomInput').value = qp
      .get('room')
      .toUpperCase()
      .replace(/[^A-Z2-9]/g, '')
      .slice(0, 6)
  }
}
function error(err) {
  console.error(err)
  root.innerHTML =
    '<div class="shade"><div class="panel"><div class="panelBody"><h2>Fizz Riot</h2><p>WebGL 2 and WebAssembly are required. Reload the page with graphics acceleration enabled.</p></div></div></div>'
}
main().catch(error)
