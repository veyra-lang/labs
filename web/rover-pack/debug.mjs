import { VERSION } from './version.mjs'
import { HZ } from './race.mjs'

// Reading game information never grants a network capability. Samples are
// tab-local and deliberately restricted to counters, never packets or input.
const ROWS = 120
export function sequence() {
  let n = 0,
    last = -Infinity
  return now => {
    n = now < last || now - last > 1800 ? 1 : n + 1
    last = now
    return Math.min(15, n)
  }
}
export function historyWindow() {
  const rows = new Array(ROWS)
  let next = 0,
    n = 0
  return {
    add(row) {
      rows[next] = row
      next = (next + 1) % ROWS
      n = Math.min(ROWS, n + 1)
    },
    read() {
      return Array.from({ length: n }, (_, i) => rows[(next + ROWS - n + i) % ROWS])
    },
    clear() {
      rows.fill(undefined)
      n = next = 0
    },
  }
}
export function trace(rows, key, ceiling) {
  let move = true,
    path = ''
  for (let i = 0; i < rows.length; i++) {
    const x = rows.length < 2 ? 119 : ((i * 119) / (rows.length - 1)).toFixed(2),
      y = rows[i][key]
    if (!Number.isFinite(y)) {
      move = true
      continue
    }
    path +=
      (move ? 'M' : 'L') + x + ',' + (39 - 38 * Math.min(1, Math.max(0, y / ceiling))).toFixed(2)
    move = false
  }
  return path
}
const fmt = (v, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : '—')
const set = (node, text) => {
  if (node && node.textContent !== text) node.textContent = text
}
const nav = [
  ['frame', 'Frame'],
  ['network', 'Network'],
  ['controller', 'Input'],
  ['build', 'System'],
]
const chart = (name, title, one, two, unit) => `<section class="dg-plot">
  <div><strong>${title}</strong><span class="dg-legend">${one}${two ? '<b>' + two + '</b>' : ''} · ${unit}</span></div>
  <svg viewBox="0 0 119 40" preserveAspectRatio="none" aria-label="${title}" role="img">
    <path class="dg-lines" d="M0 10H119M0 20H119M0 30H119"/>
    <path class="dg-a"/><path class="dg-b"/>
    <path class="dg-cursor" d="M0 0V40"/>
  </svg><div><small data-window>History</small><small data-horizon>Live</small></div>
  <input aria-label="Inspect ${name} history" type="range" min="0" max="119" value="119" data-scrub>
  </section>`
const dataCell = ([label, key, unit = '']) =>
  `<div><dt>${label}</dt><dd><output data-num="${key}">—</output>${unit ? '<small> ' + unit + '</small>' : ''}</dd></div>`
const metrics = {
  frame: [
    ['Frames', 'fps', 'fps'],
    ['Main thread', 'cpu', 'ms'],
    ['GPU', 'gpu', 'ms'],
    ['Slowest frame', 'long', 'ms'],
    ['Draw calls', 'calls'],
    ['Triangles', 'triangles'],
  ],
  network: [
    ['Ping', 'ping', 'ms'],
    ['Missed input', 'loss', '%'],
    ['Jitter', 'jitter', 'ms'],
    ['Confirmed', 'confirmed', 'ticks'],
    ['Rewinds', 'again'],
    ['Resyncs', 'corrections'],
  ],
  build: [
    ['Display', 'size'],
    ['Render target', 'buffer'],
    ['Detail', 'quality'],
    ['Textures', 'textures'],
    ['Geometry', 'meshes'],
    ['Simulation', 'sim'],
    ['Physics rate', 'hz', 'Hz'],
    ['Link', 'link'],
    ['Career', 'sync'],
  ],
}
const bindings = [
  ['ArrowLeft', 'A', 'Left'],
  ['ArrowRight', 'D', 'Right'],
  ['ArrowUp', 'W', 'Gas'],
  ['ArrowDown', 'S', 'Brake'],
  ['ShiftLeft', 'ShiftRight', 'Turbo'],
  ['KeyR', '', 'Recover'],
  ['KeyH', '', 'Horn'],
  ['KeyB', 'Q', 'Look back'],
]
const fixed = n => (Number.isFinite(n) ? Math.round(n * 10) / 10 : null)

export function diagnostics(host, pack) {
  const { ui } = host
  let unlocked = false,
    taps = sequence(),
    pane = null,
    clock = 0,
    tab = 'frame'
  let capture = false,
    history = historyWindow(),
    last = -Infinity,
    slowest = 0,
    forgetTaps = 0
  let prior = null,
    at = -1,
    run = 'Menu'
  const display = () =>
    `<button type="button" class="version-label" data-diagnostics-entry title="Rover Rally ${VERSION}">${unlocked ? 'Diagnostics · ' : 'Rover Rally · '}${VERSION}</button>`
  // No work is scheduled until unlocked. Stop sampling in background tabs.
  function sample(now, cost, stats) {
    if (!unlocked || !capture || document.hidden) return
    slowest = Math.max(slowest, cost)
    if (now - last < 500) return
    const on = host.screen()
    const race = host.race()
    const clockwork = race?.net ? host.net()?.metrics : null
    const game = host.stage()?.renderer?.info
    const ping = fixed(clockwork?.rtt || pack.net?.state.rtt || null)
    if (now - last > 1800) {
      slowest = cost
      prior = null
    }
    const jitter = prior && ping ? Math.abs(ping - prior) : null
    prior = ping
    last = now
    run = on === 'race' ? (race?.net ? 'Online' : 'Solo') : on === 'replay' ? 'Replay' : 'Menu'
    const row = {
      ms: Math.round(now),
      scene: run,
      fps: fixed(stats.fps),
      cpu: fixed(stats.cpu),
      gpu: fixed(stats.gpu),
      long: fixed(slowest),
      calls: game?.render.calls ?? null,
      triangles: game?.render.triangles ?? null,
      ping,
      loss: fixed(clockwork?.packetLoss),
      jitter: fixed(jitter),
      confirmed: clockwork?.confirmed ?? null,
      again: clockwork?.again ?? null,
      corrections: clockwork?.corrections ?? null,
    }
    history.add(row)
    slowest = 0
  }
  function system() {
    const renderer = host.stage()?.renderer
    const { memory } = renderer?.info ?? {}
    const size = renderer?.domElement
    const q = host.settings().quality
    return {
      size: innerWidth + ' × ' + innerHeight,
      buffer: size ? size.width + ' × ' + size.height : '—',
      quality: ['Low', 'Medium', 'High', 'Ultra'][q] ?? 'Auto',
      textures: memory?.textures,
      meshes: memory?.geometries,
      sim: pack.physics?.ready ? 'Veyra WASM' : 'Loading',
      hz: HZ,
      link: pack.net?.state.link ?? 'Local',
      sync: pack.sync?.status ?? 'Local',
    }
  }
  const inputKeys = new Set()
  function controls() {
    const g = Array.from(navigator.getGamepads?.() ?? []).find(p => p?.connected)
    const pressed = k => !!g?.buttons[k]?.pressed
    const axis = k => Math.min(1, Math.max(-1, g?.axes[k] || 0))
    const x = axis(0)
    const map = [
      pressed(14) || x < -0.15,
      pressed(15) || x > 0.15,
      pressed(7),
      pressed(6),
      pressed(5),
      pressed(3),
      pressed(13),
      pressed(11),
    ]
    pane.querySelectorAll('[data-control]').forEach((node, i) => {
      const [a, b] = bindings[i]
      const hot = map[i] || inputKeys.has(a) || (b && inputKeys.has(b.length === 1 ? 'Key' + b : b))
      node.toggleAttribute('data-pressed', !!hot)
    })
    const stick = pane.querySelector('.dg-stick i')
    stick.style.transform = `translate(${x * 42}px,${axis(1) * 42}px)`
    set(
      pane.querySelector('[data-pad]'),
      g ? 'Gamepad ' + (g.index + 1) + ' · ' + x.toFixed(2) : 'No gamepad connected',
    )
  }
  const $ = s => pane?.querySelector(s)
  function refresh() {
    if (!pane?.open || document.hidden) return
    if (host.screen() !== 'settings') return close()
    if (tab === 'controller') return controls()
    const rows = history.read()
    const i = at < 0 ? rows.length - 1 : Math.min(at, rows.length - 1)
    const values = tab === 'build' ? system() : (rows[i] ?? {})
    for (const [, key] of metrics[tab]) {
      const value = values[key]
      set(
        $('[data-num="' + key + '"]'),
        typeof value === 'string'
          ? value
          : fmt(value, ['gpu', 'cpu', 'long', 'loss'].includes(key) ? 1 : 0),
      )
    }
    const bar = $('[data-scrub]')
    if (!bar) return
    const a = tab === 'frame' ? 'cpu' : 'ping',
      b = tab === 'frame' ? 'gpu' : 'jitter'
    let max = tab === 'frame' ? 8 : 30
    for (const row of rows) max = Math.max(max, row[a] ?? 0, row[b] ?? 0)
    max = Math.ceil(max * 1.15)
    set(
      $('[data-window]'),
      (rows.length > 1 ? fmt((rows.at(-1).ms - rows[0].ms) / 1000, 1) + ' s' : 'Measuring') +
        ' · 0–' +
        max +
        ' ms',
    )
    $('.dg-a').setAttribute('d', trace(rows, a, max))
    $('.dg-b').setAttribute('d', trace(rows, b, max))
    $('.dg-cursor').setAttribute(
      'transform',
      'translate(' + (rows.length < 2 ? 119 : (i * 119) / (rows.length - 1)) + ' 0)',
    )
    bar.disabled = !rows.length
    bar.max = String(Math.max(1, rows.length - 1))
    bar.value = String(Math.max(i, 0))
    set(
      $('[data-horizon]'),
      (values.scene ?? 'Waiting') +
        ' · ' +
        (capture
          ? 'Live'
          : rows.length
            ? fmt((rows.at(-1).ms - values.ms) / 1000, 1) + ' s ago'
            : 'No samples'),
    )
    set($('[data-freeze]'), capture ? 'Freeze' : 'Resume')
  }
  function draw() {
    clearInterval(clock)
    const paneFrame = tab === 'frame'
    for (const el of pane.querySelectorAll('[data-page]'))
      el.setAttribute('aria-selected', String(el.dataset.page === tab))
    const tips = {
      frame:
        'Frame time in milliseconds. Lower is faster. GPU needs browser timing support. Menus reduce their frame rate while idle.',
      network:
        'Ping is round-trip time. Jitter is the change from the last sample. Loss counts missed control messages during a network race.',
      build:
        'Read-only diagnostics on this device. Export includes numeric counters and the build version. No names, keys, messages or raw controls.',
    }
    const box = $('.dg-panel')
    box.innerHTML =
      tab === 'controller'
        ? `<div class="dg-input">
      <div class="dg-pad">${bindings.map(([a, b, name]) => `<span data-control><kbd>${b.length === 1 ? b : a.replace('Key', '').replace('Left', '')}</kbd>${name}</span>`).join('')}</div>
      <div><div class="dg-stick"><i></i></div><p data-pad></p></div></div>
      <div class="dg-surface">Touch or drag to test the pad</div>`
        : `<dl>${metrics[tab].map(dataCell).join('')}</dl>${tab === 'build' ? '' : chart(tab, paneFrame ? 'Render time' : 'Connection', paneFrame ? 'CPU' : 'RTT', paneFrame ? 'GPU' : 'Jitter', 'ms')}<p>${tips[tab]}</p>`
    if (tab === 'controller') {
      const pad = $('.dg-surface')
      const touch = e => {
        const r = pad.getBoundingClientRect()
        set(
          pad,
          Math.round(e.clientX - r.x) + ' × ' + Math.round(e.clientY - r.y) + ' · ' + e.pointerType,
        )
        pad.style.setProperty('--at', e.clientX - r.x + 'px ' + (e.clientY - r.y) + 'px')
      }
      pad.onpointerdown = e => {
        pad.setPointerCapture(e.pointerId)
        touch(e)
      }
      pad.onpointermove = e => {
        if (e.buttons) touch(e)
      }
      pad.onlostpointercapture = () => {
        pad.style.removeProperty('--at')
        set(pad, 'Touch or drag to test the pad')
      }
    }
    refresh()
    clock = setInterval(refresh, tab === 'controller' ? 60 : 350)
  }
  function close() {
    if (!pane) return
    const box = pane
    pane = null
    clearInterval(clock)
    inputKeys.clear()
    box.close()
    box.remove()
  }
  function download() {
    const rows = history.read()
    const first = rows[0]?.ms ?? 0
    const report = {
      game: 'Rover Rally',
      version: VERSION,
      hz: HZ,
      measurements: rows.map(r => ({ ...r, ms: r.ms - first })),
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = 'rover-rally-stats-' + VERSION + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  function open() {
    if (!unlocked || pane || host.screen() !== 'settings' || document.querySelector('dialog[open]'))
      return
    const box = (pane = document.createElement('dialog'))
    box.className = 'debug-menu'
    box.setAttribute('aria-labelledby', 'dg-title')
    box.innerHTML = `<header><div><small>Rover Rally · ${VERSION}</small><h1 id="dg-title">Diagnostics</h1></div>
      <button type="button" data-close>Done ${host.icon('check')}</button></header>
      <nav aria-label="Diagnostics">${nav.map(([key, title]) => `<button type="button" data-page="${key}">${title}</button>`).join('')}</nav>
      <section class="dg-panel scroll"></section>
      <footer><button type="button" data-freeze>Freeze</button><button type="button" data-save>Export</button>
      <button type="button" data-lock title="Clear samples and hide diagnostics">${host.icon('lock')} Lock</button>
      ${pack.sound.button()}</footer>`
    box.onkeydown = e => {
      e.stopPropagation()
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      } else if (tab === 'controller' && e.key !== 'Tab') {
        inputKeys.add(e.code)
        controls()
        if (bindings.some(([a, b]) => e.code === a || e.code === 'Key' + b || e.code === b))
          e.preventDefault()
      }
    }
    box.onkeyup = e => {
      e.stopPropagation()
      inputKeys.delete(e.code)
    }
    box.oncancel = e => {
      e.preventDefault()
      close()
    }
    box.oninput = e => {
      if (!e.target.hasAttribute('data-scrub')) return
      capture = false
      at = Number(e.target.value)
      refresh()
    }
    box.onclick = e => {
      e.stopPropagation()
      const b = e.target.closest('button')
      if (!b) return
      if (b.dataset.page) {
        tab = b.dataset.page
        draw()
      } else if (b.dataset.act === 'sound-lab') {
        close()
        pack.acts['sound-lab']()
        document
          .querySelector('dialog.sound-lab')
          ?.addEventListener('close', () => open(), { once: true })
      } else if (b.hasAttribute('data-close')) close()
      else if (b.hasAttribute('data-save')) download()
      else if (b.hasAttribute('data-freeze')) {
        capture = !capture
        at = -1
        last = -Infinity
        slowest = 0
        set(b, capture ? 'Freeze' : 'Resume')
        refresh()
      } else if (b.hasAttribute('data-lock')) {
        close()
        history.clear()
        unlocked = capture = false
        taps = sequence()
        at = -1
        tab = 'frame'
        last = -Infinity
        updateLabel()
      }
    }
    document.body.append(box)
    box.showModal()
    draw()
  }
  function updateLabel() {
    for (const element of ui.querySelectorAll('[data-diagnostics-entry]'))
      element.textContent = (unlocked ? 'Diagnostics · ' : 'Rover Rally · ') + VERSION
  }
  ui.addEventListener('click', e => {
    const key = e.target.closest('[data-diagnostics-entry]')
    if (!key || host.screen() !== 'settings') return
    e.stopPropagation()
    if (!unlocked) {
      clearTimeout(forgetTaps)
      const count = taps(performance.now())
      if (count < 15)
        forgetTaps = setTimeout(() => {
          taps = sequence()
          updateLabel()
        }, 1850)
      if (count < 15) {
        if (count >= 10) set(key, 'Diagnostics · ' + (15 - count) + ' more')
        return
      }
      unlocked = capture = true
      updateLabel()
    }
    open()
  })
  addEventListener('blur', () => inputKeys.clear())
  // Dispatching another action must drop a partial unlock sequence.
  ui.addEventListener(
    'pointerdown',
    e => {
      if (!unlocked && !e.target.closest('[data-diagnostics-entry]')) {
        clearTimeout(forgetTaps)
        taps = sequence()
        updateLabel()
      }
    },
    { passive: true },
  )
  pack.debug = {
    display,
    sample,
    get active() {
      return capture && unlocked
    },
    get unlocked() {
      return unlocked
    },
  }
}
