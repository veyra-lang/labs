import mountain from './summit.png'
import { picture, pictureTypes } from '../photos.mjs'
import {
  rect,
  circle,
  line,
  txt,
  mono,
  title,
  clamp,
  surface,
  saveCanvas,
  within,
} from '../paint.mjs'

const W = 720,
  H = 405,
  N = W * H * 4
const cream = '#f7f4ff',
  mauve = '#d9c6ff',
  grey = '#b9b6cb',
  gold = '#ffd298',
  pink = '#ff96bd'
const offset = n => (n > 0 ? '+' + n : String(n))

export default async function make(app) {
  document.body.classList.add('stack')
  const { g, e, a, get, $ } = app

  $('area').setAttribute('aria-label', 'Night Stack')

  document.querySelector('.home').setAttribute('aria-label', 'Veyra · Gallery')

  let split = 0.38,
    align = true,
    n = 8,
    noise = 23,
    freeze = true,
    showMask = false,
    focus = 4,
    threshold = 42
  let dirty = true,
    bounds,
    drag,
    probe,
    epoch = 0,
    timer = null
  const frames = [],
    product = surface(W, H),
    matte = surface(W, H),
    overlay = surface(W, H)
  const tint = overlay.createImageData(W, H)
  const status = document.createElement('output')
  status.className = 'stack-summary'
  app.extra.append(status)
  const data = (v, start = 0) =>
    new ImageData(new Uint8ClampedArray(v.buffer, v.byteOffset + start, N), W, H)
  function choice(button, active, on, off) {
    button.classList.toggle('active', active)
    button.setAttribute('aria-pressed', String(active))
    button.textContent = active ? on : off
  }
  function focusPoint() {
    probe = get('simulated')
      ? { x: e.balloonX(focus), y: e.balloonY(focus) + 8 }
      : { x: W / 2, y: H / 2 }
  }
  function captions() {
    choice(alignButton, align, 'Aligned', 'Unaligned')
    choice(freezeButton, freeze, 'Motion frozen', 'Motion averaged')
    choice(maskButton, showMask, 'Hide mask', 'Show mask')
    summary()
    dirty = true
  }
  function show() {
    captions()
    const mask = a.matte
    for (let i = 0; i < N; i += 4) {
      const p = i / 4,
        block = Math.floor(p / (W * 3)) * (W / 3) + Math.floor((p % W) / 3)
      tint.data[i] = mask[i] ? 250 : 61
      tint.data[i + 1] = mask[i] ? 68 : 241
      tint.data[i + 2] = mask[i] ? 148 : 203
      tint.data[i + 3] = mask[i] ? 130 : a.rejected[block] ? 96 : 0
    }
    overlay.putImageData(tint, 0, 0)
    matte.putImageData(data(mask), 0, 0)
    product.putImageData(data(a.composite), 0, 0)
  }
  function summary() {
    status.textContent =
      'Reference frame ' +
      (focus + 1) +
      '. Motion ' +
      ((100 * get('marked')) / (W * H)).toFixed(1) +
      '%.' +
      (get('simulated')
        ? ' Error before ' + get('rawRms').toFixed(2) + ', after ' + get('rms').toFixed(2)
        : '')
  }
  function render() {
    e.anchor.value = focus
    e.threshold.value = threshold
    e.freeze.value = +freeze
    e.stack(n, align)
    show()
  }
  function choose(i) {
    if (i < 0 || i >= get('total')) return
    focus = i
    focusPoint()
    render()
  }
  const buttons = Array.from({ length: 8 }, (_, i) => {
    const button = document.createElement('button')
    button.className = 'exposure'

    button.setAttribute('aria-label', 'Reference frame ' + (i + 1))

    button.onclick = () => choose(i)
    app.extra.append(button)
    return button
  })
  function prepare(total, custom, fresh) {
    e.register(total, custom)
    if (fresh) {
      n = total
      focus = custom ? 0 : 4
      freeze = align = true
      showMask = false
      threshold = 42
      cutoff.update(threshold)
      split = 0.38
      focusPoint()
    }
    amount.max = total
    amount.update(n)
    frames.length = total
    for (let i = 0; i < total; i++) {
      const p = surface(W, H)
      p.putImageData(data(a.shots, i * N), 0, 0)
      frames[i] = p.canvas
    }
    gain.disabled = custom
    gain.parentNode.hidden = custom
    render()
  }
  function simulate(fresh = false) {
    clearTimeout(timer)
    timer = null
    e.synth(noise)
    prepare(8, false, fresh)
  }
  function flush() {
    if (timer !== null) simulate()
  }
  async function load(files) {
    const id = ++epoch
    if (files.length < 2 || files.length > 8) throw Error('Select 2–8 images from one burst.')
    const stack = []
    try {
      for (const src of files) {
        const p = await picture(src, W, H)
        if (id !== epoch) return
        stack.push(p.getImageData(0, 0, W, H).data)
      }
    } catch {
      if (id !== epoch) return
      throw Error('Could not open this burst. Check each JPEG, PNG or WebP image.')
    }
    clearTimeout(timer)
    timer = null
    a.shots.fill(0)
    a.truth.fill(0)
    a.subject.fill(0)
    stack.forEach((v, i) => a.shots.set(v, i * N))
    prepare(files.length, true, true)
  }
  app.upload('burst', 'Open burst', pictureTypes, load, true)
  const amount = app.range('frames', 'Frames', 1, 8, 8, 1, v => {
    n = v
    render()
  })
  const gain = app.range('grain', 'Noise', 5, 44, noise, 1, v => {
    noise = v
    clearTimeout(timer)
    timer = setTimeout(() => simulate(), 90)
  })
  const cutoff = app.range('cutoff', 'Threshold', 8, 160, threshold, 1, v => {
    threshold = v
    render()
  })
  const alignButton = app.button('align', '', () => {
    align = !align
    render()
  })
  const freezeButton = app.button('freeze', '', () => {
    freeze = !freeze
    render()
  })
  const maskButton = app.button('show-mask', '', () => {
    showMask = !showMask
    show()
  })
  app.button(
    'save',
    'PNG',
    () => {
      flush()
      saveCanvas(product.canvas, 'night-stack')
    },
    'action',
  )
  app.button('mask-png', 'Mask PNG', () => {
    flush()
    saveCanvas(matte.canvas, 'night-motion')
  })
  const guide = document.createElement('dialog')
  guide.id = 'stack-guide'
  guide.setAttribute('aria-labelledby', 'stack-heading')
  guide.innerHTML =
    '<button id="stack-close" aria-label="' +
    'Close">×</button><h2 id="stack-heading">Keep one instant from a night burst</h2><p>' +
    'Choose the reference frame below. The entire result uses its coordinates. The frame count includes this exposure first, then the earliest other images. Select one frame to see the untouched exposure.' +
    '</p><p>' +
    'Enable alignment to compensate for camera shake. Pink marks changes between 3 × 3 colour averages. A lower threshold detects faint motion and more noise. A high setting can miss a subject. If half the frames or more disagree, Motion frozen uses only the reference. Mint marks where a minority disagree. We average the other frames there. Motion averaged disables both filters.' +
    '</p><p>' +
    'Drag the divider to compare. Tap the image to move the magnifier. Keys 1–8 select an exposure. Arrow keys move the divider. PNG saves the result without highlights. The separate mask marks in white where the reference alone is selected.' +
    '</p><p>' +
    'The sample adds a balloon, jitter and grain. The errors are root mean square differences across RGB channels against the clean version of the chosen frame. Lower is better. The background includes positions occupied by the balloon in other exposures.' +
    '</p><p>' +
    'Your burst stays in this tab. Choose 2–8 JPEG, WebP or PNG files up to 20 MiB and 36 megapixels each. Photos are centre cropped to 720 × 405. Registration searches ±8 pixels from the first exposure. Rotation, changing exposure and parallax can create false motion.' +
    '</p>'

  document.body.append(guide)
  $('stack-close').onclick = () => guide.close()
  app.button('stack-help', 'Method', () => guide.showModal())
  const sample = await picture(mountain, W, H)
  a.reference.set(sample.getImageData(0, 0, W, H).data)
  function reset() {
    epoch++
    noise = 23
    gain.update(noise)
    drag = null
    simulate(true)
  }
  function crop() {
    const w = 92,
      h = 84
    return {
      x: clamp(Math.round(probe.x - w / 2), 0, W - w),
      y: clamp(Math.round(probe.y - h / 2), 0, H - h),
      w,
      h,
    }
  }
  function loupe(x, y, bw, bh, side, original = false) {
    const box = crop()
    g.save()
    g.imageSmoothingEnabled = false
    g.drawImage(original ? frames[focus] : product.canvas, box.x, box.y, box.w, box.h, x, y, bw, bh)
    if (showMask && !original) g.drawImage(overlay.canvas, box.x, box.y, box.w, box.h, x, y, bw, bh)
    g.restore()
    const label = original ? 'Frame ' + (focus + 1) : 'Result'
    const width = label.length * 7 + 18
    rect(g, x + 5, y + 5, width, 20, '#12101ce6', 3)
    mono(g, label, x + 5 + width / 2, y + 15, 11, side, 'center')
  }
  function metrics(x, y, w, phone, sim, step = phone ? 24 : 35) {
    const raw = 'Frame ' + (focus + 1),
      result = 'Result'
    const fs = phone && !app.phone ? 11 : 13
    const l = x + w * (phone ? 0.65 : 0.68),
      r = x + w
    mono(g, sim ? 'RGB ERROR' : '720 × 405', x, y, fs, grey)
    if (sim) {
      mono(g, raw, l, y, fs, grey, 'right')
      mono(g, result, r, y, fs, mauve, 'right')
    } else mono(g, 'NO TARGET', r, y, fs, grey, 'right')
    line(
      g,
      [
        [x, y + step * 0.5],
        [r, y + step * 0.5],
      ],
      '#474254',
    )
    if (sim) {
      const rows = [
        ['All pixels', 'rawRms', 'rms'],
        ['Backdrop', 'rawBackgroundRms', 'backgroundRms'],
        ['Balloon', 'rawSubjectRms', 'subjectRms'],
      ]
      rows.forEach(([label, a, b], i) => {
        const top = y + step * (i + 1.1)
        txt(g, label, x, top, fs + 1, cream)
        mono(g, get(a).toFixed(2), l, top, fs + 1, grey, 'right')
        mono(g, get(b).toFixed(2), r, top, fs + 1, get(b) > get(a) + 0.01 ? gold : mauve, 'right')
      })
    } else {
      const items = [
        ['Reference', raw],
        ['Shift', offset(a['move.dx'][focus]) + ' ' + offset(a['move.dy'][focus]) + ' px'],
        ['In burst', n + ' / ' + get('total')],
      ]
      items.forEach(([label, value], i) => {
        txt(g, label, x, y + step * (i + 1.1), fs + 1, cream)
        mono(g, value, r, y + step * (i + 1.1), fs + 1, mauve, 'right')
      })
    }
    const percent = ((100 * get('marked')) / (W * H)).toFixed(1) + '%'
    const cy = y + step * 4.25
    txt(g, 'Motion mask', x, cy, fs + 1, showMask ? pink : grey)
    mono(g, percent, r, cy, fs + 1, pink, 'right')
    rect(g, x, cy + 13, w, 3, '#45404e')
    rect(g, x, cy + 13, (w * get('marked')) / (W * H), 3, pink)
  }
  function draw() {
    if (!dirty) return
    dirty = false
    const { phone } = app
    // Give labels real screen space when the landscape canvas is short.
    // The pointer interface still expects the shell's original coordinates.
    const flat = !phone && app.scale < 0.79
    const scale = flat ? 0.84 : app.scale
    const zoom = scale / app.scale
    const w = app.w / zoom,
      h = app.h / zoom
    g.save()
    g.scale(zoom, zoom)
    const total = get('total'),
      sim = !!get('simulated')
    const columns = phone ? 4 : 8,
      space = phone ? 7 : 9
    const side = phone ? 0 : 304,
      gap = phone ? 0 : flat ? 16 : 38
    const compact = phone && h < 645
    const preview = phone ? (compact ? 122 : 144) : 0
    const header = flat ? 6 : phone ? (compact ? 28 : 61) : 70
    const footer = flat ? 4 : phone ? 31 : 34
    const rows = phone ? 2 : 1,
      extra = flat || compact ? 23 : phone ? 26 : 31
    const padding = flat ? 9 : 17
    // The filmstrip grows in proportion to the preview. Solve for the
    // largest width that includes both, the metrics, and the footer.
    const spare = h - header - footer - padding - preview - extra * rows
    const inset = (columns - 1) * space - (flat ? side + gap : 0)
    const fit = ((spare * W) / H + (inset * rows) / columns) / (1 + rows / columns)
    const sw = Math.min(w - (flat ? 22 : phone ? 32 : 80) - side - gap, fit)
    const sh = (sw * H) / W,
      tw = (sw - inset) / columns,
      th = (tw * H) / W
    const strip = rows * (th + extra)
    const x = (w - sw - side - gap) / 2,
      y = header + (h - header - sh - padding - preview - strip - footer) / 2
    const u = x + sw * split,
      right = x + sw + gap
    rect(g, 0, 0, w, h, '#101019')
    if (!flat && !compact) title(g, 'Night Stack', x, y - (phone ? 42 : 40), phone ? 24 : 33, cream)
    const tag = sim ? 'SIMULATED BURST' : 'LOCAL BURST'
    if (!flat && !compact)
      mono(
        g,
        tag,
        phone ? x + sw : right + side,
        y - (phone ? 42 : 40),
        phone ? 11 : 14,
        mauve,
        'right',
      )
    const description = showMask
      ? 'Pink · pinned   Mint · filtered'
      : freeze
        ? 'Reference ' + (focus + 1) + ' · total exposures ' + n
        : 'Average · frames ' + n
    if (flat) mono(g, description, right, y + 9, 12, grey)
    else if (phone) mono(g, description, x, y - 15, 14, grey)
    else mono(g, description, x + sw, y - 39, 14, grey, 'right')
    g.drawImage(product.canvas, x, y, sw, sh)
    if (showMask) g.drawImage(overlay.canvas, x, y, sw, sh)
    g.save()
    g.beginPath()
    g.rect(x, y, split * sw, sh)
    g.clip()
    g.drawImage(frames[focus], x, y, sw, sh)
    g.restore()
    const box = crop()
    const bx = x + (box.x * sw) / W,
      by = y + (box.y * sh) / H,
      bw = (box.w * sw) / W,
      bh = (box.h * sh) / H
    g.save()
    g.setLineDash([6, 3])
    rect(g, bx, by, bw, bh, null, 0, '#fcf2dcbf', 1.25)
    g.restore()
    for (const column of [0, 1]) {
      const label = column ? (showMask ? 'MASK' : 'STACK') + ' ×' + n : 'FRAME ' + (focus + 1)
      const width = label.length * 8.4 + 20
      const lx = column ? x + sw - width - 11 : x + 11
      if ((column ? 1 - split : split) * sw < width + 16) continue
      rect(g, lx, y + 10, width, 25, '#101019dc', 3)
      mono(
        g,
        label,
        lx + width / 2,
        y + 22,
        phone ? 13 : 12,
        column && showMask ? pink : cream,
        'center',
      )
    }
    line(
      g,
      [
        [u, y],
        [u, y + sh],
      ],
      cream,
      1.55,
    )
    circle(g, u, y + sh * 0.5, 15, cream)
    for (const i of [-3, 0, 3])
      line(
        g,
        [
          [u + i, y + sh * 0.5 - 5],
          [u + i, y + sh * 0.5 + 5],
        ],
        '#302441',
        1.4,
      )
    if (flat) {
      const edge = 100
      loupe(right, y + 31, edge, (edge * 84) / 92, mauve)
      metrics(right + edge + 14, y + 32, side - edge - 14, true, sim, 19)
      if (sh > 146) txt(g, 'Drag the divider', right, y + 140, 12, grey)
    } else if (phone) {
      const lw = Math.min(compact ? 109 : 132, sw * 0.34)
      loupe(x, y + sh + 18, lw, (lw * 84) / 92, mauve)
      metrics(x + lw + 17, y + sh + 23, sw - lw - 17, phone, sim, compact ? 20 : 24)
    } else {
      const lw = (side - 8) / 2
      mono(g, 'DETAIL    92 × 84 px', right, y + 9, 13, grey)
      loupe(right, y + 31, lw, (lw * 84) / 92, grey, true)
      loupe(right + lw + 8, y + 31, lw, (lw * 84) / 92, mauve)
      txt(g, 'Tap the photo to move the magnifier.', right, y + 193, 13, grey)
      metrics(right, y + 249, side, phone, sim)
      const top = y + sh + 17
      rect(g, right, top, side, th + 23, '#1c1b2b', 7)
      txt(g, 'Pick a reference frame', right + 15, top + 22, 15, cream)
      txt(g, 'Keep its framing and moving subject.', right + 15, top + 47, 13, grey)
    }
    const ty = y + sh + padding + preview
    const coords = []
    for (let i = 0; i < 8; i++) {
      const button = buttons[i]
      button.hidden = i >= total
      if (button.hidden) continue
      const tx = x + (i % columns) * (tw + space),
        top = ty + Math.floor(i / columns) * (strip / rows)
      coords.push([tx * zoom, top * zoom])
      Object.assign(button.style, {
        left: tx * scale + 'px',
        top: top * scale + 'px',
        width: tw * scale + 'px',
        height: (th + 20) * scale + 'px',
      })
      button.setAttribute('aria-pressed', String(i === focus))
      g.globalAlpha = a.included[i] ? 1 : 0.33
      g.drawImage(frames[i], tx, top, tw, th)
      g.globalAlpha = 1
      if (i === focus) rect(g, tx - 2, top - 2, tw + 4, th + 4, null, 0, mauve, 2)
      rect(g, tx, top, 17, 17, i === focus ? mauve : '#101019c7', 0)
      mono(g, String(i + 1), tx + 8.5, top + 8.5, 11, i === focus ? '#181524' : cream, 'center')
      mono(
        g,
        offset(a['move.dx'][i]) + ' ' + offset(a['move.dy'][i]) + ' px',
        tx + tw / 2,
        top + th + (phone || flat ? 13 : 16),
        phone ? 10 : 12,
        i === focus ? mauve : grey,
        'center',
      )
    }
    const hint = phone
      ? 'Pick a frame. Drag the divider to compare.'
      : 'Drag the divider. Offsets below the frames are measured from the first exposure.'
    if (!flat)
      txt(
        g,
        hint,
        phone ? w / 2 : x,
        ty + strip + 14,
        phone ? 12 : 13,
        grey,
        phone ? 'center' : 'left',
      )
    bounds = {
      x: x * zoom,
      y: y * zoom,
      sw: sw * zoom,
      sh: sh * zoom,
      tw: tw * zoom,
      th: th * zoom,
      coords,
    }
    g.restore()
  }
  function move(p) {
    if (!drag || p.id !== drag.id) return
    if (Math.hypot(drag.x - p.x, drag.y - p.y) > 5) drag.active = true
    if (drag.active) {
      split = clamp((p.x - bounds.x) / bounds.sw, 0.03, 0.97)
      dirty = true
    }
  }
  reset()
  return {
    draw,
    reset,
    resize() {
      dirty = true
    },
    press(p) {
      const { x, y, sw, sh } = bounds
      if (within(p, x, y, sw, sh)) drag = { ...p, active: Math.abs(p.x - (x + sw * split)) <= 17 }
    },
    move,
    release(p) {
      if (!drag) return
      if (!drag.active) {
        probe = { x: ((p.x - bounds.x) * W) / bounds.sw, y: ((p.y - bounds.y) * H) / bounds.sh }
        dirty = true
      }
      drag = null
    },
    key(k) {
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        split = clamp(split + (k === 'ArrowLeft' ? -0.05 : 0.05), 0.03, 0.97)
        dirty = true
      }
      if (/^Digit[1-8]$/.test(k)) choose(+k.slice(-1) - 1)
    },
    state: () => ({
      bounds,
      split,
      probe,
      n,
      align,
      focus,
      freeze,
      noise,
      threshold,
      showMask,
      pending: timer !== null,
      simulated: !!get('simulated'),
      rms: get('rms'),
      raw: get('rawRms'),
      marked: get('marked'),
      cleaned: get('cleaned'),
      subject: get('subjectRms'),
      background: get('backgroundRms'),
      dx: Array.from(a['move.dx'].subarray(0, get('total'))),
      dy: Array.from(a['move.dy'].subarray(0, get('total'))),
    }),
  }
}
