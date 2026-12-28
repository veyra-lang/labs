import { readArena } from '#arcade-map'
import { machine, options, allArenas } from './runtime.mjs'
import { renderer } from './view.mjs'
import { controls } from './controls.mjs'
import { hud } from './hud.mjs'
import { home, modal } from './menu.mjs'
import { connect, roomCode } from './network.mjs'
import { effects } from './audio.mjs'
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
  const bytes = Uint8Array.from(atob(__RIOT__), c => c.charCodeAt(0)),
    program = new WebAssembly.Module(bytes)
  const vm = machine(program),
    { a, s, e } = vm
  const arena = await allArenas(readArena)
  await Promise.all(
    ['14px Pixel', '16px Display', '800 14px Body'].map(f => document.fonts.load(f)),
  )
  const view = renderer(canvas, vm, arena)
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
  c.input = pad.input
  let timer,
    guide,
    activeMap = -1,
    netRound = -1,
    seq = 0,
    stamp = 0,
    frameTime = 0,
    acc = 0,
    lastSent = 0,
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
    c.phase = name
    document.body.dataset.phase = name
  }
  function showPanel(name) {
    c.panel = name
    document.body.dataset.panel = name
    overlay.innerHTML = name ? modal(c, name) : ''
    if (name === 'source') {
      $('notices').textContent = $('licenses').textContent
      $('sample').textContent = __SPAWN_EXAMPLE__
    }
    if (name) pad.clear()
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
    c.code = ''
    netRound = -1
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
        source.start(options({ ...o, map: n }), arena)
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
  async function go(network = false) {
    setPhase('loading')
    showPanel('')
    pad.clear()
    if (!network) {
      vm.start(configure(), arena)
      c.me = 0
      e.seat(0, true, o.skin, o.gun)
    }
    if (!network || c.netInfo?.owner) pad.request()
    seq = 0
    events = s.sequence
    acc = 0
    lastSent = 0
    root.innerHTML = ''
    if (!(await setWorld())) return
    align()
    setPhase('play')
    guide = hud(root, c)
    frameTime = performance.now()
    guide.update(frameTime)
    canvas.focus({ preventScroll: true })
  }
  function end() {
    e.settle(c.me)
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
          if (c.netInfo) vm.apply(message, netRound)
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
        if (!c.netInfo || netRound !== message.round) vm.start(message.config, arena)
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
    if (c.phase === 'result') return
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
      pad.request()
      canvas.focus({ preventScroll: true })
      return
    }
    showPanel('')
  }
  function action(name) {
    if (!name || c.phase === 'loading') return
    sound.enable(o.sound)
    if (!c.panel || name !== 'board') sound.tap()
    if (name === 'play' || name === 'restart') {
      go().catch(error)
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
    if (name === 'copyTask') {
      const field = $('requestText')
      const select = () => {
        if (!field.isConnected) return
        const range = document.createRange()
        range.selectNodeContents(field)
        const selection = window.getSelection()
        selection.removeAllRanges()
        selection.addRange(range)
        notify('Select Copy to keep the prompt')
      }
      if (!navigator.clipboard) select()
      else
        navigator.clipboard
          .writeText(field.textContent)
          .then(() => notify('Prompt copied'))
          .catch(select)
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
    if (key === 'rule') {
      o.mode = n
      showPanel('')
    } else if (key === 'area') {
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
      const input = pad.sample(dt)
      if (c.net) {
        if (now - lastSent >= 24) {
          c.net.send(vm.packet(++seq, input))
          lastSent = now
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
        }
      }
      events = Math.max(events, s.sequence - a.event.id.length)
      while (events < s.sequence) {
        const i = ++events % a.event.id.length
        view.effect(i, me, o.reduced)
        guide.event(i)
        sound.event(a.event, i, me)
      }
      view.draw(now, { me, input, reduced: o.reduced })
      guide.update(now)
      if (s.result !== -2) end()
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
  if (qp.get('play') === '1') await go()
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
