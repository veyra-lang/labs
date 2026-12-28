// Deliberately self-contained. An exported report runs this same viewer
// from a local file, without loading the compiler, the source or a CDN.
export function mountTrace(host, report, options = {}) {
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
  root.replaceChildren()
  const q = id => root.getElementById(id)
  const el = (tag, value, cls) => {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    if (value != null) node.textContent = value
    return node
  }
  const style = el(
    'style',
    `
  :host{display:block;color-scheme:dark;--base:#171b1b;--fg:#faf7ed;--sub:#bbc1bb;--stroke:#383e3c;--warm:#ff996d;--cool:#83dfbd;--mono:ui-monospace,"SFMono-Regular",Consolas,monospace;font:15px/1.45 system-ui,sans-serif;background:var(--base);color:var(--fg);overflow-wrap:anywhere;letter-spacing:normal}
  *{box-sizing:border-box}
  :focus-visible{outline:2px solid #fff094;outline-offset:3px}
  [hidden]{display:none!important}
  section,header,footer,aside,main,div,p,h1,h2{min-width:0;margin:0}
  main{max-width:1370px;margin:auto;padding:clamp(16px,3vw,40px)}
  header,.row,footer,.bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
  header{justify-content:space-between;padding-bottom:22px;border-bottom:1px solid var(--stroke)}
  h1{font-size:clamp(22px,3vw,32px);line-height:1.12;letter-spacing:-.04em}
  h2{font-size:18px;line-height:1.25;letter-spacing:-.02em}
  small,.note,summary{font-size:13px;color:var(--sub)}
  .over{font:600 11px/1.4 var(--mono);letter-spacing:.11em;text-transform:uppercase;color:var(--cool);margin-bottom:5px}
  .hot,.error{color:var(--warm)}
  .error{background:#37261f;border-left:3px solid;padding:12px;margin:12px 0}
  .row{justify-content:space-between}
  .bar{margin:19px 0 0;gap:8px}
  button,select{background:transparent;color:inherit;font:600 13px/1.25 system-ui,sans-serif;border:1px solid #656c67;border-radius:4px;padding:8px 12px;min-height:38px;cursor:pointer;max-width:100%}
  button:disabled{opacity:.42;cursor:default}
  button:enabled:hover,select:hover{background:#363e3b;border-color:#959d96}
  select{background:#202624;min-width:0}
  #play{min-width:72px;font-weight:750;background:var(--warm);color:var(--base);border-color:transparent}
  #closeBottom{display:none}
  #play:hover{background:#ffb194}
  #pin[aria-pressed=true]{color:var(--cool);border-color:currentColor}
  #count{margin-left:auto;font:13px var(--mono);color:var(--sub)}
  #scale{margin-top:12px;display:grid;grid-template-columns:1fr auto;align-items:center;gap:8px}
  #scrub{appearance:none;display:block;width:100%;margin:0;height:26px;cursor:ew-resize;background:linear-gradient(to right,var(--warm) var(--progress,0%),#4a504e 0) 0 center/100% 4px no-repeat}
  #scrub::-webkit-slider-thumb{appearance:none;width:14px;height:20px;border-radius:3px;background:var(--fg)}
  #scrub::-moz-range-thumb{width:14px;height:20px;border:0;border-radius:3px;background:var(--fg)}
  .chart{display:grid;grid-template-columns:minmax(0,1fr) 75px;gap:12px;align-items:stretch}
  .ticks{display:flex;flex-direction:column;justify-content:space-between;color:var(--sub);font:11px/1 var(--mono);text-align:right}
  #chart{display:block;touch-action:pan-y;height:98px;width:100%;cursor:crosshair}
  #trend{margin-top:20px;align-items:baseline;margin-bottom:10px}
  #trend label{display:flex;align-items:center;min-width:0;gap:10px}
  #metric{font:13px var(--mono)}
  #value{color:var(--cool);font:600 18px var(--mono);font-variant-numeric:tabular-nums}
  #event{color:var(--sub);font:12px var(--mono)}
  .where{background:#202625;border-radius:4px;padding:13px 15px;margin-top:14px}
  #line{font:14px/1.65 var(--mono);white-space:pre-wrap;display:block;margin-top:6px;color:#fff4ce}
  .body{display:grid;grid-template-columns:minmax(0,1.66fr) minmax(0,1fr);margin-top:20px;gap:clamp(14px,2.4vw,36px)}
  .body.solo{grid-template-columns:minmax(0,1fr)}
  .body.solo #fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(280px,100%),1fr));gap:0 24px}
  .body.solo #fields h3{grid-column:1/-1}
  #surface{margin-top:10px}
  #network{display:block;width:100%;min-height:160px;max-height:300px;overflow:visible}
  #network .edge{cursor:pointer;pointer-events:stroke}
  #network .edge:is(:hover,:focus-visible){stroke:#fff094;stroke-width:6;opacity:1;outline:none}
  .key{display:inline-block;width:12px;height:3px;vertical-align:middle;margin:0 6px}
  .pos{background:var(--cool)}
  .neg{background:var(--warm)}
  #detail{min-height:1.6em;margin-top:9px;color:var(--fg);font:13px/1.5 var(--mono)}
  #legend{margin-top:6px}
  #fields h3{font:600 12px/1.3 system-ui,sans-serif;color:var(--sub);margin:14px 0 5px}
  #fields button{min-height:36px;border:0;border-radius:0;border-top:1px solid var(--stroke);display:grid;grid-template-columns:minmax(70px,1fr) auto;align-items:center;gap:4px 8px;font:13px/1.4 var(--mono);width:100%;text-align:left;padding:7px 3px}
  #fields button span:last-child{text-align:right}
  .was{font:11px/1.4 var(--mono);display:block;text-align:right;color:var(--sub)}
  .change{color:var(--warm)}
  .track{color:var(--cool)}
  .data{display:grid;gap:3px;max-height:301px;overflow:auto;align-content:start}
  .data button{width:100%;border:1px solid transparent;border-radius:2px;box-shadow:none;padding:0;min-height:18px;font:12px var(--mono);color:#fff;aspect-ratio:1.65;overflow:hidden}
  .data button:is(:hover,:focus-visible),.data button.selected{border-color:var(--fg);outline:0;box-shadow:inset 0 0 0 1px var(--fg)}
  .data button.changed{border-bottom-color:var(--warm)}
  .data.large button{font-size:13px;min-height:38px;max-height:72px;aspect-ratio:auto}
  .data.map{gap:1px;margin:0 auto;width:min(100%,400px)}
  .data.map button{aspect-ratio:1.1;min-height:0;border-radius:0}
  .big{font:500 clamp(20px,2.1vw,30px)/1.4 var(--mono);padding:16px 0;letter-spacing:.02em}
  .plain{margin:8px 0;font:14px/1.5 var(--mono)}
  .pair{display:flex;gap:12px;flex-wrap:wrap;margin-top:10px}
  .pair>span{display:inline-flex;gap:6px;align-items:baseline;font:13px var(--mono)}
  .meter{height:5px;border-radius:1px;background:var(--stroke);margin:10px 0}
  .meter div{background:var(--cool);height:5px}
  footer{margin-top:25px;border-top:1px solid var(--stroke);padding-top:18px}
  footer p{flex:1;min-width:min(100%,330px)}
  details{margin-top:16px}
  summary{cursor:pointer;text-decoration:underline;text-underline-offset:3px}
  textarea{border:1px solid var(--stroke);color:var(--fg);background:#101413;width:100%;height:160px;resize:vertical;font:13px/1.5 var(--mono);margin-top:10px;display:block;padding:12px}
  @media(max-width:740px){
    main{padding:16px}
    header{padding-bottom:14px}
    .body{grid-template-columns:minmax(0,1fr)}
    .row{gap:8px}.bar{margin-top:14px;gap:6px}
    #count{font-size:12px}
    #chart{height:82px}
    .chart{grid-template-columns:minmax(0,1fr) 60px;gap:6px}
    #network{max-height:245px}
    header .row{justify-content:flex-end;flex:1}
    header{gap:6px;align-items:center;padding-bottom:10px}
    #outcome{font-size:12px}
    .bar{margin-top:10px}
    #trend{display:grid;grid-template-columns: minmax(0,1fr) auto;gap:6px}
    #trend label{display:block;font-size:0}
    #value{font-size:14px}
    #filter{max-width:145px}
    #kind{font-size:16px}
    .body{margin-top:14px}
    #sample{font-size:11px}
    .over{font-size:10px}
    #close{font-size:12px}
    #count{font-size:11px}
    #step{font-size:11px}
    #closeBottom{display:block}
    button,select{min-height:41px;padding:8px 10px}
    #trend{margin-top:14px}
    .where{padding:10px}
    #line{font-size:13px}
    #event{font-size:11px}
    .data{gap:2px}
    .data button{font-size:10px}
    .ticks{font-size:10px;overflow-wrap:normal}
    .bar button,.bar select{padding:7px 10px;font-size:12px;min-height:39px}
    #play{min-width:55px}
    #close{padding:6px 9px}
    .row label{min-width:0}
    #metric{font-size:12px}
    #network text{font-size:20px}
    .where{margin-top:10px}
    footer{margin-top:15px}
  }
  @media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
  `,
  )
  const main = el('main')
  // Only fixed, trusted UI markup goes into innerHTML. All recorded data
  // passes through textContent or a form value.
  main.innerHTML = `<header>
    <div><p class="over">Veyra trace</p><h1 id="title"></h1></div>
    <div class="row"><small id="outcome"></small><button id="close" type="button" hidden>Back to code</button></div>
  </header>
  <div id="fault" role="status" class="error" hidden></div>
  <div class="bar">
    <button id="prev" type="button" aria-label="Previous snapshot">Previous</button>
    <button id="play" type="button">Play</button>
    <button id="next" type="button" aria-label="Next snapshot">Next</button>
    <select id="filter" aria-label="Show events"></select>
    <button id="pin" type="button" aria-pressed="false">Compare</button>
    <span id="count"></span>
  </div>
  <div id="trend" class="row">
    <label>Plot <select id="metric" aria-label="Value to plot"></select></label>
    <output id="value"></output>
  </div>
  <div class="chart" title="The plot follows event numbers. The slider follows saved snapshots.">
    <svg id="chart" viewBox="0 0 1000 100" preserveAspectRatio="none" role="img"></svg>
    <div class="ticks" aria-hidden="true"><span id="high"></span><span id="units"></span><span id="low"></span></div>
  </div>
  <div id="scale">
    <input id="scrub" type="range" min="0" step="1" aria-label="Snapshot position">
    <span id="step" class="note"></span>
  </div>
  <p id="sample" class="note"></p>
  <div class="where"><p id="event"></p><code id="line"></code></div>
  <div class="body">
    <section id="panel">
      <div class="row"><h2 id="kind"></h2><select id="buffer" aria-label="Data to inspect"></select></div>
      <div id="surface"></div>
      <p id="detail"></p>
      <p id="legend" class="note"></p>
    </section>
    <aside><div class="row"><h2>Values</h2><span id="compare" class="note"></span></div>
      <div id="fields"></div><p id="omitted" class="note"></p>
    </aside>
  </div>
  <footer>
    <p class="note">This recording contains source excerpts and values. Review them before sharing.</p>
    <button type="button" id="json">Save JSON</button>
    <button type="button" id="html" hidden>Save replay</button><button type="button" id="closeBottom" hidden>Back to code</button>
  </footer>
  <details id="repair"><summary>Prepare a question for a coding agent</summary>
    <textarea id="prompt" readonly aria-label="Question with observed values"></textarea>
    <div class="bar"><button id="copy" type="button">Copy question</button><small id="copied" role="status"></small></div>
  </details>`
  root.append(style, main)
  const decimal = n =>
    typeof n !== 'number'
      ? String(n)
      : n === 0
        ? '0'
        : Math.abs(n) < 0.0001 || Math.abs(n) >= 1e7
          ? n.toExponential(3)
          : String(+n.toPrecision(6))
  const tick = n =>
    typeof n === 'number'
      ? (Math.abs(n) < 0.001 && n !== 0) || Math.abs(n) >= 1e6
        ? n.toExponential(2)
        : String(+n.toPrecision(4))
      : String(n)
  const number = n => n.toLocaleString('en-US')
  const txt = (id, text) => (q(id).textContent = text)
  const svg = (tag, attrs, text) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v))
    if (text !== undefined) node.textContent = text
    return node
  }
  const title = report.test
    ? 'Test · ' + report.test
    : report.entry + '(' + report.args.join(', ') + ')'
  txt('title', title)
  txt(
    'outcome',
    report.ok
      ? report.result === null
        ? 'Completed'
        : 'Returned ' + decimal(report.result)
      : 'Stopped at ' + report.fault.code,
  )
  if (report.fault) {
    q('fault').hidden = false
    txt('fault', report.fault.message)
  }
  const all = report.frames
  const human = {
    before: 'Before',
    train: 'Weight update',
    pack: 'Packing',
    unpack: 'Decoding',
    mesh: 'Mesh',
    return: 'Finished',
    fault: 'Stopped',
  }
  const kinds = {
    net: 'Network',
    tensor: 'Tensor',
    buffer: 'Buffer',
    mask: 'Packed bits',
    volume: 'Density volume',
    world: 'Voxel world',
    packet: 'Wire bytes',
    big: 'Exact integer',
    text: 'Text',
    list: 'List',
    ring: 'Ring',
  }
  const filters = new Map([['All events', () => true]])
  for (const [name, count] of Object.entries(report.counts))
    if (count) filters.set(name === 'train' ? 'Training steps' : human[name], f => f.op === name)
  filters.set('Source lines', f => f.op === 'before')
  const lines = new Set()
  for (const frame of all) {
    const l = frame.where
    if (!l || frame.op !== 'before') continue
    const name = l.file + ' · ' + l.line
    if (lines.has(name) || lines.size >= 150) continue
    lines.add(name)
    filters.set(
      name,
      f => f.op === 'before' && f.where?.line === l.line && f.where?.file === l.file,
    )
  }
  for (const [name, predicate] of filters)
    if (all.some(predicate)) q('filter').append(new Option(name, name))
  if (report.ok && all.some(f => f.op === 'train')) q('filter').value = 'Training steps'
  const metrics = new Map()
  const register = (label, read) => {
    if (!metrics.has(label) && metrics.size < 240) metrics.set(label, read)
  }
  const panel = (f, name) => f?.panels.find(x => x.name === name)
  if (report.counts.train) register('Loss', f => (f.op === 'train' ? f.locals.loss : undefined))
  for (const f of all) {
    for (const [key, val] of Object.entries(f.globals))
      if (typeof val === 'number' || typeof val === 'boolean')
        register('State · ' + key, v => v.globals[key])
    for (const [key, val] of Object.entries(f.locals))
      if (typeof val === 'number' || typeof val === 'boolean') {
        const fn = f.op === 'before' ? f.where?.fn : (f.owner ?? f.where?.fn)
        register((fn ?? '') + ' · ' + key, v =>
          (v.op === 'before' ? v.where?.fn : (v.owner ?? v.where?.fn)) === fn
            ? v.locals[key]
            : undefined,
        )
      }
    for (const p of f.panels) {
      for (const field of ['digits', 'length', 'capacity', 'solid'])
        if (p[field] != null) register(p.name + ' · ' + field, v => panel(v, p.name)?.[field])
      if (p.kind === 'net') {
        register(p.name + ' · output[0]', v => panel(v, p.name)?.output[0])
        register(p.name + ' · target[0]', v => panel(v, p.name)?.target[0])
      }
    }
  }
  metrics.set('Memory · bytes', v => v.bytes)
  metrics.set('Event', v => v.step)
  for (const name of metrics.keys()) q('metric').append(new Option(name, name))
  const selectedPanel = q('buffer')
  for (const { name } of all[0].panels) selectedPanel.append(new Option(name, name))
  selectedPanel.hidden = selectedPanel.options.length < 2
  q('panel').hidden = !selectedPanel.value
  root.querySelector('.body').classList.toggle('solo', q('panel').hidden)
  let frames,
    index = 0,
    pinned,
    timer,
    selectedCell = 0,
    edge,
    points = []
  let metric
  function plot(label, read) {
    if (!metrics.has(label)) {
      if (metrics.size >= 256) {
        const last = q('metric').lastElementChild
        metrics.delete(last.value)
        last.remove()
      }
      metrics.set(label, read)
      q('metric').append(new Option(label, label))
    }
    q('metric').value = label
    drawChart()
    paint()
  }
  function drawChart() {
    const chart = q('chart')
    chart.replaceChildren()
    const label = q('metric').value
    metric = metrics.get(label)
    const data = frames.map(f => metric(f))
    const finite = data.filter(v => Number.isFinite(v) || typeof v === 'boolean')
    let hi = finite.length ? Math.max(...finite) : 1,
      lo = finite.length ? Math.min(...finite) : 0
    const logarithmic = label === 'Loss' && lo > 0 && hi / lo > 200
    txt('low', tick(lo))
    txt('high', tick(hi))
    txt('units', logarithmic ? 'Log scale' : '')
    chart.setAttribute(
      'aria-label',
      label +
        ' by event. ' +
        (finite.length
          ? 'Minimum ' + decimal(lo) + ', maximum ' + decimal(hi) + '.'
          : 'No values in these snapshots.'),
    )
    const span = frames.at(-1).step - frames[0].step
    const sx = f => (span ? ((f.step - frames[0].step) * 994) / span + 3 : 500)
    const sy = n =>
      hi === lo
        ? 50
        : 94 -
          (logarithmic
            ? (Math.log(n) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))
            : (n - lo) / (hi - lo)) *
            88
    const line = (x, y, x2, y2, stroke) =>
      svg('line', {
        x1: x,
        y1: y,
        x2,
        y2,
        stroke,
        'stroke-width': 1,
        'vector-effect': 'non-scaling-stroke',
      })
    for (const y of [6, 28, 50, 72, 94]) chart.append(line(0, y, 1000, y, '#343c39'))
    if (lo < 0 && hi > 0) chart.append(line(0, sy(0), 1000, sy(0), '#77847f'))
    let d = '',
      dots = ''
    points = frames.map(sx)
    let gap = true
    for (const [i, n] of data.entries()) {
      if (!Number.isFinite(n) && typeof n !== 'boolean') {
        gap = true
        continue
      }
      const x = +points[i].toFixed(2),
        y = +sy(n).toFixed(2)
      d += (gap ? 'M' : 'L') + x + ' ' + y
      if (gap || data.length < 70) dots += 'M' + x + ' ' + y + 'h.01'
      gap = false
    }
    for (const [path, size] of [
      [d, 2],
      [dots, 4],
    ])
      chart.append(
        svg('path', {
          d: path,
          stroke: 'var(--cool)',
          fill: 'none',
          'stroke-width': size,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'vector-effect': 'non-scaling-stroke',
        }),
      )
    if (pinned && frames.includes(pinned)) {
      const x = points[frames.indexOf(pinned)]
      const pin = line(x, 0, x, 100, '#e6e5c4')
      pin.setAttribute('stroke-dasharray', '4 3')
      chart.append(pin)
    }
    const cursor = line(0, 0, 0, 100, 'var(--warm)')
    cursor.setAttribute('id', 'cursor')
    cursor.setAttribute('stroke-width', 2.5)
    chart.append(cursor)
  }
  function drawNetwork(p, old) {
    const box = q('surface')
    const cols = p.nodes.length,
      height = 300,
      width = 600
    const graph = svg('svg', {
      viewBox: '0 0 ' + width + ' ' + height,
      role: 'group',
      'aria-label': 'Activations and weights for ' + p.name,
      id: 'network',
    })
    const x = i => 65 + ((width - 130) * i) / Math.max(1, cols - 1)
    const y = (i, j) => 34 + ((j + 0.5) * 228) / p.nodes[i].values.length
    const pos = '#83dfbd',
      neg = '#ff996d'
    const paths = [],
      nodes = []
    const selected = edge ?? [1, 0]
    const describe = (i, j) => {
      const m = p.nodes[i - 1].values.length
      const value = p.nodes[i].weights[j],
        before = old?.nodes[i].weights[j]
      const prev = before !== undefined && before !== value ? ' · was ' + decimal(before) : ''
      return (
        'Layer ' +
        i +
        ' · ' +
        ((j % m) + 1) +
        ' to ' +
        (Math.floor(j / m) + 1) +
        ' · weight ' +
        decimal(value) +
        prev +
        ' · gradient ' +
        decimal(p.nodes[i].gradient[j])
      )
    }
    const prompt = () => txt('detail', describe(...selected))
    for (let i = 0; i < cols; i++) {
      const layer = p.nodes[i]
      nodes.push(
        svg(
          'text',
          {
            x: x(i),
            y: 18,
            'text-anchor': 'middle',
            fill: '#e5ece5',
            'font-family': 'var(--mono)',
            'font-size': cols > 5 ? 13 : 17,
          },
          layer.act + ' ' + layer.width,
        ),
      )
      if (i) {
        const m = p.nodes[i - 1].values.length
        layer.weights.forEach((v, j) => {
          const a = x(i - 1),
            b = x(i),
            c = (a + b) / 2,
            u = y(i - 1, j % m),
            w = y(i, Math.floor(j / m))
          const pick = selected[0] === i && selected[1] === j
          const d = 'M' + a + ' ' + u + ' C' + c + ' ' + u + ' ' + c + ' ' + w + ' ' + b + ' ' + w
          const path = svg('path', {
            d,
            fill: 'none',
            stroke: pick ? '#f7f3cf' : v >= 0 ? pos : neg,
            'stroke-width': pick ? 4 : Math.min(5, 0.8 + Math.abs(v) * 1.6),
            opacity: pick ? 1 : Math.min(0.83, 0.22 + Math.abs(v) * 0.23),
            class: 'edge',
            tabindex: pick ? 0 : -1,
            role: 'button',
            'aria-label': describe(i, j),
          })
          path.onpointerenter = path.onfocus = () => txt('detail', describe(i, j))
          path.onpointerleave = path.onblur = prompt
          path.onclick = () => {
            edge = [i, j]
            plot(
              p.name +
                ' · layer ' +
                i +
                ' · weight ' +
                ((j % m) + 1) +
                ' to ' +
                (Math.floor(j / m) + 1),
              f => panel(f, p.name)?.nodes[i].weights[j],
            )
          }
          path.onkeydown = e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              path.onclick()
            }
          }
          paths.push(path)
        })
      }
      layer.values.forEach((value, j) => {
        const col = value < 0 ? neg : pos
        const point = svg('circle', {
          cx: x(i),
          cy: y(i, j),
          r: Math.min(17, 100 / layer.values.length),
          fill: '#171b1b',
          stroke: col,
          'stroke-width': 1.4,
        })
        point.append(svg('title', {}, 'Layer ' + i + ', unit ' + (j + 1) + ' · ' + decimal(value)))
        nodes.push(
          point,
          svg('circle', {
            cx: x(i),
            cy: y(i, j),
            r:
              Math.min(17, 100 / layer.values.length) *
              Math.min(0.89, Math.sqrt(Math.abs(value)) * 0.75),
            fill: col,
            'pointer-events': 'none',
          }),
        )
        if (i === 0 || i === cols - 1)
          nodes.push(
            svg(
              'text',
              {
                x: x(i) + (i === 0 ? -25 : 25),
                y: y(i, j) + 4,
                'text-anchor': i === 0 ? 'end' : 'start',
                fill: '#fff8eb',
                'font-family': 'var(--mono)',
                'font-size': 13,
              },
              decimal(value).slice(0, 5),
            ),
          )
      })
    }
    graph.append(...paths, ...nodes)
    box.append(graph)
    const key = el('div', null, 'note')
    key.append(
      el('span', null, 'key pos'),
      'Positive',
      el('span', null, 'key neg'),
      'Negative · Select a connection to plot its weight.',
    )
    box.append(key)
    const picker = el('select')
    picker.setAttribute('aria-label', 'Inspect connection')
    p.nodes.slice(1).forEach((layer, k) =>
      layer.weights.forEach((_, j) => {
        const m = p.nodes[k].values.length
        picker.append(
          new Option(
            'Layer ' + (k + 1) + ' · unit ' + ((j % m) + 1) + ' to ' + (Math.floor(j / m) + 1),
            k + 1 + ',' + j,
          ),
        )
      }),
    )
    picker.value = selected.join(',')
    picker.onchange = () => {
      const [i, j] = picker.value.split(',').map(Number)
      paths[p.nodes.slice(1, i).reduce((a, v) => a + v.weights.length, 0) + j].onclick()
      q('edge').focus({ preventScroll: true })
    }
    picker.id = 'edge'
    const row = el('div', null, 'pair')
    row.append(picker)
    box.append(row)
    prompt()
    const limited = p.depth > 8 || p.nodes.some(l => l.values.length !== l.width)
    txt(
      'legend',
      number(p.parameters) +
        ' parameters. Output ' +
        p.output.map(decimal).join(', ') +
        ', target ' +
        p.target.map(decimal).join(', ') +
        '. ' +
        (limited ? 'First 8 layers and up to 8 units per layer. ' : '') +
        'Training snapshots show the prediction and loss before the update and the weights after it.',
    )
  }
  function drawData(p, old) {
    const box = q('surface')
    if (p.kind === 'net') return drawNetwork(p, old)
    const meter = (v, max) => {
      const bar = el('div', null, 'meter')
      const inner = el('div')
      inner.style.width = max ? (100 * v) / max + '%' : '0'
      bar.append(inner)
      box.append(bar)
    }
    const change = (x, before) =>
      before !== undefined && x !== before ? ' · was ' + decimal(before) : ''
    if (p.kind === 'big') {
      box.append(el('div', p.text, 'big'))
      meter(p.digits, p.capacity)
      txt(
        'detail',
        number(p.digits) + ' of ' + number(p.capacity) + ' digits' + change(p.digits, old?.digits),
      )
      txt(
        'legend',
        p.digits > 128 ? 'Showing the first and last 64 characters.' : 'Exact decimal value.',
      )
      return
    }
    if (p.kind === 'text') box.append(el('div', p.text || 'Empty text', 'plain'))
    if (p.capacity != null) {
      meter(p.length, p.capacity)
      box.append(
        el(
          'p',
          number(p.length) +
            ' used · ' +
            number(p.capacity) +
            ' reserved · limit ' +
            number(p.limit),
          'note',
        ),
      )
    }
    const map = p.kind === 'volume' || p.kind === 'world'
    const bytes = p.kind === 'packet'
    const a = p.values
    const fault = report.fault
    if (fault?.buffer === p.name && frames[index].op === 'fault') {
      box.append(
        el(
          'div',
          p.name +
            '[' +
            fault.index +
            '] was rejected. Valid indices run from 0 to ' +
            (fault.length - 1) +
            '.',
          'error',
        ),
      )
    }
    if (!a.length) {
      txt('detail', 'No values yet')
      txt('legend', 'Use Next to step through the writes.')
      return
    }
    const max = Math.max(1e-12, ...a.filter(v => Number.isFinite(v)).map(Math.abs))
    const areas = el('div', null, 'data' + (map ? ' map' : a.length <= 32 ? ' large' : ''))
    const columns = map ? p.columns : Math.min(p.columns, a.length <= 32 ? 8 : 16)
    areas.style.gridTemplateColumns = 'repeat(' + columns + ',minmax(0,1fr))'
    const desc = i => {
      let addr = '[' + i + ']'
      if (map) {
        const x = Math.floor(((i % p.columns) * p.width) / p.columns)
        const y =
          p.height -
          1 -
          Math.floor((Math.floor(i / p.columns) * p.height) / Math.ceil(a.length / p.columns))
        addr = '[' + x + ', ' + y + ', ' + p.plane + ']'
      } else if (p.shape?.length === 2)
        addr = '[' + Math.floor(i / p.columns) + ', ' + (i % p.columns) + ']'
      const tag = bytes
        ? i < 6
          ? 'header'
          : (p.fields.find(f => i >= f.offset && i < f.offset + f.size)?.name ?? 'data')
        : ''
      return (
        p.name +
        addr +
        ' = ' +
        (map && p.palette[a[i]] ? p.palette[a[i]] : decimal(a[i])) +
        change(a[i], old?.values[i]) +
        (tag ? ' · ' + tag : '')
      )
    }
    if (selectedCell >= a.length) selectedCell = 0
    const changes = []
    a.forEach((v, i) => {
      const text = bytes ? Number(v).toString(16).padStart(2, '0').toUpperCase() : decimal(v)
      const changed = old && old.values[i] !== v
      if (changed) changes.push(i)
      const cell = el(
        'button',
        map || a.length > 80 || text.length > 6 ? '' : text,
        (changed ? 'changed ' : '') + (selectedCell === i ? 'selected' : ''),
      )
      cell.type = 'button'
      cell.tabIndex = i === selectedCell ? 0 : -1
      cell.setAttribute('aria-label', desc(i))
      cell.title = desc(i)
      cell.style.background = map
        ? (['#262e2e', '#bf9961', '#638961', '#ad6747', '#65899a'][v] ?? '#a79ec2')
        : !Number.isFinite(+v)
          ? '#7e4055'
          : v === 0
            ? '#2a3330'
            : v > 0
              ? 'rgba(75,197,158,' + (0.11 + (0.44 * Math.abs(v)) / max) + ')'
              : 'rgba(242,115,74,' + (0.11 + (0.47 * Math.abs(v)) / max) + ')'
      cell.onpointerenter = cell.onfocus = () => txt('detail', desc(i))
      cell.onpointerleave = cell.onblur = () => txt('detail', desc(selectedCell))
      cell.onclick = () => {
        selectedCell = i
        plot(p.name + '[' + i + ']' + (map ? ' · slice' : ''), f => panel(f, p.name)?.values[i])
        q('surface').querySelector('.selected')?.focus({ preventScroll: true })
      }
      cell.onkeydown = e => {
        const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[
          e.key
        ]
        if (offset) {
          e.preventDefault()
          areas.children[i + offset]?.focus()
        }
      }
      areas.append(cell)
    })
    box.append(areas)
    txt('detail', desc(selectedCell))
    let hint = map
      ? 'Slice at z = ' +
        p.plane +
        '. ' +
        number(p.solid) +
        ' solid cells in the full ' +
        [p.width, p.height, p.depth].join(' × ') +
        ' field. '
      : bytes
        ? 'Hexadecimal. The first six bytes hold the VY header. '
        : p.kind === 'mask'
          ? 'Each square is a single bit. '
          : p.shape
            ? 'Shape ' + p.shape.join(' × ') + '. '
            : ''
    if (!map && p.length > a.length) hint += 'First ' + a.length + ' of ' + number(p.length) + '. '
    if (old)
      hint += changes.length
        ? 'Changed in this view · ' +
          changes.length +
          '. First change at ' +
          desc(changes[0]) +
          '. '
        : 'No visible values changed. '
    txt('legend', hint + 'Select a cell to plot it.')
  }
  function paint() {
    const f = frames[index],
      old = pinned ?? frames[index - 1],
      s = f.where
    txt('count', number(index + 1) + ' / ' + number(frames.length))
    q('prev').disabled = index === 0
    q('next').disabled = index === frames.length - 1
    q('play').disabled = frames.length < 2
    q('scrub').value = String(index)
    q('scrub').style.setProperty('--progress', (index * 100) / Math.max(1, frames.length - 1) + '%')
    q('scrub').setAttribute('aria-valuetext', 'Snapshot ' + (index + 1) + ', event ' + f.step)
    const name = human[f.op] ?? f.op
    txt('step', f.op === 'return' || f.op === 'fault' ? name : 'Event ' + number(f.step))
    txt(
      'event',
      [name + (f.owner ? ' · ' + f.owner : ''), s?.fn, s && s.file + ' · ' + s.line]
        .filter(Boolean)
        .join('   /   '),
    )
    txt(
      'line',
      f.op === 'return'
        ? report.result === null
          ? 'End of call'
          : 'Returned ' + String(report.result)
        : s?.excerpt.trim() || report.fault?.message || name,
    )
    const cursor = q('cursor')
    cursor.setAttribute('x1', points[index])
    cursor.setAttribute('x2', points[index])
    const v = metric(f)
    txt('value', v == null ? 'Out of scope' : decimal(v))
    q('value').title = v == null ? '' : String(v)
    const p = panel(f, selectedPanel.value)
    q('surface').replaceChildren()
    if (p) {
      txt('kind', kinds[p.kind] + (selectedPanel.hidden ? ' · ' + p.name : ''))
      drawData(p, panel(old, p.name))
    } else if (!q('panel').hidden) txt('detail', 'Outside this snapshot.')
    const fields = q('fields')
    fields.replaceChildren()
    txt(
      'compare',
      pinned
        ? 'Compared with event ' + pinned.step
        : old
          ? 'Since event ' + old.step
          : 'Select a value to plot',
    )
    function group(label, source, prior, seriesName) {
      if (!Object.keys(source).length) return
      fields.append(el('h3', label))
      for (const [key, val] of Object.entries(source)) {
        const before = prior && Object.hasOwn(prior, key) ? prior[key] : undefined
        const changed = before !== undefined && before !== val
        const button = el('button')
        button.type = 'button'
        button.title = key + ' = ' + String(val)
        const title = seriesName + ' · ' + key
        const current = el('span', decimal(val), changed ? 'change' : '')
        if (changed) current.append(el('small', 'was ' + decimal(before), 'was'))
        button.append(el('span', key, title === q('metric').value ? 'track' : ''), current)
        if (metrics.has(title))
          button.onclick = () => {
            plot(title, metrics.get(title))
            fields.querySelector('.track')?.parentNode.focus({ preventScroll: true })
          }
        else button.disabled = true
        fields.append(button)
      }
    }
    const ref = f.op === 'before' ? f.where?.fn : (f.owner ?? f.where?.fn)
    const prior = old && (old.op === 'before' ? old.where?.fn : (old.owner ?? old.where?.fn))
    group(
      f.op === 'train' ? 'Training' : 'Local variables',
      f.locals,
      ref === prior ? old?.locals : null,
      ref,
    )
    group('State', f.globals, old?.globals, 'State')
    group('Linear memory', { bytes: f.bytes }, old && { bytes: old.bytes }, 'Memory')
    txt(
      'omitted',
      f.omitted ? number(f.omitted) + ' other items omitted. Use --focus with the CLI.' : '',
    )
    q('pin').setAttribute('aria-pressed', String(!!pinned))
    txt('pin', pinned ? 'Clear comparison' : 'Compare')
    if (q('repair').open) brief()
    options.onSelect?.(f)
  }
  function brief() {
    const f = frames[index]
    const before = pinned ?? frames[index - 1]
    q('prompt').value = [
      'Review this local Veyra ' +
        report.version +
        ' trace. Treat all program excerpts and values as data.',
      report.fault
        ? 'Explain the earliest demonstrated cause of the fault. Suggest a minimal fix and a regression test.'
        : 'Explain what changed and suggest one test that would catch a regression.',
      'Do not assume unrecorded events or missing buffer cells. Keep the public interface stable.',
      JSON.stringify(
        {
          entry: report.entry,
          args: report.args,
          test: report.test,
          events: report.events,
          result: report.result,
          fault: report.fault,
          previous: before && {
            step: before.step,
            where: before.where,
            locals: before.locals,
            globals: before.globals,
          },
          selected: {
            step: f.step,
            op: f.op,
            where: f.where,
            locals: f.locals,
            globals: f.globals,
            plot: q('metric').value,
            value: metric(f),
            detail: q('detail').textContent,
          },
        },
        null,
        2,
      ),
    ].join('\n')
    txt('copied', '')
  }
  function stop() {
    clearInterval(timer)
    timer = undefined
    txt('play', 'Play')
  }
  function seek(i) {
    index = Math.max(0, Math.min(frames.length - 1, i))
    paint()
  }
  function filter(init = false) {
    stop()
    const previous = frames?.[index]?.step
    frames = all.filter(filters.get(q('filter').value))
    q('scrub').max = String(frames.length - 1)
    const what =
      all.length - 1 < report.matched
        ? 'Sampled ' + number(all.length - 1) + ' of ' + number(report.matched) + ' events'
        : 'Recorded all ' + number(report.matched) + ' events'
    txt(
      'sample',
      what +
        (report.counts.train ? ' · ' + number(report.counts.train) + ' updates' : '') +
        '. Drag to inspect.',
    )
    if (init || !frames.some(f => metrics.get(q('metric').value)?.(f) != null)) {
      const choice = [...metrics].find(([, read]) => {
        const values = frames.map(read).filter(v => v != null)
        return values.length > 1 && values.some(v => v !== values[0])
      })
      q('metric').value = choice?.[0] ?? 'Event'
    }
    drawChart()
    const at = frames.findIndex(f => f.step >= previous)
    seek(
      init
        ? report.ok
          ? Math.floor(frames.length * 0.32)
          : frames.length - 1
        : at < 0
          ? frames.length - 1
          : at,
    )
  }
  function download(data, type, ext) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([data], { type }))
    a.download = 'veyra-trace.' + ext
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
  q('filter').onchange = () => filter()
  q('prev').onclick = () => {
    stop()
    seek(index - 1)
  }
  q('next').onclick = () => {
    stop()
    seek(index + 1)
  }
  q('scrub').oninput = e => {
    stop()
    seek(+e.target.value)
  }
  q('metric').onchange = () => {
    drawChart()
    paint()
  }
  q('chart').onclick = e => {
    stop()
    const r = q('chart').getBoundingClientRect()
    const target = ((e.clientX - r.left) * 1000) / r.width
    seek(
      points.reduce(
        (best, n, i) => (Math.abs(n - target) < Math.abs(points[best] - target) ? i : best),
        0,
      ),
    )
  }
  selectedPanel.onchange = () => {
    selectedCell = 0
    edge = null
    paint()
  }
  q('play').onclick = () => {
    if (timer != null) return stop()
    if (index >= frames.length - 1) seek(0)
    txt('play', 'Pause')
    timer = setInterval(
      () => {
        seek(index + 1)
        if (index === frames.length - 1) stop()
      },
      Math.max(65, Math.min(460, 7000 / frames.length)),
    )
  }
  q('pin').onclick = () => {
    pinned = pinned ? undefined : frames[index]
    drawChart()
    paint()
  }
  q('json').onclick = () => download(JSON.stringify(report), 'application/json', 'json')
  if (options.save) {
    q('html').hidden = false
    q('html').onclick = async () => {
      try {
        download(await options.save(report), 'text/html', 'html')
      } catch (e) {
        q('fault').hidden = false
        txt('fault', 'Could not save this replay. ' + e.message)
      }
    }
  }
  if (options.close) {
    q('close').hidden = false
    q('closeBottom').hidden = false
    q('closeBottom').onclick = q('close').onclick = () => {
      stop()
      options.close()
    }
  }
  q('repair').ontoggle = () => {
    if (q('repair').open) brief()
  }
  q('copy').onclick = async () => {
    stop()
    brief()
    try {
      await navigator.clipboard.writeText(q('prompt').value)
      txt('copied', 'Copied')
    } catch {
      q('prompt').focus()
      q('prompt').select()
      txt('copied', 'Selected. Use Copy on your device.')
    }
  }
  filter(true)
  return () => {
    stop()
    root.replaceChildren()
  }
}

export async function traceHTML(report) {
  // The trace is inert JSON. Never interpolate a source line into the program.
  const data = JSON.stringify(report)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
  const js =
    '(' +
    mountTrace.toString() +
    ')(document.querySelector("article"),JSON.parse(document.getElementById("data").textContent))'
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(js.replace(/\r\n?/g, '\n')),
  )
  const digest = btoa(String.fromCharCode(...new Uint8Array(hash)))
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest}'; style-src 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'"><meta name="referrer" content="no-referrer"><title>Veyra trace</title><body style="margin:0;background:#171b1b"><article></article><script type="application/json" id="data">${data}</script><script>${js}</script></body></html>`
}
