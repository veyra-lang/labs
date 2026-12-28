import { readViews, diffReports, countCrossings } from './view-diff.mjs'

function prepare(report, { baseline, focus, threshold } = {}) {
  const clean = readViews(report)
  const options = {}
  if (baseline !== undefined) {
    options.baseline = readViews(baseline)
    options.diff = diffReports(options.baseline, clean, { threshold })
    if (threshold !== undefined) options.threshold = threshold
  }
  if (
    focus &&
    typeof focus.title === 'string' &&
    Number.isSafeInteger(focus.index) &&
    clean.views.some(v => v.title === focus.title && v.indices.includes(focus.index)) &&
    ['overlay', 'current', 'previous', 'difference', 'crossings'].includes(focus.layer)
  ) {
    options.focus = { title: focus.title, index: focus.index, layer: focus.layer }
    if (Number.isFinite(focus.threshold)) options.focus.threshold = focus.threshold
  }
  return [clean, options]
}

export function mountViews(host, report, options = {}) {
  const [clean, settings] = prepare(report, options)
  const { onClose, save, onPin, pinned } = options
  return renderViews(host, clean, { ...settings, onClose, save, onPin, pinned }, countCrossings)
}

// Standalone by design. Only data crosses from the guest. The same code runs
// in the playground and in an offline report with a hash-based script policy.
function renderViews(host, report, options, countCrossings) {
  // JSON.stringify cannot preserve -0. Only restore it inside numeric channels.
  for (const set of [report, options.baseline]) {
    for (const view of set?.views ?? [])
      for (const column of view.values)
        for (let i = 0; i < column.length; i++) if (column[i] === '-0') column[i] = -0
  }
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
  const element = (tag, text, id) => {
    const e = document.createElement(tag)
    if (text !== undefined) e.textContent = text
    if (id) e.id = id
    return e
  }
  const style = element(
    'style',
    `
 :host{display:block;color-scheme:dark;font:500 15px/1.5 Manrope,system-ui,sans-serif;color:#f8f6ea;background:#101b22;border-radius:6px;overflow:hidden}
 *{box-sizing:border-box}
 [hidden]{display:none!important}
 .main{display:grid;min-width:0;gap:12px;padding:clamp(12px,2.4vw,27px);max-width:1380px;margin:auto}
 .main>*{min-width:0}
 #bar,#actions,#measure,#transport,#compare-controls,#summary-row,#seek,#run-tools{display:flex;align-items:center;gap:8px 18px;flex-wrap:wrap}
 #bar{justify-content:space-between}
 #measure{justify-content:space-between;align-items:baseline;border-top:1px solid #35454b;padding-top:12px}
 select,button{color:inherit;font:inherit;font-weight:650;cursor:pointer;background:#20313a;border:1px solid #52646c;border-radius:4px;padding:7px 12px;min-height:40px;touch-action:manipulation;max-width:100%}
 #view-picker{position:relative;overflow:hidden;display:flex;align-items:center;font-weight:750;font-size:clamp(16px,1.8vw,22px);max-width:min(100%,36em);min-width:0;background:#20313a;border:1px solid #52646c;border-radius:4px;padding:7px 38px 7px 12px;min-height:44px}
 #view-picker:focus-within{outline:2px solid #ffbd7e;outline-offset:3px}
 #view-picker:after{content:'';position:absolute;right:15px;top:calc(50% - 6px);width:7px;height:7px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg);pointer-events:none}
 #view-title{min-width:0;overflow-wrap:anywhere;line-height:1.3}
 #kind{-webkit-appearance:none;appearance:none;opacity:0;position:absolute;inset:0;width:100%;height:100%;font-size:16px;z-index:1;min-width:0;padding:0;overflow:hidden;text-overflow:ellipsis}
 #actions .short{display:none}
 @media (forced-colors:active){#view-picker{border-color:CanvasText}}
 #actions{gap:7px}
 #actions button,#seek button,#layer,#run-tools button{font-size:13px}
 #seek button,#run-tools button{background:transparent}
 #seek button:hover,#run-tools button:hover{background:#243842}
 #run-tools {gap:8px;align-items:center}
 #run-tools span{font-size:13px;color:#c3d6d7}
 #compare{border-top:1px solid #35454b;padding-top:12px;display:grid;gap:8px;overflow-wrap:anywhere}
 #summary-row,#compare-controls{justify-content:space-between}
 #change-count{font-size:17px;font-weight:700;color:#f5efd8}
 #summary-note,#markers{font-size:13px;color:#c3d6d7}
 #markers{display:flex;align-items:center;gap:6px 16px;flex-wrap:wrap}
 #markers span{display:inline-flex;align-items:center;gap:6px}
 #markers span:before{content:'';width:18px;border-top:3px solid #88ebce}
 #markers #old-key:before{border-top:3px dashed #bbadff}
 #markers #up:before{border-color:#85ead1}
 #markers #down:before{border-color:#ff8a55}
 #seek{gap:6px}
 #seek button{padding:5px 10px;min-height:36px}
 #readout{flex:1;min-width:min(100%,36ch)}
 #layer{-webkit-appearance:none;appearance:none;min-width:0;padding-right:42px;background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);background-repeat:no-repeat;background-size:6px 6px;background-position:calc(100% - 19px) 52%,calc(100% - 13px) 52%}
 #cutoff{display:flex;align-items:center;gap:8px;font-size:14px;flex-wrap:wrap}
 #threshold{font:16px ui-monospace,monospace;width:10ch;max-width:100%;padding:7px;background:#1f3139;border:1px solid #718690;color:#fff4db;min-height:40px;border-radius:4px}
 #threshold:invalid{border-color:#ff8a55}
 #apply{font-size:13px}
 #run-tools span,#summary-note{line-height:1.55}
 #removed{color:#f3be8a;font-size:13px}
 #run-tools #pin[aria-pressed=true]{color:#102028;background:#aee3ca}
 #run-tools button {flex-shrink:0}
 button:hover{border-color:#eadaac}
 button[aria-pressed=true]{color:#102028;background:#aee3ca}
 canvas{width:100%;display:block;height:clamp(232px,32vw,416px);cursor:crosshair;touch-action:pan-y}
 #readout{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:15px;overflow-wrap:anywhere;white-space:pre-wrap;color:#c6edd5}
 #range{flex:1;min-width:74px;max-width:100%;accent-color:#fc8b55;margin:0;height:32px}
 #position{min-width:9ch;font:14px ui-monospace,monospace;text-align:right}
 #meta,#hint{color:#c1cecf;font-size:13px;overflow-wrap:anywhere}
 #hint{max-width:90ch}
 #close{background:none;border:none;text-decoration:underline;text-underline-offset:4px}
 :focus-visible{outline:2px solid #ffbd7e;outline-offset:3px}
 @media(max-width:500px){
  #bar,#measure{gap:10px}
  #actions button{padding:5px 8px;min-height:39px}
  #actions{gap:5px}
  #summary-row{gap:8px}
  #seek{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:100%}
  #seek button{padding-inline:6px}
  #view-picker{width:100%;font-size:16px}
  #actions .short{display:inline}
  #actions .long{display:none}
  #actions{display:grid;width:100%;grid-auto-columns:auto;grid-auto-flow:column}
  #seek:has(#peak[hidden]){grid-template-columns:repeat(3,minmax(0,1fr))}
  #seek:has(#peak[hidden]) button{font-size:12px;padding:4px 2px}
  #range{min-width:54px}
  canvas{height:clamp(244px,76vw,336px)}
  #layer{width:100%}
  #run-tools{align-items:flex-start}
  #run-tools span{flex:1;min-width:118px}
  #change-count{font-size:15px}
  #readout{font-size:13px}
  #meta,#hint{font-size:12px}
  #transport{gap:8px}
  #layer{font-size:15px}
  #range{flex-basis:0}
  #position{min-width:7ch;font-size:12px}
  #play{font-size:13px;padding:6px 9px}
  #position{margin-left:auto}
 }
 `,
  )
  const main = element('div')
  main.className = 'main'
  root.replaceChildren(style, main)
  if (!report?.views?.length) {
    main.append(element('p', 'There are no recorded views.'))
    return () => root.replaceChildren()
  }
  const bar = element('div', undefined, 'bar'),
    pick = element('select', undefined, 'kind')
  pick.setAttribute('aria-label', 'View')
  const picker = element('div', undefined, 'view-picker')
  const title = element('div', undefined, 'view-title')
  title.setAttribute('aria-hidden', 'true')
  picker.append(title, pick)
  const { diff, baseline, focus } = options
  report.views.forEach((v, i) => {
    const d = diff?.views[i]
    const note = !d
      ? ''
      : d.status === 'added'
        ? 'New'
        : d.status === 'incompatible'
          ? 'Changed shape'
          : d.changed
            ? d.changed.toLocaleString('en-US') + ' changed'
            : d.gaps
              ? 'Check gaps'
              : 'Same samples'
    pick.add(new Option(v.title + (note ? ' · ' + note : ''), String(i)))
  })
  const focusAt = focus ? report.views.findIndex(v => v.title === focus.title) : -1
  const changedAt = diff?.views.findIndex(v => v.status !== 'matched' || v.changed) ?? -1
  const firstCross = diff?.views.findIndex(s => s.crossings?.first != null) ?? -1
  const firstScalar = diff?.views.findIndex(s => s.crossings) ?? -1
  pick.selectedIndex =
    focusAt >= 0
      ? focusAt
      : firstCross >= 0
        ? firstCross
        : firstScalar >= 0
          ? firstScalar
          : Math.max(0, changedAt)
  const controls = element('div', undefined, 'actions')
  const canvas = element('canvas')
  const c = canvas.getContext('2d')
  canvas.setAttribute('role', 'img')
  const measure = element('div', undefined, 'measure')
  const readout = element('output', undefined, 'readout'),
    meta = element('div', undefined, 'meta')
  measure.append(readout, meta)
  const transport = element('div', undefined, 'transport')
  const slider = element('input', undefined, 'range'),
    position = element('output', undefined, 'position')
  slider.type = 'range'
  slider.min = 0
  slider.step = 1
  slider.setAttribute('aria-label', 'Select a sample')
  const hint = element('div', undefined, 'hint')
  function button(area, label, onclick, id) {
    const el = element('button', label, id)
    if (area === controls && label.startsWith('Save ')) {
      el.setAttribute('aria-label', label)
      const long = element('span', label),
        brief = element('span', label === 'Save report' ? 'Report' : label.slice(5))
      long.className = 'long'
      brief.className = 'short'
      el.replaceChildren(long, brief)
    }
    el.type = 'button'
    el.onclick = onclick
    area.append(el)
    return el
  }
  function download(data, type, ext) {
    const a = element('a')
    a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }))
    a.download = 'view-' + (Number(pick.value) + 1) + '.' + ext
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  }
  button(
    controls,
    'Save PNG',
    () =>
      canvas.toBlob(blob => {
        if (blob) download(blob, 'image/png', 'png')
      }),
    'png',
  )
  button(
    controls,
    'Save CSV',
    () => {
      // Export numeric data with fixed headings. A title never becomes a formula.
      let header = v.grid ? 'index,x,y,value' : xy ? 'index,x,y' : 'index,value'
      if (previous) header += xy ? ',previous_x,previous_y,delta_x,delta_y' : ',previous,delta'
      if (crossed) header += ',threshold,crossing'
      const rows = [header]
      const number = x => (x === null ? '' : Object.is(x, -0) ? '-0' : String(x))
      for (let i = 0; i < n; i++) {
        const idx = v.indices[i]
        const row = [idx]
        if (v.grid) row.push(idx % v.grid.width, Math.floor(idx / v.grid.width))
        for (const a of current.values) row.push(number(a[i]))
        if (previous) {
          for (const a of previous.values) row.push(number(a[i]))
          for (const a of difference) row.push(number(a[i]))
          if (crossed) row.push(number(crossed.threshold), number(flags[i]))
        }
        rows.push(row.join(','))
      }
      download(rows.join('\r\n') + '\r\n', 'text/csv;charset=utf-8', 'csv')
    },
    'csv',
  )
  const selection = () => ({
    title: current.title,
    index: current.indices[idx],
    layer: layer.value || 'current',
    threshold: cut,
  })
  if (options.save)
    button(controls, 'Save report', () => options.save(report, selection()), 'report')
  if (options.onClose) button(controls, 'Close', options.onClose, 'close')
  bar.append(picker, controls)
  const tools = element('div', undefined, 'run-tools')
  tools.hidden = !options.onPin
  if (options.onPin) {
    const pinned = !!baseline || options.pinned
    const action = button(
      tools,
      pinned ? 'Unpin' : 'Pin run',
      () => options.onPin(pinned ? null : report, selection()),
      'pin',
    )
    action.setAttribute('aria-pressed', String(!!pinned))
    tools.append(
      element(
        'span',
        pinned
          ? baseline
            ? 'Comparing with your pinned run. Change the inputs and run again to keep comparing.'
            : 'Run pinned in this tab. Edit an input or the code, then run again.'
          : 'Keep these charts to see what changes on your next run.',
      ),
    )
  }
  const compare = element('div', undefined, 'compare')
  const summary = element('div', undefined, 'summary-row')
  const changes = element('div', undefined, 'change-count')
  changes.setAttribute('role', 'status')
  const layer = element('select', undefined, 'layer')
  layer.setAttribute('aria-label', 'What to draw')
  const note = element('div', undefined, 'summary-note')
  const removed = element('div', undefined, 'removed')
  removed.hidden = !diff?.removed.length
  if (!removed.hidden) removed.textContent = 'Missing in this run · ' + diff.removed.join(', ')
  const row = element('div', undefined, 'compare-controls')
  const seek = element('div', undefined, 'seek')
  const markers = element('div', undefined, 'markers')
  summary.append(changes, layer)
  row.append(markers, seek)
  const cutoff = element('div', undefined, 'cutoff')
  const threshold = element('input', undefined, 'threshold')
  threshold.type = 'number'
  threshold.step = 'any'
  threshold.required = true
  const caption = element('label', 'Value at least')
  caption.htmlFor = 'threshold'
  cutoff.append(caption, threshold)
  function applyCut() {
    if (!threshold.reportValidity()) return
    const next = threshold.valueAsNumber
    if (!Number.isFinite(next)) return
    cut = next
    switchLayer()
  }
  threshold.onkeydown = e => {
    if (e.key === 'Enter') {
      e.preventDefault()
      applyCut()
    }
  }
  button(cutoff, 'Apply', applyCut, 'apply')
  compare.append(summary, cutoff, note, removed, row)
  compare.hidden = !baseline
  const jump = step => {
    stop()
    if (step === 'first' || step === 'peak') {
      const point = step === 'first' ? (crossed ? crossed.first : stats.first) : stats.peak?.index
      if (point != null) select(current.indices.indexOf(point))
    } else {
      let i = idx
      for (let k = 0; k < n; k++) {
        i = (i + step + n) % n
        if (crossed ? flags[i] : current.values.some((a, j) => a[i] !== previous.values[j][i])) {
          select(i)
          break
        }
      }
    }
    stop()
  }
  button(seek, 'First change', () => jump('first'), 'first')
  const peak = button(seek, 'Largest change', () => jump('peak'), 'peak')
  button(seek, 'Previous', () => jump(-1), 'prev')
  button(seek, 'Next change', () => jump(1), 'next')
  let raf = 0,
    previous,
    current,
    flags,
    crossed,
    cut,
    difference,
    stats,
    overlay,
    oldCoords,
    v,
    n,
    idx,
    xy,
    lo,
    hi,
    x0,
    x1,
    coords,
    base,
    dead = false
  const format = x => (x === null ? 'gap' : Object.is(x, -0) ? '-0' : String(+x.toPrecision(6)))
  const clamp = (val, a, b) => Math.max(a, Math.min(b, val))
  const normal = (x, a, b) => {
    if (a === b) return 0.5
    const scale = Math.max(Math.abs(a), Math.abs(b)) || 1
    return clamp((x / scale - a / scale) / (b / scale - a / scale), 0, 1)
  }
  function limits(a, zero = false, extra) {
    let low = zero ? 0 : Infinity,
      high = zero ? 0 : -Infinity
    for (const series of extra ? [a, extra] : [a])
      for (const x of series)
        if (Number.isFinite(x)) {
          low = Math.min(low, x)
          high = Math.max(high, x)
        }
    return high >= low ? [low, high] : [0, 1]
  }
  const palette = [
    [19, 42, 66],
    [21, 91, 120],
    [25, 167, 168],
    [132, 214, 178],
    [255, 231, 141],
    [253, 121, 59],
    [177, 36, 64],
  ]
  function colour(t) {
    const stops =
      layer.value === 'difference' || crossed
        ? [
            [251, 123, 62],
            [23, 40, 52],
            [118, 234, 203],
          ]
        : palette
    const m = stops.length - 1,
      i = clamp(Math.floor(t * m), 0, m - 1),
      k = clamp(m * t - i, 0, 1)
    return (
      'rgb(' + stops[i].map((x, j) => Math.round(x + (stops[i + 1][j] - x) * k)).join(',') + ')'
    )
  }
  function stroke(ctx, x, y, u, z, colour, width = 1) {
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(u, z)
    ctx.lineWidth = width
    ctx.strokeStyle = colour
    ctx.stroke()
  }
  function dot(ctx, x, y, r, colour) {
    ctx.fillStyle = colour
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  let heat
  function section(y0, title, size, selected, index, hue) {
    const sx = heat.left + heat.w + 48,
      w = canvas.clientWidth - sx - 12,
      h = heat.h * 0.3
    c.fillStyle = '#cededf'
    c.textAlign = 'left'
    c.font = '13px ui-monospace,monospace'
    c.fillText(title, sx, y0 + 12)
    const X = i => sx + (size === 1 ? 0.5 : i / (size - 1)) * w
    const Y = t => y0 + 36 + h * (1 - t)
    for (const f of [0, 0.5, 1]) stroke(c, sx, Y(f), sx + w, Y(f), '#345059')
    let last
    for (let i = 0; i < size; i++) {
      const val = v.values[0][index(i)]
      if (val === null) {
        last = undefined
        continue
      }
      const p = [X(i), Y(normal(val, lo, hi))]
      if (last) stroke(c, ...last, ...p, hue, 2)
      if (size < 50) dot(c, ...p, 2, hue)
      last = p
    }
    const val = v.values[0][idx]
    stroke(c, X(selected), Y(0), X(selected), Y(1), '#fff4d888')
    if (val !== null) dot(c, X(selected), Y(normal(val, lo, hi)), 4, '#ff8150')
  }
  function series(b, data, old, left, width, X, Y) {
    const pts = []
    let last
    b.setLineDash(old ? [5, 4] : [])
    for (let i = 0; i < n; i++) {
      const x = xy ? data.values[0][i] : data.indices[i]
      const val = data.values[xy ? 1 : 0][i]
      if (x === null || val === null) {
        pts.push(null)
        last = null
        continue
      }
      const bars = data.kind === 'bars'
      const xx = bars ? left + (width * (i + (overlay ? (old ? 0.28 : 0.72) : 0.5))) / n : X(x)
      const yy = Y(val)
      const p = [xx, yy]
      pts.push(p)
      if (bars) {
        const zero = Y(0)
        const span = (width * (overlay ? 0.38 : 0.84)) / n
        b.fillStyle = old ? '#bbadff' : overlay || val >= 0 ? '#84dfbe' : '#ff9b69'
        b.fillRect(
          xx - span / 2,
          Math.min(yy, zero),
          Math.max(0.7, span),
          Math.max(1, Math.abs(yy - zero)),
        )
      } else if (data.kind === 'scatter') {
        dot(b, xx, yy, n > 400 ? 1.7 : 3, old ? '#bbadffcd' : n > 64 ? '#80e5cfad' : '#87eed2')
      } else {
        if (last) stroke(b, ...last, xx, yy, old ? '#bbadff' : '#7cd6cb', old ? 2 : 1.8)
        if (n <= 72 || !last) dot(b, xx, yy, 2.6, old ? '#bbadff' : '#acedd5')
      }
      last = p
    }
    b.setLineDash([])
    return pts
  }
  function paint() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (dead || !w || !h) return
    const ratio = Math.min(3, Math.max(1.5, devicePixelRatio), Math.sqrt(3000000 / (w * h)))
    if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio)
    if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio)
    base ??= document.createElement('canvas')
    base.width = canvas.width
    base.height = canvas.height
    const b = base.getContext('2d')
    b.scale(canvas.width / w, canvas.height / h)
    b.fillStyle = '#101b22'
    b.fillRect(0, 0, w, h)
    b.font = '12px ui-monospace,monospace'
    b.textAlign = 'left'
    const l = v.grid
        ? 8
        : Math.min(
            w * 0.24,
            Math.max(
              36,
              b.measureText(format(lo)).width + 10,
              b.measureText(format(hi)).width + 10,
            ),
          ),
      top = 31,
      right = w - 8,
      bottom = h - 28
    const ww = right - l,
      hh = bottom - top
    const lineY = x => bottom - normal(x, lo, hi) * hh
    const lineX = x => l + normal(x, x0, x1) * ww
    coords = []
    oldCoords = null
    heat = null
    b.fillStyle = '#c2d3d6'
    const title = v.grid
      ? format(lo) + ' to ' + format(hi)
      : xy
        ? v.labels[1] + ' by ' + v.labels[0]
        : v.labels[0] + ' by index'
    const widthForTitle = w - 14 - b.measureText(v.kind).width
    b.fillText(title, 8, 16, Math.max(1, widthForTitle - 10))
    if (v.grid) {
      const { columns, rows } = v.grid
      const k = Math.min(ww / v.grid.width, hh / v.grid.height)
      const fw = Math.max(2, k * v.grid.width),
        fh = Math.max(2, k * v.grid.height)
      const sections = ww - fw > 285 && fh > 224
      const left = sections ? l : l + (ww - fw) * 0.5
      const y0 = top + (hh - fh) * 0.5
      heat = { left, top: y0, w: fw, h: fh, sections }
      const dw = fw / columns,
        dh = fh / rows
      const img = document.createElement('canvas')
      img.width = columns
      img.height = rows
      const field = img.getContext('2d')
      for (let i = 0; i < n; i++) {
        const val = v.values[0][i],
          x = i % columns,
          y = Math.floor(i / columns)
        field.fillStyle = val === null ? '#767b77' : colour(normal(val, lo, hi))
        field.fillRect(x, y, 1, 1)
        coords.push([left + (x + 0.5) * dw, y0 + (y + 0.5) * dh])
      }
      b.imageSmoothingEnabled = false
      b.drawImage(img, left, y0, fw, fh)
      for (let i = 0; i <= 100; i++) {
        b.fillStyle = colour(i / 100)
        b.fillRect(left + (i * fw) / 101, bottom + 9, fw / 101 + 0.6, 6)
      }
    } else {
      b.textAlign = 'right'
      for (let j = 0; j <= 4; j++) {
        const y = top + (j * hh) / 4
        stroke(b, l, y, right, y, '#2c414b')
        if (lo !== hi || j === 2)
          b.fillText(format(hi * (1 - j / 4) + lo * (j / 4)), l - 7, y + 4, l - 9)
      }
      b.textAlign = 'left'
      if (lo <= 0 && hi >= 0) stroke(b, l, lineY(0), right, lineY(0), '#789592')
      if (overlay) oldCoords = series(b, previous, true, l, ww, lineX, lineY)
      coords = series(b, v, false, l, ww, lineX, lineY)
      b.fillStyle = '#afc5cb'
      b.fillText(format(x0), l, h - 6)
      b.textAlign = 'right'
      b.fillText(format(x1), right, h - 6)
    }
    b.textAlign = 'right'
    b.fillStyle = '#afc5cb'
    b.fillText(v.kind, right, 16)
    if (previous) {
      const label =
        layer.value === 'overlay'
          ? 'Current and pinned'
          : crossed
            ? 'Crossings at ' + cut
            : layer.value === 'difference'
              ? 'Current minus pinned'
              : layer.value === 'previous'
                ? 'Pinned'
                : 'Current'
      if (b.measureText(title).width + b.measureText(label).width + 24 < widthForTitle)
        b.fillText(label, right - b.measureText(v.kind).width - 18, 16)
    }
    select(idx)
  }
  function select(i) {
    idx = clamp(i, 0, n - 1)
    slider.value = String(idx)
    const original = v.indices[idx]
    position.textContent = 'Index ' + original.toLocaleString('en-US')
    readout.textContent =
      (v.grid
        ? '(' + (original % v.grid.width) + ', ' + Math.floor(original / v.grid.width) + ')  '
        : '') +
      v.labels
        .map((label, j) => label + '[' + original + '] = ' + format(v.values[j][idx]))
        .join('   ')
    if (previous) {
      const exact = x => (x === null ? 'gap' : Object.is(x, -0) ? '-0' : String(x))
      const channels = current.labels.map((label, j) => {
        const now = current.values[j][idx],
          old = previous.values[j][idx],
          delta = difference[j][idx]
        const d =
          delta === null
            ? now === null || old === null
              ? 'gap'
              : 'out of range'
            : (delta > 0 ? '+' : '') + format(delta)
        return label + '[' + original + ']  ' + exact(old) + ' → ' + exact(now) + '  (' + d + ')'
      })
      const cell = v.grid
        ? 'Cell ' + (original % v.grid.width) + ', ' + Math.floor(original / v.grid.width) + '  '
        : ''
      readout.textContent =
        cell +
        channels.join('\n') +
        (crossed
          ? ' · ' +
            (flags[idx] === null
              ? 'gap'
              : flags[idx] === 1
                ? 'crossed up'
                : flags[idx] === -1
                  ? 'crossed down'
                  : 'same side')
          : '')
    }
    slider.setAttribute('aria-valuetext', readout.textContent)
    if (!base) return
    c.resetTransform()
    c.drawImage(base, 0, 0)
    c.scale(canvas.width / canvas.clientWidth, canvas.height / canvas.clientHeight)
    const old = oldCoords?.[idx]
    if (old) {
      dot(c, ...old, 7, '#162a30')
      dot(c, ...old, 5.5, '#bbadff')
    }
    const p = coords[idx]
    if (!p) return
    if (old) stroke(c, ...old, ...p, '#f9d1a2', 1.5)
    const [x, y] = p
    if (heat) {
      stroke(c, heat.left, y, heat.left + heat.w, y, '#ffffffaa')
      stroke(c, x, heat.top, x, heat.top + heat.h, '#ffffffaa')
      if (heat.sections) {
        const { columns, rows, width } = v.grid
        const column = idx % columns,
          row = Math.floor(idx / columns)
        section(
          heat.top,
          'Row ' + Math.floor(original / width),
          columns,
          column,
          i => row * columns + i,
          '#afde8b',
        )
        section(
          heat.top + heat.h * 0.52,
          'Column ' + (original % width),
          rows,
          row,
          i => i * columns + column,
          '#91dce8',
        )
      }
    } else {
      if (xy) stroke(c, 7, y, canvas.clientWidth - 7, y, '#ffffe778')
      stroke(c, x, 29, x, canvas.clientHeight - 27, '#fff4d899')
    }
    dot(c, x, y, 6, '#162a30')
    dot(c, x, y, 4, '#ff8150')
  }
  function stop() {
    cancelAnimationFrame(raf)
    raf = 0
    play.textContent = idx >= n - 1 ? 'Replay' : 'Play'
  }
  function begin() {
    if (n < 2) return
    if (raf) return stop()
    if (idx >= n - 1) select(0)
    const start = performance.now() - (3600 * idx) / (n - 1)
    play.textContent = 'Pause'
    function advance(t) {
      if (dead) return
      select(Math.max(idx, Math.floor(((n - 1) * (t - start)) / 3600)))
      if (idx < n - 1) raf = requestAnimationFrame(advance)
      else stop()
    }
    raf = requestAnimationFrame(advance)
  }
  const play = button(transport, 'Play', begin, 'play')
  transport.append(slider, position)
  main.append(bar, compare, canvas, measure, transport, hint, tools)
  function layout() {
    overlay = !!previous && layer.value === 'overlay'
    v =
      layer.value === 'previous'
        ? previous
        : layer.value === 'difference'
          ? { ...current, values: difference }
          : current
    if (crossed) v = { ...current, kind: current.grid ? 'heatmap' : 'bars', values: [flags] }
    const channel = xy ? 1 : 0
    const dual = overlay || layer.value === 'current' || layer.value === 'previous'
    ;[lo, hi] = limits(
      dual ? current.values[channel] : v.values[channel],
      v.kind === 'bars' || !dual,
      dual && previous ? previous.values[channel] : null,
    )
    ;[x0, x1] = limits(
      xy ? (dual ? current : v).values[0] : v.indices,
      false,
      dual && xy && previous ? previous.values[0] : null,
    )
    if (crossed) {
      lo = -1
      hi = 1
    }
    if (v.grid && layer.value === 'difference') {
      const size = Math.max(-lo, hi, 0)
      lo = -size
      hi = size
    }
    if (v.kind === 'path') {
      // Use the same length for both axes so circles stay round.
      const width =
          canvas.clientWidth -
          8 -
          Math.min(
            canvas.clientWidth * 0.24,
            Math.max(36, 10 + 7.25 * Math.max(format(lo).length, format(hi).length)),
          ),
        height = canvas.clientHeight - 59
      if (width > 0 && height > 0) {
        const ratio = Math.max((x1 - x0) / width, (hi - lo) / height)
        if (ratio > 0 && Number.isFinite(ratio)) {
          const cx = x0 * 0.5 + x1 * 0.5,
            cy = lo * 0.5 + hi * 0.5
          const next = [
            cx - (width * ratio) / 2,
            cx + (width * ratio) / 2,
            cy - (height * ratio) / 2,
            cy + (height * ratio) / 2,
          ]
          if (next.every(Number.isFinite)) [x0, x1, lo, hi] = next
        }
      }
    }
    markers.replaceChildren()
    const label = (title, id) => markers.append(element('span', title, id))
    if (overlay) {
      label('Current', 'now-key')
      label('Pinned', 'old-key')
    } else if (crossed) {
      label('Now at or above ' + cut, 'up')
      label('Now below ' + cut, 'down')
    } else if (previous && layer.value === 'difference') {
      if (v.grid || v.kind === 'bars') {
        label('Increase', 'up')
        label('Decrease', 'down')
      } else markers.textContent = 'Current minus pinned'
    } else if (previous) markers.textContent = 'Both runs use the same scale.'
    const dims = v.grid ? ' · ' + v.grid.width + ' × ' + v.grid.height : ''
    meta.textContent =
      (n === v.count
        ? n.toLocaleString('en-US') + ' samples'
        : n.toLocaleString('en-US') + ' of ' + v.count.toLocaleString('en-US') + ' samples') + dims
    hint.textContent =
      (v.grid
        ? 'Move across the grid or use the slider to read a cell.'
        : 'Move across the chart or use the slider to inspect a value.') +
      (n !== v.count ? ' This view samples evenly. A narrow spike may be missed.' : '') +
      (current.values.some(a => a.includes(null)) || previous?.values.some(a => a.includes(null))
        ? ' Gaps mark non-finite inputs. Two gaps cannot be compared.'
        : '') +
      (previous
        ? ' The readout shows the pinned value, the current value and their difference.'
        : '')
    canvas.setAttribute('aria-label', v.title + ', ' + meta.textContent)
    paint()
  }
  function choose(restore) {
    current = report.views[+pick.value]
    title.textContent = current.title
    n = current.indices.length
    xy = current.kind === 'path' || current.kind === 'scatter'
    stats = diff?.views[+pick.value]
    previous = stats?.status === 'matched' ? baseline.views[stats.previous] : null
    difference = previous
      ? current.values.map((a, j) =>
          a.map((y, i) => {
            const x = previous.values[j][i]
            const delta = y - x
            return x === null || y === null || !Number.isFinite(delta) ? null : delta
          }),
        )
      : null
    layer.replaceChildren()
    if (previous && !current.grid) layer.add(new Option('Both runs', 'overlay'))
    if (previous) layer.add(new Option('Difference', 'difference'))
    if (previous && !xy) layer.add(new Option('Threshold crossings', 'crossings'))
    layer.add(new Option('Current run', 'current'))
    if (previous) layer.add(new Option('Pinned run', 'previous'))
    layer.hidden = row.hidden = !previous
    cut = restore?.threshold ?? options.threshold ?? 0.5
    if (stats?.crossings) layer.value = 'crossings'
    if (restore && [...layer.options].some(o => o.value === restore.layer))
      layer.value = restore.layer
    const center = current.grid
      ? Math.floor(current.grid.rows / 2) * current.grid.columns +
        Math.floor(current.grid.columns / 2)
      : 0
    const point = restore?.index ?? stats?.first
    idx = point == null ? center : Math.max(0, current.indices.indexOf(point))
    play.disabled = slider.disabled = n < 2
    slider.max = String(n - 1)
    switchLayer(restore)
  }
  function switchLayer(restore) {
    stop()
    cutoff.hidden = layer.value !== 'crossings'
    threshold.value = String(cut)
    flags = null
    crossed = null
    if (!cutoff.hidden) {
      flags = []
      crossed = countCrossings(previous, current, cut, flags)
      const total = crossed.up + crossed.down
      changes.textContent =
        total.toLocaleString('en-US') +
        ' of ' +
        (n - crossed.gaps).toLocaleString('en-US') +
        ' pairs crossed ' +
        cut
      note.textContent =
        crossed.up +
        ' crossed up and ' +
        crossed.down +
        ' crossed down.' +
        (crossed.first === null ? '' : ' First crossing at index ' + crossed.first + '.') +
        (crossed.gaps ? ' Excluded ' + crossed.gaps + ' gaps.' : '')
      if (!restore && crossed.first !== null) idx = current.indices.indexOf(crossed.first)
      seek.hidden = !total
      peak.hidden = true
    } else if (previous) {
      const size = n.toLocaleString('en-US')
      changes.textContent = stats.changed
        ? stats.changed.toLocaleString('en-US') + ' of ' + size + ' samples changed'
        : stats.gaps
          ? 'No differences in the recorded numbers'
          : n === current.count
            ? 'All ' + size + ' samples match'
            : 'All ' + size + ' recorded samples match'
      const points = []
      if (stats.changed) points.push('First change at index ' + stats.first + '.')
      if (stats.peak) {
        const { index, channel, overflow, size } = stats.peak
        points.push(
          overflow
            ? 'The difference at index ' +
                index +
                ' exceeds the numeric range. Its plot and CSV cells are blank.'
            : 'Largest change · ' +
                format(size) +
                ' at ' +
                (xy ? current.labels[channel] + '[' + index + ']' : 'index ' + index) +
                '.',
        )
      }
      if (stats.gaps) points.push('Samples with gaps · ' + stats.gaps + '.')
      note.textContent = points.join(' ')
      seek.hidden = !stats.changed
      peak.hidden = !stats.peak
    } else if (stats) {
      changes.textContent = stats.status === 'added' ? 'New chart' : 'Cannot compare these charts'
      note.textContent = stats.reason ?? 'The pinned run has no chart with this name.'
    }
    note.hidden = !note.textContent
    stop()
    layout()
  }
  layer.onchange = () => switchLayer()
  canvas.onpointermove = e => {
    if (!raf && e.pointerType !== 'touch') point(e)
  }
  canvas.onclick = e => {
    stop()
    point(e)
  }
  function point(e) {
    if (!coords?.length) return
    if (heat) {
      const x = (e.offsetX - heat.left) / heat.w,
        y = (e.offsetY - heat.top) / heat.h
      let col = Math.floor(x * v.grid.columns),
        row = Math.floor(y * v.grid.rows)
      if (
        heat.sections &&
        e.offsetX >= heat.left + heat.w + 48 &&
        e.offsetX <= canvas.clientWidth - 12 &&
        y >= 0 &&
        y <= 1
      ) {
        const fraction =
          (e.offsetX - heat.left - heat.w - 48) / (canvas.clientWidth - heat.left - heat.w - 60)
        if (y < 0.5) {
          row = Math.floor(idx / v.grid.columns)
          col = Math.round(fraction * (v.grid.columns - 1))
        } else {
          col = idx % v.grid.columns
          row = Math.round(fraction * (v.grid.rows - 1))
        }
      }
      const hit = col >= 0 && col < v.grid.columns && row >= 0 && row < v.grid.rows
      canvas.style.cursor = hit ? 'crosshair' : 'default'
      if (hit) select(row * v.grid.columns + col)
      return
    }
    canvas.style.cursor = 'crosshair'
    let near = Infinity,
      at = -1
    for (let i = 0; i < n; i++) {
      const p = coords[i]
      if (!p) continue
      const dx = e.offsetX - p[0],
        dy = xy || v.grid ? e.offsetY - p[1] : 0
      const distance = dx * dx + dy * dy
      if (distance < near) {
        near = distance
        at = i
      }
    }
    if (at >= 0) select(at)
  }
  slider.oninput = () => {
    select(+slider.value)
    stop()
  }
  pick.onchange = () => choose()
  const resize = new ResizeObserver(() => {
    if (!dead) layout()
  })
  resize.observe(canvas)
  choose(focus)
  return () => {
    dead = true
    stop()
    resize.disconnect()
    base = null
    coords = oldCoords = difference = flags = null
    root.replaceChildren()
  }
}

export async function viewsHTML(report, options = {}) {
  const data = JSON.stringify(prepare(report, options), (_, x) => (Object.is(x, -0) ? '-0' : x))
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
  const script =
    '(' +
    renderViews.toString() +
    ')(document.querySelector("main"),...JSON.parse(document.getElementById("data").textContent),' +
    countCrossings.toString() +
    ')'
  const bytes = new TextEncoder().encode(script.replace(/\r\n?/g, '\n'))
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const digest = btoa(String.fromCharCode(...hash))
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest}'; style-src 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'"><meta name="referrer" content="no-referrer"><title>Veyra views</title><body style="margin:0;background:#101b22"><main></main><script type="application/json" id="data">${data}</script><script>${script}</script></body></html>`
}
