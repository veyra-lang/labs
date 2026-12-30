import { campaign } from '../fable-campaign.mjs'
import { currentBook } from './currents.mjs'
import { descent } from './descent.mjs'
import { migration } from './migration.mjs'
import { ocean } from './ocean.mjs'
import { clamp, surface, saveCanvas } from '../paint.mjs'

export default function make(app) {
  const { extra, get, e, c, a, $, keys } = app
  document.body.classList.add('deep')
  const water = ocean(app)
  const night = descent(app, water)
  if (night) return night
  const title = 'Below the Blue'
  const names = ['Moon veil', 'Coral bell', 'Phantom', 'Light wave']
  const palette = ['#66effc', '#ff946e', '#cca7ff', '#f9de8d']
  const files = ['moon', 'coral', 'phantom', 'light-wave']
  let photos = [],
    drag = null,
    last = '',
    holdAt = null
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  extra.innerHTML = `
    <div class="scope"></div>
    <div id="expedition"><strong></strong><div id="filmMeter"></div><div id="photoLog" role="status"></div></div>
    <div id="contact"></div><div id="flash"></div>
    <button id="sighting"></button>
    <div id="findings"><div class="exposure"><span></span><i></i></div><div class="deepGuide"></div></div>
  `
  const hint = extra.querySelector('.deepGuide')
  const badges = names.map((name, i) => {
    const b = document.createElement('button')
    b.style.setProperty('--ink', palette[i])
    b.innerHTML = '<i></i><span></span><b>—</b>'
    b.disabled = true
    b.id = 'subject' + i

    b.querySelector('span').textContent = names[i]
    b.setAttribute('aria-label', names[i] + ' · Save shot')
    if (photos[i]) b.title = 'Download photograph'

    b.onclick = () => photos[i] && saveCanvas(photos[i], 'below-' + files[i])
    $('contact').append(b)
    return b
  })

  $('expedition').querySelector('strong').textContent = title

  const focus = extra.querySelector('.exposure'),
    gauge = focus.querySelector('i')
  const sight = $('sighting')
  const shutter = app.button('shoot', 'Shutter', snap, 'action')
  const lamp = app.button('lamp', '', light)
  const pulse = app.button('strobe', 'Pulse', (_, ev) => {
    if (!ev.detail) send(0.1)
  })
  const zoom = app.range('lens', 'Lens', 1, 3, 1, 0.05, setZoom, v => Number(v).toFixed(2) + '×')
  const save = app.button('contactsheet', 'Save album', album)
  const voyage = migration(app, water)
  app.hint('Drag to frame. A short pulse starts a wave.')
  function target() {
    if (get('lamp')) return !a['album.best'][0] ? 0 : !a['album.best'][1] ? 1 : -1
    return get('dark') > 0.81 && (!a['album.best'][2] || !a['album.best'][3]) ? 2 : -1
  }
  function reframe() {
    e.step(0, app.w / app.h, water.focal)
    sync()
  }
  sight.onclick = () => {
    e.pan(e.bearing(target()))
    sight.blur()
    reframe()
  }
  function album() {
    const g = surface(1880, 770)
    g.fillStyle = '#06131f'
    g.fillRect(0, 0, 1880, 770)
    g.textBaseline = 'middle'
    g.fillStyle = '#f6faf8'
    g.font = '700 42px Title'
    g.fillText(title, 48, 80)
    g.font = '500 23px Plex'
    g.fillStyle = '#86bac8'
    g.textAlign = 'right'
    g.fillText('VEYRA  /  FIELD LOG   ' + get('score') + ' / 300', 1828, 80)
    g.textAlign = 'left'
    for (let i = 0; i < 4; i++) {
      const x = 48 + i * 450
      g.fillStyle = '#193546'
      g.fillRect(x, 154, 432, 432)
      if (photos[i]) g.drawImage(photos[i], x, 154, 432, 432)
      g.font = '700 24px Title'
      g.fillStyle = palette[i]
      g.fillText(names[i], x, 639)
      g.font = '500 21px Plex'
      g.fillStyle = '#b8d7e5'
      const value = a['album.best'][i] || '—'
      g.fillText(i === 3 ? 'Glowing bells ' + value : value + ' / 100', x, 691)
    }
    saveCanvas(g.canvas, 'below-the-blue')
  }
  function record(slot, score) {
    water.draw()
    const { width: w, height: h } = c
    const g = surface(1080, 1080)
    if (slot === 3) {
      // A chain can span the viewfinder. Keep the entire exposure.
      const fit = 1080 / Math.max(w, h)
      g.fillStyle = '#020913'
      g.fillRect(0, 0, 1080, 1080)
      g.drawImage(c, (1080 - w * fit) / 2, (1080 - h * fit) / 2, w * fit, h * fit)
    } else {
      const k = get('selected'),
        size = Math.min(w, h)
      const x = clamp(((1 + a['bell.u'][k]) * w) / 2 - size / 2, 0, w - size)
      const y = clamp(((1 - a['bell.v'][k]) * h) / 2 - size * 0.39, 0, h - size)
      g.drawImage(c, x, y, size, size, 0, 0, 1080, 1080)
    }
    photos[slot] = g.canvas
    const b = badges[slot],
      chip = surface(104, 104)
    chip.drawImage(g.canvas, 0, 0, 104, 104)
    b.disabled = false
    b.firstChild.replaceChildren(chip.canvas)
    b.lastChild.textContent = slot === 3 ? '×' + score : score
    b.title = 'Download photograph'
  }
  let status = () => ''
  function log(read) {
    status = typeof read === 'function' ? read : () => read
    $('photoLog').textContent = status()
  }
  function snap() {
    const score = e.shoot()
    if (score === -3) return
    if (score < 0) {
      log(() =>
        score === -4
          ? 'Wait for the bells to return.'
          : score === -2
            ? 'Hold still and wait for 55.'
            : 'No subject in frame.',
      )
      sync()
      return
    }
    const saved = get('saved'),
      event = get('illuminated') >= 2 && !get('lamp')
    if (saved >= 0) record(saved, score)
    if (!reduced) $('flash').animate([{ opacity: 0.16 }, { opacity: 0 }], { duration: 280 })
    if (saved === 3) log(() => 'Wave · in frame ' + score)
    else if (saved >= 0) log(() => names[saved] + ' · ' + score + ' / 100  (+' + get('gain') + ')')
    else log(() => 'Best shot kept · ' + (event ? '×' : '') + score)
    sync()
  }
  function light() {
    e.switchLight()
    log('')
    reframe()
  }
  function setZoom(z) {
    const value = clamp(z, 1, 3)
    zoom.update(value)
    e.lens(value)
    reframe()
  }
  function send(duration) {
    const result = e.strobe(duration)
    log(() =>
      result === -1
        ? 'Switch the lamp off first.'
        : result === -2
          ? 'Find the Phantom.'
          : result === -3
            ? 'The bells scattered.'
            : 'Light spreading…',
    )
    holdAt = null
    pulse.classList.remove('held')
    reframe()
  }

  pulse.title = 'A short pulse starts a wave. A long one scatters the bells.'

  pulse.onpointerdown = ev => {
    if (ev.button !== 0 || holdAt != null) return
    pulse.setPointerCapture(ev.pointerId)
    holdAt = performance.now()
    pulse.classList.add('held')
  }
  pulse.onpointerup = () => {
    if (holdAt != null) send((performance.now() - holdAt) / 1000)
  }
  pulse.onlostpointercapture = pulse.onpointercancel = () => {
    holdAt = null
    pulse.classList.remove('held')
  }
  pulse.oncontextmenu = ev => ev.preventDefault()
  function reset() {
    if (voyage.active()) voyage.exit()
    e.init()
    photos = []
    drag = null
    holdAt = null
    pulse.classList.remove('held')
    badges.forEach(b => {
      b.disabled = true
      b.lastChild.textContent = '—'
      b.firstChild.replaceChildren()
    })
    last = ''
    log('')
    setZoom(1)
  }
  function sync() {
    const on = get('lamp'),
      quality = Math.round(100 * get('quality')),
      idx = get('selected')
    const phase = get('dark') > 0.81,
      found = get('found'),
      ready = !!get('complete')
    const kind = target(),
      turn = e.bearing(kind),
      count = get('illuminated')
    const wave = get('wave') >= 0,
      scatter = Math.ceil(get('scattering'))
    const linked = !on && count >= 2
    const signature = [
      quality,
      idx,
      on,
      phase,
      found,
      get('score'),
      get('cooldown') > 0,
      get('shots'),
      kind,
      turn,
      count,
      wave,
      scatter,
      ready,
    ].join()
    if (signature === last) return
    last = signature
    lamp.setAttribute('aria-pressed', String(!!on))
    lamp.textContent = on ? 'Lamp on' : 'Lamp off'
    save.disabled = !found && !a['album.best'][3]
    shutter.disabled = !!get('cooldown') || !!scatter
    pulse.disabled = !!scatter
    sight.hidden = !turn || !!scatter || linked
    if (turn) sight.textContent = ['', '→', '↑', '←', '↓'][turn] + ' ' + names[kind]
    $('filmMeter').textContent = found + ' / 3  ·  ' + get('score') + ' / 300'
    focus.querySelector('span').textContent = linked
      ? 'Wave ×' + count
      : (idx < 0 ? '——' : names[a['bell.species'][idx]]) + '   ' + quality
    gauge.style.setProperty('--level', (linked ? 100 : quality) + '%')
    focus.classList.toggle('sharp', linked || quality >= 55)
    hint.classList.toggle('complete', ready)
    hint.textContent = scatter
      ? 'A long pulse startled the bells. They return in ' + scatter + ' s.'
      : ready
        ? 'Expedition complete. Save all four shots.'
        : linked
          ? 'Two or more bells are glowing. Take the shot!'
          : !on && !phase
            ? 'Let your eyes adjust…'
            : !on && !a['album.best'][2]
              ? 'Frame the violet Phantom.'
              : found === 3 && on
                ? 'Turn the lamp off for a wave shot.'
                : found === 3 && wave
                  ? 'Fit several bells in the frame. Zoom out.'
                  : found === 3
                    ? 'Tap Pulse briefly. Capture two glowing bells together.'
                    : !on
                      ? 'Turn the lamp on for daylight species.'
                      : !a['album.best'][0]
                        ? 'Tap a bell or drag. Each shot needs 55 points.'
                        : !a['album.best'][1]
                          ? 'Follow the arrow to Coral bell. Shoot at 55 or more.'
                          : 'Turn the lamp off to reveal the Phantom.'
  }
  function update(dt) {
    if (voyage.active()) return voyage.update(dt)
    if (!drag)
      e.aim(
        (keys.has('ArrowRight') - keys.has('ArrowLeft')) * dt * 0.55,
        (keys.has('ArrowUp') - keys.has('ArrowDown')) * dt * 0.43,
      )
    e.step(dt, app.w / app.h, water.focal)
    sync()
  }
  reset()
  const player = {
    draw: water.draw,
    update,
    resize: water.resize,
    reset,
    press(p) {
      if (voyage.active()) return voyage.press(p)
      drag = { ...p, startX: p.x, startY: p.y }
    },
    release(p) {
      if (voyage.active()) return voyage.release(p)
      if (!drag || drag.id !== p.id) return
      if (Math.hypot(p.x - drag.startX, p.y - drag.startY) * app.scale < 6) {
        const scale = 2 / app.h / water.focal
        e.aim((p.x - app.w / 2) * scale, (app.h / 2 - p.y) * scale)
      }
      drag = null
    },
    move(p) {
      if (voyage.active()) return voyage.move(p)
      if (!drag || p.id !== drag.id) return
      e.aim(((drag.x - p.x) * 2) / app.h / water.focal, ((p.y - drag.y) * 2) / app.h / water.focal)
      drag = { ...drag, x: p.x, y: p.y }
    },
    pause(on) {
      voyage.pause()
      extra.inert = on
      app.bar.inert = on
      drag = null
      holdAt = null
      pulse.classList.remove('held')
    },
    wheel(p, dy) {
      if (voyage.active()) return
      setZoom(get('zoom') * Math.exp(-dy * 0.0011))
    },
    key(k) {
      if (voyage.active()) return voyage.key(k)
      if (k === 'Space') snap()
      if (k === 'KeyL') light()
      if (k === 'KeyF') send(0.1)
      if (k === 'Equal') setZoom(get('zoom') + 0.2)
      if (k === 'Minus') setZoom(get('zoom') - 0.2)
    },
  }

  player.result = () => (get('complete') ? ['won'] : null)
  return campaign(
    app,
    player,
    currentBook(app, {
      start: n => voyage.crossing(n),
      leave: () => voyage.exit(),
      outcome: () => e.rescueMedal(),
    }),
  )
}
