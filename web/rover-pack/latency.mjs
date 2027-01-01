// Only the numeric connection reading is present in the default view. An
// expanded display spends one small DOM update every 0.4 seconds. No canvas
// reads, WebGL stalls, event handlers or extra network packets.
const icon =
  '<svg width="18" height="16" viewBox="0 0 18 16" aria-hidden="true"><path d="M1 15v-3h3v3z"/><path d="M5.5 15V9h3v6z"/><path d="M10 15V5h3v10z"/><path d="M14.5 15V1h3v14z"/></svg>'
const put = (el, s) => {
  if (el.textContent !== s) el.textContent = s
}
const visible = (el, on) => {
  if (el.hidden === on) el.hidden = !on
}

export function spark(values, scale) {
  let path = '',
    move = true
  for (let i = 0; i < values.length; i++) {
    const y = values[i]
    if (y == null) {
      move = true
      continue
    }
    path +=
      (move ? 'M' : 'L') +
      (i + 32 - values.length) * 3 +
      ',' +
      (18 - 16 * Math.min(y / scale, 1)).toFixed(1)
    move = false
  }
  return path
}
function graphs(meter, online) {
  const pane = document.createElement('div')
  pane.className = 'frame-readings'
  const gap = (name, text) => `<span class="read-${name}">${text} <b>—</b></span>`
  pane.innerHTML =
    gap('fps', 'FPS') +
    gap('cpu', 'CPU') +
    gap('gpu', 'GPU') +
    '<svg viewBox="0 0 93 20" preserveAspectRatio="none" aria-hidden="true"><path class="trace-grid" d="M0 10H93"/><path class="trace-cpu"/><path class="trace-gpu"/>' +
    (online ? '<path class="trace-ping"/>' : '') +
    '</svg>'
  const loss = document.createElement('span')
  loss.className = 'packet-loss'
  loss.innerHTML = 'Loss <b>—</b>'
  if (online) meter.append(loss)
  meter.append(pane)
  const [fps, cpu, gpu] = pane.querySelectorAll('b')
  const traces = [...pane.querySelectorAll('svg path:not(.trace-grid)')].map(node => ({
    node,
    points: [],
  }))
  let next = 0
  return (stats, net, mode) => {
    if (mode < 2) return
    const now = performance.now()
    if (now < next) return
    next = now + 400
    const frame = value => (value == null ? '—' : value.toFixed(1))
    put(fps, stats.fps ? String(Math.round(stats.fps)) : '—')
    put(cpu, frame(stats.cpu))
    put(gpu, frame(stats.gpu))
    const missed = net?.packetLoss
    if (online) {
      put(loss.firstElementChild, missed == null ? '—' : String(missed) + '%')
      loss.toggleAttribute('data-missed', missed > 0)
    }
    if (mode < 3) return
    const data = [stats.cpu, stats.gpu, net?.noUpdate ? null : net?.rtt]
    traces.forEach(({ node, points }, i) => {
      if (points.length >= 32) points.shift()
      points.push(data[i])
      node.setAttribute('d', spark(points, i === 2 ? 400 : 40))
    })
  }
}

export function latency(ui, label, pack) {
  const root = ui.querySelector('.hud')
  if (!root) return null
  const online = !!label
  let rail = root.querySelector('.pack-hud .nuts')
  let wait, shade
  if (online) {
    wait = document.createElement('div')
    wait.className = 'net-wait'
    wait.hidden = true
    wait.setAttribute('role', 'status')
    wait.innerHTML = '<span>Waiting for drivers</span><strong></strong><div><i></i></div>'
    shade = document.createElement('div')
    shade.className = 'net-return'
    shade.hidden = true
    shade.textContent = 'Rejoining race'
    ui.append(wait, shade)
  }
  let meter, stall, title, read, previous
  function mount() {
    if (!rail) {
      rail = document.createElement('div')
      rail.className = 'nuts'
      root.append(rail)
    }
    meter = document.createElement('div')
    meter.className = 'ping-meter'
    if (online) {
      meter.innerHTML = icon + '<span class="ping-name">Ping</span><b hidden></b>'
      stall = meter.lastElementChild
      title = meter.querySelector('span')
      meter.insertBefore(label, stall)
    }
    rail.prepend(meter)
  }
  return net => {
    const mode = pack.profile.diagnostics
    const loading = online && net?.status === 'loading'
    if (online) {
      visible(wait, loading)
      if (loading) {
        const n = net.total ?? net.players?.filter(p => !p.bot).length ?? 0
        const count = Math.min(n, net.loaded ?? 0)
        put(wait.children[1], n ? count + ' / ' + n : '')
        const scale = String(n ? count / n : 0)
        if (wait.dataset.scale !== scale) {
          wait.dataset.scale = scale
          wait.lastElementChild.firstElementChild.style.transform = 'scaleX(' + scale + ')'
        }
      }
      const fade = net?.resyncFade ?? 0
      visible(shade, fade > 0)
      if (fade) shade.style.opacity = String(fade)
    }
    const alert = online && !loading && net?.status === 'reconnecting'
    const gap = online && !loading && !alert && net?.noUpdate
    const auto = online && net?.resyncKind === 'following'
    const warning = alert || auto || gap
    if (!meter && (mode >= 2 || online)) mount()
    if (!meter) return
    if (!read && mode >= 2) {
      read = graphs(meter, online)
      pack.language?.scan(meter)
    }
    read?.(pack.perf.stats, net, mode)
    const ms = net?.rtt ?? 0
    const level = alert
      ? 'waiting'
      : auto || gap || ms >= 300
        ? 'bad'
        : ms >= 150
          ? 'weak'
          : ms >= 90
            ? 'fair'
            : 'good'
    const key = mode + '_' + level + '_' + !!ms + '_' + !!loading + '_' + (gap || 0) + '_' + !!auto
    if (previous === key) return
    previous = key
    meter.dataset.mode = String(mode)
    meter.dataset.signal = level
    visible(meter, !loading && (!!warning || mode >= 2 || (mode === 1 && ms > 0)))
    if (!online) return
    meter.classList.toggle('interrupted', !!warning)
    visible(label, !auto && !gap)
    visible(stall, !!auto || !!gap)
    visible(title, !warning)
    if (auto || gap) {
      const word = auto ? 'Autopilot' : 'No updates'
      put(
        stall,
        (pack.language?.t(word) ?? word) + (auto ? '' : ' · ' + (gap / 10).toFixed(1) + ' s'),
      )
    }
  }
}
