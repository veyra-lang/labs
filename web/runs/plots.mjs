import { element } from './ui.mjs'
const ink = '#193235',
  dark = '#12202b',
  paper = '#fcf8e9',
  signal = '#ff6133',
  lime = '#bde27c',
  blue = '#6ed7e6'
const tau = 2 * Math.PI
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
function disk(ctx, x, y, r, tone) {
  ctx.fillStyle = tone
  ctx.beginPath()
  ctx.arc(x, y, r, 0, tau)
  ctx.fill()
}
function line(ctx, points, color, width = 1) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  for (const [x, y] of points) ctx.lineTo(x, y)
  ctx.stroke()
}
function backdrop(ctx, w, h, fill = dark) {
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, w, h)
}
function label(ctx, text, x, y, tone = paper, size = 12, align = 'left') {
  ctx.fillStyle = tone
  ctx.textAlign = align
  ctx.font = '500 ' + size + 'px Plex, monospace'
  ctx.fillText(text, x, y)
}

export function network(ui, d) {
  const c = ui.context
  ui.text(d.name + ' · ' + d.parameters.toLocaleString('en-US') + ' parameters')
  const compact = a => Array.from(a, x => Number(x.toPrecision(4))).join(', ')
  ui.text('Inputs · ' + compact(d.inputs), 'viz-note')
  ui.text('Output · ' + compact(d.output), 'viz-note')
  ui.message(
    'This diagram shows up to eight units per layer. Choose Trace to inspect weights and earlier values.',
  )
  ui.paint((w, h) => {
    backdrop(c, w, h)
    const widths = [d.width, ...d.layers]
    const layers = widths.map((n, i) => {
      const m = Math.min(n, 8)
      return Array.from({ length: m }, (_, j) => [
        w * (0.11 + (0.78 * i) / (widths.length - 1)),
        h * (0.1 + (0.75 * (j + 0.5)) / m),
      ])
    })
    for (let i = 1; i < layers.length; i++)
      for (const p of layers[i]) for (const q of layers[i - 1]) line(c, [q, p], '#426571', 1.1)
    for (const [i, nodes] of layers.entries()) {
      label(c, String(widths[i]), nodes[0][0], h - 12, blue, 12, 'center')
      for (const [x, y] of nodes) {
        disk(c, x, y, 9, dark)
        disk(c, x, y, 6, i === 0 ? lime : i === layers.length - 1 ? signal : paper)
      }
    }
  })
}
export function switches(ui, d) {
  const c = ui.context,
    goal = [0, 1, 1, 0],
    rows = []
  for (let i = 0; i < 101; i++) {
    const p = d.odds.slice(i * 4, i * 4 + 4)
    const loss = p.reduce((s, n, j) => s + (n - goal[j]) ** 2, 0) / 4
    rows.push({ p, loss, correct: p.reduce((s, n, j) => s + Number(n >= 0.5 === !!goal[j]), 0) })
  }
  const cap = Math.max(...rows.map(r => r.loss), 0.000001)
  const score = ui.text(),
    current = ui.text('', 'viz-note')
  const buttons = element('div', undefined, 'switch-grid')
  const confidence = []
  ui.body.append(buttons)
  let frame = 0,
    selected = 1
  for (let i = 0; i < 4; i++) {
    const btn = ui.button(
      '',
      () => {
        selected = i
        show(frame)
        ui.draw()
      },
      buttons,
    )
    btn.append(element('span', String(i & 1) + '  ' + (i >> 1)), element('strong', ''))
    btn.setAttribute('aria-label', 'Inspect switches ' + (i & 1) + ' and ' + (i >> 1))
    confidence.push(btn)
  }
  const detail = ui.text('', 'viz-note')
  function show(n) {
    frame = n
    const row = rows[n]
    score.textContent = row.correct + ' of 4 combinations correct'
    current.textContent = 'Mean squared error · ' + row.loss.toFixed(5)
    for (const [i, b] of confidence.entries()) {
      const percent = (100 * row.p[i]).toFixed(1) + '%'
      b.lastChild.textContent = percent
      b.setAttribute('aria-pressed', String(i === selected))
      b.dataset.correct = String(!!goal[i] === row.p[i] >= 0.5)
    }
    const prob = row.p[selected]
    detail.textContent =
      'Chance of opening with ' +
      (selected & 1) +
      ' and ' +
      (selected >> 1) +
      ' on the two switches. ' +
      (goal[selected] ? 'The gate should open.' : 'It should stay shut.') +
      ' ' +
      (prob >= 0.5 === !!goal[selected] ? 'Correct.' : 'Still learning.')
  }
  ui.paint((w, h) => {
    backdrop(c, w, h)
    const tx = clamp(w * 0.1, 27, 64),
      right = w - tx
    const r = rows[frame],
      y = h * 0.285
    const bits = [selected & 1, selected >> 1]
    const x0 = tx + 20,
      x1 = w * 0.43,
      x2 = right - (w < 330 ? 63 : 98)
    const loc = [y - 0.082 * h, y + 0.082 * h]
    const gx = right - 19,
      gy = y + 28
    const p = clamp(r.p[selected], 0, 1)
    c.lineCap = 'round'
    for (let i = 0; i < 4; i++) {
      const cy = y + h * 0.092 * (i - 1.5)
      for (let j = 0; j < 2; j++)
        line(
          c,
          [
            [x0, loc[j]],
            [x1, cy],
          ],
          bits[j] ? blue : '#425765',
          1.4,
        )
      line(
        c,
        [
          [x1, cy],
          [x2, y],
        ],
        '#52717d',
        1.4,
      )
    }
    for (let i = 0; i < 4; i++) {
      const cy = y + h * 0.092 * (i - 1.5)
      disk(c, x1, cy, 8, dark)
      disk(c, x1, cy, 5, paper)
    }
    for (const [i, v] of bits.entries()) {
      disk(c, x0, loc[i], 14, v ? blue : '#405763')
      label(c, String(v), x0, loc[i] + 4, v ? dark : paper, 13, 'center')
    }
    line(
      c,
      [
        [x2, y],
        [gx - 20, y],
      ],
      p >= 0.5 ? lime : '#aabcc0',
      1.5,
    )
    disk(c, x2, y, 16, ink)
    disk(c, x2, y, 10, p >= 0.5 ? lime : signal)
    c.strokeStyle = paper
    c.lineWidth = 2
    c.strokeRect(gx - 17, gy - 57, 34, 57)
    c.fillStyle = p >= 0.5 ? lime : signal
    const height = 51 * (1 - p)
    c.fillRect(gx - 14, gy - 54, 28, height)
    label(c, p >= 0.5 ? 'OPEN' : 'SHUT', gx, gy + 16, p >= 0.5 ? lime : signal, 11, 'center')
    label(c, 'Prediction error', tx, h * 0.61, '#def1ee', 12)
    const yy = n => h * (0.875 - (0.205 * n) / cap)
    const xx = i => tx + ((right - tx) * i) / 100
    for (const f of [0, 0.5, 1])
      line(
        c,
        [
          [tx, yy(f * cap)],
          [right, yy(f * cap)],
        ],
        '#385462',
      )
    const pts = rows.map(({ loss }, i) => [xx(i), yy(loss)])
    line(c, pts, '#4e6570', 2.4)
    line(c, pts.slice(0, frame + 1), lime, 2.7)
    line(
      c,
      [
        [xx(frame), yy(cap)],
        [xx(frame), yy(0)],
      ],
      paper,
      1,
    )
    disk(c, ...pts[frame], 5, signal)
    label(c, '0', tx, h - 12, paper, 11)
    label(c, '800 passes', right, h - 12, paper, 11, 'right')
  })
  ui.timeline(100, show, { label: 'Pass', scale: 8, ms: 3300 })
}
export function orbit(ui, d) {
  const c = ui.context
  let frame = 0
  const p = ui.text(),
    near = ui.text('', 'viz-note')
  const rang = Array.from(d.x, (x, i) => Math.hypot(x, d.y[i]))
  const min = rang.indexOf(Math.min(...rang))
  const max = Math.max(1, ...rang)
  near.textContent = 'Closest approach · ' + rang[min].toFixed(2) + ' units at step ' + min + '.'
  ui.message('The dotted line shows the rest of the recorded path.')
  ui.paint((width, height) => {
    backdrop(c, width, height, '#131d33')
    const k = (Math.min(width, height) * 0.436) / max,
      cx = width / 2,
      cy = height / 2
    for (let i = 0; i < 189; i++) {
      const t = side(i)
      disk(c, t * width, side(198 + i) * height, i % 12 ? 0.64 : 1.16, i % 11 ? '#bccfe4aa' : paper)
    }
    function side(i) {
      return Math.sin(i * 42.51) * 43759.59 - Math.floor(Math.sin(i * 42.51) * 43759.59)
    }
    const pos = Array.from(d.x, (x, i) => [cx + x * k, cy - d.y[i] * k])
    const radius = Math.max(10, Math.min(34, k * 22))
    const sun = c.createRadialGradient(cx - radius * 0.5, cy - radius * 0.6, 0, cx, cy, radius)
    sun.addColorStop(0, '#ffe9a7')
    sun.addColorStop(0.5, '#ffb156')
    sun.addColorStop(1, '#e14b2d')
    disk(c, cx, cy, radius, sun)
    c.setLineDash([2, 4])
    line(c, pos, '#add5e48f', 1.6)
    c.setLineDash([])
    line(c, pos.slice(0, frame + 1), blue, 2.2)
    disk(c, ...pos[min], 3.7, signal)
    disk(c, ...pos[frame], 6, paper)
    disk(c, ...pos[frame], 3, ink)
    label(c, 'Step ' + frame, 14, 23, paper, 12)
    label(c, 'r = ' + rang[frame].toFixed(2), width - 14, height - 13, blue, 12, 'right')
  })
  ui.timeline(
    480,
    n => {
      frame = n
      p.textContent = 'Distance · ' + rang[n].toFixed(2) + ' units'
    },
    { ms: 3600 },
  )
}

export function fractal(ui, d) {
  const c = ui.context,
    off = document.createElement('canvas')
  off.width = 256
  off.height = 144
  const p = off.getContext('2d')
  const im = p.createImageData(256, 144)
  const palette = [
    [8, 19, 37],
    [17, 64, 100],
    [22, 177, 177],
    [194, 249, 185],
    [255, 206, 97],
    [247, 85, 57],
    [139, 36, 82],
  ]
  let limit = 64
  const summary = ui.text(),
    sample = ui.text('Tap a pixel to read its iteration count.', 'viz-note')
  ui.message('The slider replays the recorded escape times. Dark areas reached the selected limit.')
  ui.paint((w, h) => {
    backdrop(c, w, h, '#09162d')
    for (let i = 0; i < d.image.length; i++) {
      const n = d.image[i]
      const fraction = 6 * Math.max(0, Math.min(1, Math.log2(1 + Math.max(0, n - 2)) / 6))
      const low = Math.min(5, Math.floor(fraction))
      for (let j = 0; j < 3; j++) {
        const a = palette[low][j],
          b = palette[low + 1][j]
        im.data[i * 4 + j] = n >= limit ? [7, 12, 25][j] : a + (b - a) * (fraction - low)
      }
      im.data[i * 4 + 3] = 255
    }
    p.putImageData(im, 0, 0)
    const k = Math.min(w / 256, h / 144)
    const dx = (w - 256 * k) / 2,
      dy = (h - 144 * k) / 2
    c.imageSmoothingEnabled = false
    c.drawImage(off, dx, dy, k * 256, k * 144)
    ui.canvas.onclick = e => {
      const x = Math.floor((e.offsetX - dx) / k),
        y = Math.floor((e.offsetY - dy) / k)
      if (x < 0 || x >= 256 || y < 0 || y >= 144) {
        sample.textContent = 'Select a pixel inside the coloured image.'
        return
      }
      const n = d.image[256 * y + x]
      sample.textContent = `Pixel (${x}, ${y}) · ${n === 64 ? 'Reached the limit' : n + ' steps before escape'}.`
    }
    ui.canvas.style.cursor = 'crosshair'
  })
  ui.timeline(
    63,
    n => {
      limit = n + 1
      let retained = 0
      for (const v of d.image) if (v >= limit) retained++
      summary.textContent = retained.toLocaleString('en-US') + ' pixels reached step ' + limit
    },
    { label: 'Limit', ms: 1550, offset: 1 },
  )
}

export function route(ui, d) {
  const c = ui.context
  let step = 0
  const message = ui.text()
  ui.message(
    'Dark squares are walls. The orange line follows the recorded shortest path, one move at a time.',
  )
  ui.paint((width, height) => {
    backdrop(c, width, height, '#cddec9')
    const unit = Math.min((width - 20) / 12, (height - 18) / 8)
    const pos = i => [
      (width - 12 * unit) / 2 + ((i % 12) + 0.5) * unit,
      (height - 8 * unit) / 2 + (Math.floor(i / 12) + 0.5) * unit,
    ]
    for (let i = 0; i < 96; i++) {
      const [x, y] = pos(i)
      c.fillStyle = d.walls[i]
        ? '#203f41'
        : d.distance[i] <= step && d.distance[i] >= 0
          ? '#fff8df'
          : '#8cb9a9'
      c.fillRect(x - unit * 0.47, y - unit * 0.47, 0.94 * unit, 0.94 * unit)
    }
    c.lineJoin = c.lineCap = 'round'
    line(c, Array.from(d.path.slice(0, step + 1), pos), '#e34425', Math.max(3, unit * 0.22))
    disk(c, ...pos(95), unit * 0.28, ink)
    disk(c, ...pos(95), unit * 0.17, paper)
    disk(c, ...pos(d.path[step]), unit * 0.38, ink)
    disk(c, ...pos(d.path[step]), unit * 0.25, signal)
  })
  const at = i => {
    step = i
    message.textContent =
      'Column ' + ((d.path[i] % 12) + 1) + ' · row ' + (Math.floor(d.path[i] / 12) + 1)
  }
  if (d.path.length > 1) ui.timeline(d.path.length - 1, at, { label: 'Move' })
  else at(0)
}

export function basin(ui, d) {
  const c = ui.context
  let level = 0
  const peak = Math.max(1, ...d.height, ...d.level)
  const total = ui.text()
  ui.message(
    'Raise the water line to see which pockets fill first. A wall at each end caps the water in between.',
  )
  ui.paint((width, height) => {
    backdrop(c, width, height, '#f8eaca')
    const step = (width - 22) / 16
    const unit = (height - 52) / peak
    const sy = n => height - 24 - clamp(n, 0, peak) * unit
    for (let i = 0; i < 16; i++) {
      const x = 11 + i * step
      const floor = clamp(d.height[i], 0, peak)
      const surface = Math.min(d.level[i], level)
      c.fillStyle = '#9f5435'
      c.fillRect(x, sy(floor), step - 1, unit * floor + 8)
      c.fillStyle = '#506342'
      c.fillRect(x, sy(floor), step - 1, 4)
      if (surface > floor) {
        c.fillStyle = '#168eab'
        c.fillRect(x, sy(surface), step - 1, (surface - floor) * unit)
        c.fillStyle = '#8fe4dc'
        c.fillRect(x, sy(surface), step - 1, 3)
        if (step >= 19 && unit >= 16)
          label(
            c,
            String(surface - floor),
            x + step * 0.5,
            sy(surface) + unit * 0.66,
            paper,
            12,
            'center',
          )
      }
    }
  })
  ui.timeline(
    Math.min(peak, 1024),
    n => {
      level = n
      const retained = d.height.reduce(
        (sum, h, i) => sum + Math.max(0, Math.min(level, d.level[i]) - h),
        0,
      )
      total.textContent = retained + ' units stored'
    },
    { label: 'Height', ms: 1500 },
  )
}

export function packet(ui, d) {
  const c = ui.context
  const buffer = new Uint8Array(d.bytes)
  const raw = new DataView(buffer.buffer)
  const fields = [{ name: 'Header', offset: 0, size: 6 }, ...d.fields]
  const select = element('select')
  select.setAttribute('aria-label', 'Inspect a packet field')
  for (const f of fields) select.append(element('option', f.name))
  const value = ui.text(),
    meaning = ui.text('', 'viz-note')
  ui.controls.append(select)
  ui.message('Each square is a byte. Choose a field to locate it in the transmitted message.')
  const swatches = [blue, '#ffb467', '#ff8963', lime, '#d7c1fe', '#f7e599']
  const update = () => {
    const f = fields[select.selectedIndex]
    const n = f.offset
    const spec =
      f.ty === 'int'
        ? raw.getInt32(n, true)
        : f.ty === 'real'
          ? raw.getFloat32(n, true)
          : f.ty === 'bool'
            ? String(!!buffer[n])
            : f.ty === 'byte'
              ? buffer[n]
              : d.bytes.length + ' bytes'
    value.textContent = d.name + ' · ' + f.name + ' · ' + spec
    meaning.textContent =
      n === 0
        ? 'The header carries the packet signature, format version, message ID and byte length.'
        : f.size > 1
          ? 'Bytes ' + n + ' through ' + (n + f.size - 1) + ' · least significant byte first.'
          : 'Byte ' + n + ' · ' + f.ty
    ui.draw()
  }
  ui.paint((w, h) => {
    backdrop(c, w, h)
    const cols = w > 400 && buffer.length >= 10 ? 10 : 5
    const rows = Math.ceil(buffer.length / cols)
    const size = Math.max(1, Math.min((w - 26) / cols, (h - 40) / rows, 48))
    const dx = (w - size * cols) / 2,
      dy = (h - size * rows) / 2
    for (const [i, n] of buffer.entries()) {
      const x = dx + (i % cols) * size,
        y = dy + Math.floor(i / cols) * size
      const j = fields.findIndex(f => f.offset <= i && i < f.offset + f.size)
      const chosen = j === select.selectedIndex
      c.fillStyle = chosen ? swatches[j % swatches.length] : '#2c424a'
      c.fillRect(x + 1.5, y + 1.5, Math.max(1, size - 3), Math.max(1, size - 3))
      if (size > 18)
        label(
          c,
          n.toString(16).padStart(2, '0').toUpperCase(),
          x + size * 0.5,
          y + size * 0.61,
          chosen ? ink : swatches[j % swatches.length],
          Math.min(16, size * 0.42),
          'center',
        )
    }
    ui.canvas.onclick = e => {
      const col = Math.floor((e.offsetX - dx) / size),
        row = Math.floor((e.offsetY - dy) / size)
      if (col < 0 || col >= cols || row < 0 || row >= rows) return
      const i = row * cols + col
      const index = fields.findIndex(f => f.offset <= i && i < f.offset + f.size)
      if (index < 0) return
      select.selectedIndex = index
      update()
    }
    ui.canvas.onpointermove = e => {
      const x = (e.offsetX - dx) / size,
        y = (e.offsetY - dy) / size
      ui.canvas.style.cursor =
        x >= 0 &&
        x < cols &&
        y >= 0 &&
        y < rows &&
        Math.floor(x) + cols * Math.floor(y) < buffer.length
          ? 'pointer'
          : 'default'
    }
  })
  select.onchange = update
  select.selectedIndex = fields.length > 1 ? 1 : 0
  update()
}

export function masks(ui, d) {
  const c = ui.context
  const count = ui.text()
  let key = 'allowed'
  const options = []
  const update = () => {
    let n = 0
    for (const word of d[key]) for (let i = 0; i < 32; i++) n += (word >>> i) & 1
    count.textContent = n + ' of 1,024 positions set'
    for (const [k, b] of options) b.setAttribute('aria-pressed', String(k === key))
    ui.draw()
  }
  for (const [name, k] of [
    ['Even', 'even'],
    ['Blocked', 'blocked'],
    ['Result', 'allowed'],
  ]) {
    options.push([
      k,
      ui.button(name, () => {
        key = k
        update()
      }),
    ])
  }
  ui.message(
    'Read a row from left to right. Green means set. The result keeps the even positions outside the blocked set.',
  )
  ui.paint((width, height) => {
    backdrop(c, width, height)
    const cols = width / height > 1.3 ? 64 : 32,
      rows = 1024 / cols
    const sx = (width - 28) / cols,
      sy = (height - 28) / rows
    for (let i = 0; i < 1024; i++) {
      const set = (d[key][i >>> 5] >>> (i & 31)) & 1
      c.fillStyle = set ? lime : '#30414a'
      c.fillRect(14 + (i % cols) * sx, 14 + Math.floor(i / cols) * sy, sx * 0.82, sy * 0.82)
    }
  })
  update()
}

export function motion(ui, d) {
  const c = ui.context
  if (![d.x, d.vx].every(Number.isFinite))
    return ui.message('The last position or speed is not finite.')
  ui.text('Last particle · ' + d.x + ' units')
  ui.message(
    'One marker represents each group of 1,024 particles. Groups are separated vertically. The dotted line marks zero.',
  )
  const scale = Math.max(1, Math.abs(d.x))
  let delta = 1
  ui.paint((w, h) => {
    backdrop(c, w, h)
    const start = w * 0.5,
      end = start + (w * 0.39 * delta * d.x) / scale
    c.setLineDash([3, 5])
    line(
      c,
      [
        [start, 0],
        [start, h],
      ],
      paper,
    )
    c.setLineDash([])
    const n = 64
    for (let i = 0; i < n; i++) {
      const y = 12 + ((h - 24) * i) / n
      line(
        c,
        [
          [start, y],
          [end, y],
        ],
        '#327989',
        1.25,
      )
      disk(c, end, y, 1.9, i % 2 ? lime : blue)
    }
    label(c, (d.x * delta).toFixed(2), clamp(end, 50, w - 50), h - 5, paper, 11, 'center')
  })
  ui.timeline(
    100,
    i => {
      delta = i / 100
    },
    { label: 'Frame %', ms: 900 },
  )
}
export function score(ui, d) {
  const c = ui.context
  ui.text('Damage · ' + d.hit)
  ui.message(
    'The bar shows the hit against a target with 20 health points. Change the attack in the playground and run it again.',
  )
  let progress = 1
  ui.paint((w, h) => {
    backdrop(c, w, h, '#132f31')
    for (let j = 0; j < 20; j++) {
      c.fillStyle = j < Math.round(20 - progress * d.hit) ? lime : '#a74d38'
      c.fillRect(w * (0.1 + 0.04 * j), h * 0.43, w * 0.035, h * 0.14)
    }
    label(
      c,
      Math.round(clamp(20 - progress * d.hit, 0, 20)) + ' / 20',
      w * 0.5,
      h * 0.36,
      paper,
      19,
      'center',
    )
  })
  ui.timeline(
    20,
    n => {
      progress = n / 20
    },
    { label: 'Frame', ms: 550 },
  )
}
