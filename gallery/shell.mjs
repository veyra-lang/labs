import { listing } from './source.mjs'
import { instantiate } from '../src/index.mjs'
import { icon } from '../game/icons.mjs'
import { download } from './paint.mjs'
import { mountPassport } from './passport-view.mjs'
import { games } from './passport-book.mjs'
import { passport } from './passport.mjs'
import { tones } from './tones.mjs'

const $ = id => document.getElementById(id)
const search = new URLSearchParams(location.search)
const fixed = search.has('capture')
const el = (tag, host, text, cls = '') => {
  const n = document.createElement(tag)
  n.className = cls
  if (text != null) n.textContent = text
  host.append(n)
  return n
}
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const desc = {
  restart: 'Reset',
  study: 'Why Veyra',
  pause: 'Pause',
  full: 'Full screen',
  code: 'Source',
}
function glyph(id, g, withText = false) {
  const btn = $(id),
    txt = desc[id]
  btn.innerHTML = icon(g) + (withText ? '<span>' + txt + '</span>' : '')
  btn.title = txt
  btn.setAttribute('aria-label', txt)
}

export async function boot({ meta, source, bytes, create, proof }) {
  function bind(node, label) {
    if (label != null) node.textContent = typeof label === 'function' ? label() : label
    return node
  }
  const vm = instantiate(bytes),
    c = $('canvas'),
    box = $('area'),
    bar = $('tools')
  const g = meta.gl ? null : c.getContext('2d', { alpha: false })
  const e = vm.exports,
    a = vm.arrays
  const keys = new Set()
  let messageTimer = 0,
    mode = 'live',
    before = 'live',
    last = 0,
    now = 0,
    activity = 0,
    ended = false,
    scene
  const app = {
    $,
    meta,
    c,
    g,
    e,
    a,
    vm,
    bar,
    extra: $('extra'),
    keys,
    get: name => e[name].value,
    time: 0,
    w: 1,
    h: 1,
    phone: false,
    scale: 1,
    button(id, text, onclick, cls = '') {
      const b = bind(el('button', bar, null, cls), text)
      b.id = id
      b.onclick = ev => {
        b.blur()
        onclick(b, ev)
      }
      return b
    },
    range(id, text, min, max, value, step, change, format = v => String(v)) {
      const l = el('label', bar, null, 'range')
      bind(el('span', l), text)
      const input = el('input', l),
        out = el('output', l)
      Object.assign(input, { type: 'range', id, min, max, step, value })
      const refresh = () => (out.textContent = format(+input.value))
      refresh()
      input.oninput = () => {
        refresh()
        change(+input.value)
      }
      input.update = v => {
        input.value = v
        refresh()
      }
      return input
    },
    select(id, options, change) {
      const b = el('select', bar)
      b.id = id
      b.setAttribute('aria-label', id)
      for (const [v, label] of options) b.add(bind(new Option('', v), label))
      b.onchange = () => {
        change(b.value)
        b.blur()
      }
      return b
    },
    upload(id, text, accept, callback, multiple = false) {
      const input = el('input', bar)
      Object.assign(input, { type: 'file', accept, multiple, hidden: true })
      input.onchange = async () => {
        const files = Array.from(input.files)
        input.value = ''
        if (!files.length) return
        try {
          await callback(multiple ? files : files[0])
        } catch (err) {
          app.say(err?.message || String(err), 5500)
        }
      }
      return app.button(id, text, () => input.click())
    },
    hint: text => bind(el('span', bar, null, 'hint'), text),
    say(text, ms = 2450) {
      clearTimeout(messageTimer)
      $('message').textContent = text
      $('message').hidden = false
      messageTimer = setTimeout(() => ($('message').hidden = true), ms)
    },
    pause() {
      setMode('pause')
    },
    resume() {
      setMode('live')
    },
  }
  function resize() {
    const w = box.clientWidth || 1,
      h = box.clientHeight || 1
    const ratio = Math.min(2, devicePixelRatio, Math.sqrt(4e6 / (w * h)))
    const phone = w / h < 1.04
    const scale = phone ? Math.min(w / 440, h / 535) : Math.min(w / 1160, h / 670)
    Object.assign(app, { w: w / scale, h: h / scale, phone, scale, ratio, px: w, py: h })
    if (g) {
      c.width = Math.floor(w * ratio)
      c.height = Math.floor(h * ratio)
      g.setTransform(scale * ratio, 0, 0, scale * ratio, 0, 0)
      g.lineCap = 'round'
      g.lineJoin = 'round'
    }
    scene?.resize?.()
    if (scene) paint(0)
  }
  function point(ev) {
    const r = c.getBoundingClientRect()
    return {
      x: ((ev.clientX - r.left) * app.w) / r.width,
      y: ((ev.clientY - r.top) * app.h) / r.height,
      id: ev.pointerId,
      shift: ev.shiftKey,
      button: ev.button,
      buttons: ev.buttons,
      pressure: ev.pressure,
      cancelled: ev.type === 'pointercancel',
      detail: ev.detail,
    }
  }
  function setMode(next) {
    if (mode === next) return
    keys.clear()
    mode = next
    last = 0
    $('resume').hidden = next !== 'pause'
    scene?.pause?.(next !== 'live')
  }
  function reset() {
    if (mode === 'drawer') return
    keys.clear()
    setMode('live')
    $('message').hidden = true
    scene?.reset?.()
    draw(0)
  }
  function panel(code) {
    if (mode !== 'drawer') {
      before = mode
      setMode('drawer')
    }
    $('heading').textContent = meta.name + '  /  ' + desc[code ? 'code' : 'study']
    $('info').hidden = code
    if (!$('drawer').open) $('drawer').showModal()
    $('info').scrollTop = 0
    sourceView.open(code)
  }
  function draw(dt) {
    now += dt
    app.time = now
    scene.update?.(dt)
    // A scene names the end of its run once. The passport hears it here.
    const end = scene.result?.() || null
    if (end && !ended && !fixed) {
      tones.play(end[0] === 'won' ? 'win' : 'lose')
      passport.report(meta.id, end[0], end[1])
    }
    ended = !!end
    paint(dt)
  }
  function paint(dt) {
    if (g) g.save()
    scene.draw?.(now, dt)
    if (g) g.restore()
  }
  function step(t) {
    if (mode === 'live' && !document.hidden) {
      const dt = last ? Math.min(0.06, (t - last) / 1000) : 0
      last = t
      draw(dt)
      activity++
    } else last = 0
    requestAnimationFrame(step)
  }
  $('genre').textContent = meta.genre
  glyph('code', 'code', true)
  glyph('study', 'info', true)
  glyph('pause', 'pause')
  glyph('restart', 'retry')
  glyph('full', 'full')
  if (!document.fullscreenEnabled) $('full').hidden = true
  $('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {}
  }
  $('code').onclick = () => panel(true)
  $('study').onclick = () => panel(false)
  $('restart').onclick = reset
  $('pause').hidden = !meta.game && !['wind', 'orbit'].includes(meta.id)
  $('pause').onclick = () => setMode(mode === 'pause' ? 'live' : 'pause')
  $('resume').onclick = () => setMode('live')
  $('dismiss').onclick = () => $('drawer').close()
  $('drawer').onclose = () => {
    sourceView.close()
    setMode(before)
  }
  $('openGuide').hreflang = 'en'
  $('openGuide').target = '_blank'
  $('openGuide').rel = 'noopener noreferrer'
  $('saveSource').onclick = () => download(source, meta.id + '.vey', 'text/plain')
  $('saveModule').onclick = () => download(bytes, meta.id + '.wasm', 'application/wasm')
  const sourceView = listing(source, meta.focus)
  $('info').innerHTML =
    '<p><b>' +
    escape(meta.pitch) +
    '</b></p>' +
    '<p>' +
    bytes.length +
    ' B Wasm · ' +
    vm.manifest.memory / 65536 +
    ' × 64 KiB</p>' +
    (proof ?? [])
      .map(([title, body]) => '<h3>' + escape(title) + '</h3><p>' + escape(body) + '</p>')
      .join('')
  if (Object.hasOwn(games, meta.id) && !fixed)
    app.passport = mountPassport({
      host: document.querySelector('header nav'),
      before: $('restart'),
      game: meta.id,
      // Time stops while the passport is open.
      onhold: on => {
        if (on) {
          before = mode
          setMode('drawer')
        } else setMode(before)
      },
    })
  resize()
  scene = await create(app)
  if (!scene.reset) $('restart').hidden = true
  c.oncontextmenu = e => e.preventDefault()
  c.onpointerdown = ev => {
    if (mode !== 'live') return
    c.setPointerCapture(ev.pointerId)
    document.activeElement?.blur()
    scene.press?.(point(ev))
  }
  c.onpointermove = ev => {
    if (mode === 'live') scene.move?.(point(ev))
  }
  c.onpointercancel = c.onpointerup = ev => {
    if (mode === 'live') scene.release?.(point(ev))
  }
  c.addEventListener(
    'wheel',
    ev => {
      if (mode === 'live' && scene.wheel) {
        ev.preventDefault()
        scene.wheel(point(ev), ev.deltaY)
      }
    },
    { passive: false },
  )
  window.addEventListener('keydown', ev => {
    if (mode === 'drawer' || ev.ctrlKey || ev.metaKey || ev.altKey) return
    if (ev.code === 'Escape' && !$('pause').hidden) {
      ev.preventDefault()
      $('pause').click()
      return
    }
    if (mode !== 'live' || ev.target.matches('input,select,textarea,[contenteditable=true]')) return
    if (ev.code === 'Space' || ev.code.startsWith('Arrow')) ev.preventDefault()
    if (!ev.repeat) {
      keys.add(ev.code)
      scene.key?.(ev.code, ev)
    }
  })
  window.addEventListener('keyup', ev => {
    keys.delete(ev.code)
    scene.up?.(ev.code)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      keys.clear()
      scene.pause?.(true)
    } else if (mode === 'live') scene.pause?.(false)
    last = 0
  })
  window.addEventListener('blur', () => keys.clear())
  const observer = new ResizeObserver(resize)
  observer.observe(box)
  await document.fonts.ready
  scene.update?.(0)
  resize()
  if (fixed || search.has('test'))
    window.sample = {
      app,
      scene,
      draw,
      reset,
      resize,
      get frames() {
        return activity
      },
    }
  function followSource() {
    if (!sourceView.fromHash()) return
    panel(true)
  }
  if (sourceView.fromHash()) panel(true)
  window.addEventListener('hashchange', followSource)
  document.body.dataset.ready = 'true'
  if (!fixed) requestAnimationFrame(step)
}
export function problem(err) {
  console.error(err)
  $('message').textContent = String(err)
  $('message').hidden = false
}
