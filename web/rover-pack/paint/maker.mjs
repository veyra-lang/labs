// Make your own sticker: brush, shapes, words, pictures with cut-out, white edge.
import { stillWebp } from './art.mjs'
import { shareSource } from '../mini/identity.mjs'
import { SHAPES, clearLike, copyOf, edged, pixels, shapePath, sheetOf, trimmed } from './cut.mjs'

const SIZE = 512
const LONGEST = 6000 // characters of a sticker in a link
const COLOURS =
  '#fffdf6 #15161b #edff00 #ffd21f #ff8a1e #e4232b #ff6fa3 #7b46d8 #1d63e6 #2fb7e8 #22a05a #8fd23c #8c4d27 #8b93a3'.split(
    ' ',
  )
const FONTS = {
  race: ['Racing', 'italic 800', 'Sprint', 0],
  block: ['Block', 'italic 800', 'Sprint', 0.21],
  plain: ['Plain', '700', 'Barlow', 0],
}
const EDGES = { none: ['No edge', 0], thin: ['Thin edge', 9], thick: ['Thick edge', 18] }
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const hex = c => /^#[0-9a-f]{6}$/i.test(c)

/** The sticker in a link: '#sticker=…', or null when it is too large. */
export function stickerLink(canvas, where = shareSource(location.origin + location.pathname)) {
  for (const side of [320, 256, 200, 160, 128, 96]) {
    const k = Math.min(1, side / Math.max(canvas.width, canvas.height))
    const c = sheetOf(
      Math.max(1, Math.round(canvas.width * k)),
      Math.max(1, Math.round(canvas.height * k)),
    )
    const ctx = c.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(canvas, 0, 0, c.width, c.height)
    for (const q of [0.8, 0.6, 0.4]) {
      const pic = stillWebp(c.toDataURL('image/webp', q), LONGEST)
      if (!pic) continue
      const text = pic.src.slice(pic.src.indexOf(',') + 1)
      if (text.length <= LONGEST)
        return where + '#sticker=' + text.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    }
  }
  return null
}
/** The picture of a sticker link as a data URL, or null. */
export function fromLink(text) {
  const found = /[#&]?sticker=([\w-]+)/.exec(String(text).trim())
  if (!found || found[1].length > LONGEST) return null
  const base = found[1].replace(/-/g, '+').replace(/_/g, '/')
  const pic = stillWebp(
    'data:image/webp;base64,' + base + '='.repeat((4 - (base.length % 4)) % 4),
    LONGEST,
  )
  return pic?.src ?? null
}

const PAGE = ICONS => {
  const tool = (id, label, d) =>
    `<button type="button" data-mk="tool:${id}" aria-label="${label}"><svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg><span>${label}</span></button>`
  return `<header class="pm-top">
  <button type="button" class="ps-back" data-mk="close">${ICONS.back}<span>Back</span></button>
  <h2>Make a sticker</h2>
  <div class="ps-main">
    <button type="button" class="square" data-mk="undo" aria-label="Undo" title="Undo">${ICONS.undo}</button>
    <button type="button" class="square" data-mk="redo" aria-label="Redo" title="Redo">${ICONS.redo}</button>
    <button type="button" class="action" data-mk="save">Stick it on</button>
  </div>
</header>
<div class="pm-mat"><canvas class="pm-board" width="${SIZE}" height="${SIZE}" tabindex="0" aria-label="Your sticker"></canvas><p class="pm-hint">Draw here, or start with words, a shape or a picture</p></div>
<div class="pm-side">
  <div class="pm-tools" role="toolbar" aria-label="Tools">
    ${tool('brush', 'Brush', 'M20 3 9 14M9 14c-3-1-5 1-5 3s-1 3-2 3c3 2 9 1 9-3 0-1-1-2-2-3Z')}
    ${tool('eraser', 'Eraser', 'M8 20h12M4 15 14 4l6 6-9 10H8Z')}
    ${tool('shape', 'Shapes', 'M3 13h8v8H3ZM16 3a4.500 4.500 0 1 0 .1 0M13 21l4-7 4 7Z')}
    ${tool('text', 'Words', 'M4 7V4h16v3M12 4v16M8 20h8')}
    ${tool('photo', 'Picture', 'M3 4h18v16H3ZM3 16l5-5 4 4 3-3 6 5M8 8h.1')}
    ${tool('cut', 'Cut out', 'M6 3l9 13M18 3 9 16M6 21a3 3 0 1 0-.1-6M18 21a3 3 0 1 1 .1-6')}
  </div>
  <div class="pm-more"></div>
  <div class="ps-colours pm-colours" role="group" aria-label="Colour"></div>
  <div class="pm-edges" role="group" aria-label="Edge around the sticker"></div>
</div>`
}

/** `shop` is the paint shop: { root, icons, say, stop, done(record) }. */
export function maker(host, store, shop) {
  const { icons: ICONS, root, say } = shop
  const box = document.createElement('div')
  box.className = 'pm'
  box.hidden = true
  box.innerHTML = PAGE(ICONS)
  root.append(box)
  const $ = q => box.querySelector(q)
  const board = $('.pm-board')
  const on = (el, type, fn, more) => el.addEventListener(type, fn, { signal: shop.stop, ...more })
  const file = document.createElement('input')
  file.type = 'file'
  file.accept = 'image/png,image/webp,image/jpeg,image/gif,image/avif,image/svg+xml'
  file.hidden = true
  box.append(file)

  // Canvases in the history are never drawn on again: a change makes a new one.
  let paper = null // what is fixed
  let thing = null // what still moves: { kind, x, y, size, turn, … }
  let past = []
  let future = []
  let tool = 'brush'
  let colour = '#e4232b'
  let wide = 26
  let line = false // shapes: only the outline
  let words = 'FAST'
  let font = 'race'
  let rim = 'black'
  let reach = 0.14
  let edge = 'thick'
  let lasso = null
  let editing = null // the record that is changed
  let open = false

  const state = () => ({ paper, thing: thing && { ...thing } })
  const keep = was => {
    past.push(was)
    if (past.length > 30) past.shift()
    future = []
    bar()
  }
  function travel(a, b) {
    if (!a.length) return
    b.push(state())
    ;({ paper, thing } = a.pop())
    draw()
    panel()
  }

  const fontOf = f => `${FONTS[f][1]} 100px ${FONTS[f][2]},sans-serif`
  const measure = sheetOf(8).getContext('2d')
  /** Half the width and height of the loose thing, in pixels of the board. */
  function half(t) {
    if (t.kind === 'image') {
      const k = t.size / Math.max(t.image.width, t.image.height)
      return [(t.image.width * k) / 2, (t.image.height * k) / 2]
    }
    if (t.kind === 'text') {
      measure.font = fontOf(t.font)
      const w = Math.max(20, measure.measureText(t.words).width)
      return [((w + 12) * t.size) / 200, (t.size * 0.94) / 2]
    }
    return [t.size / 2, t.size / 2]
  }
  function put(ctx, t) {
    ctx.save()
    ctx.translate(t.x, t.y)
    ctx.rotate(t.turn)
    if (t.flip) ctx.scale(-1, 1)
    ctx.imageSmoothingQuality = 'high'
    if (t.kind === 'image') {
      const [w, h] = half(t)
      ctx.drawImage(t.image, -w, -h, w * 2, h * 2)
    } else if (t.kind === 'shape') {
      const k = t.size / 2
      const p = shapePath(t.shape)
      if (t.line) {
        ctx.save()
        ctx.scale(k, k)
        ctx.clip(p)
        ctx.lineWidth = (t.wide * 2) / k
        ctx.lineJoin = 'round'
        ctx.strokeStyle = t.colour
        ctx.stroke(p)
        ctx.restore()
      } else {
        ctx.scale(k, k)
        ctx.fillStyle = t.colour
        ctx.fill(p)
      }
    } else {
      const k = t.size / 100
      ctx.scale(k, k)
      const slant = FONTS[t.font][3]
      if (slant) ctx.transform(1, 0, slant, 1, 0, 0)
      ctx.font = fontOf(t.font)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      if (t.rim !== 'none') {
        ctx.lineJoin = 'round'
        ctx.lineWidth = 15
        ctx.strokeStyle = t.rim === 'white' ? '#fffdf6' : '#15161b'
        ctx.strokeText(t.words, 0, 33)
      }
      ctx.fillStyle = t.colour
      ctx.fillText(t.words, 0, 33)
    }
    ctx.restore()
  }
  /** Fixes the loose thing on the paper. */
  function press() {
    if (!thing) return
    paper = copyOf(paper)
    put(paper.getContext('2d'), thing)
    thing = null
  }
  function whole() {
    if (!thing) return paper
    const c = copyOf(paper)
    put(c.getContext('2d'), thing)
    return c
  }

  let due = 0
  const draw = () => (due ||= requestAnimationFrame(paint))
  function paint() {
    due = 0
    if (!open) return
    const ctx = board.getContext('2d')
    ctx.clearRect(0, 0, SIZE, SIZE)
    const [, r] = EDGES[edge]
    ctx.drawImage(edged(whole(), r, '#fffdf6'), -r, -r)
    if (lasso?.length > 1) {
      ctx.beginPath()
      lasso.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      for (const [w, c, dash] of [
        [6, '#0b0c0a', []],
        [3, '#ebff00', [10, 8]],
      ]) {
        ctx.lineWidth = w
        ctx.strokeStyle = c
        ctx.setLineDash(dash)
        ctx.stroke()
      }
      ctx.setLineDash([])
    }
    if (!thing) return
    const [w, h] = half(thing)
    ctx.save()
    ctx.translate(thing.x, thing.y)
    ctx.rotate(thing.turn)
    for (const [l, c] of [
      [5, '#0b0c0a'],
      [2.5, '#ebff00'],
    ]) {
      ctx.lineWidth = l
      ctx.strokeStyle = c
      ctx.strokeRect(-w - 6, -h - 6, w * 2 + 12, h * 2 + 12)
    }
    ctx.restore()
    const [gx, gy] = corner()
    ctx.beginPath()
    ctx.arc(gx, gy, 19, 0, 7)
    ctx.fillStyle = '#ebff00'
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#0b0c0a'
    ctx.beginPath()
    ctx.arc(gx, gy, 9, -0.4, 4.3)
    ctx.stroke()
  }
  /** The grip at the lower right corner; it stays on the board. */
  function corner() {
    const [w, h] = half(thing)
    const [c, s] = [Math.cos(thing.turn), Math.sin(thing.turn)]
    const x = thing.x + (w + 6) * c - (h + 6) * s
    const y = thing.y + (w + 6) * s + (h + 6) * c
    return [clamp(x, 22, SIZE - 22), clamp(y, 22, SIZE - 22)]
  }

  // ---- panels ----
  function bar() {
    $('.pm-hint').hidden = !!thing || !!past.length || !!editing
    $('[data-mk=undo]').disabled = !past.length
    $('[data-mk=redo]').disabled = !future.length
  }
  const swatches = () =>
    COLOURS.map(
      c =>
        `<button type="button" data-mk="colour:${c}" class="${c === colour ? 'on' : ''}" style="--c:${c}" aria-label="Colour ${c}"></button>`,
    ).join('') +
    `<label class="ps-any" title="Any colour"><input type="color" value="${colour}" aria-label="Any colour"></label>`
  const outline = id =>
    `<svg viewBox="-1.1 -1.1 2.2 2.2" aria-hidden="true"><path fill="currentColor" d="${SHAPES[id][1]}"/></svg>`
  const slider = (id, label, min, max, value) =>
    `<label class="pm-range"><span>${label}</span><input type="range" min="${min}" max="${max}" value="${value}" data-mr="${id}" style="--at:${((value - min) / (max - min)) * 100}%"></label>`
  const pickOne = (list, now, act) =>
    `<div class="pm-row">${list
      .map(
        ([id, label]) =>
          `<button type="button" class="pm-pick" data-mk="${act}:${id}" aria-pressed="${id === now}">${label}</button>`,
      )
      .join('')}</div>`
  function panel() {
    if (!open) return
    bar()
    for (const b of box.querySelectorAll('.pm-tools button'))
      b.setAttribute('aria-pressed', String(b.dataset.mk === 'tool:' + tool))
    const loose = thing
      ? `<div class="pm-row"><button type="button" class="pm-pick" data-mk="press">Fix it here</button><button type="button" class="pm-pick" data-mk="flip">Flip</button><button type="button" class="pm-pick" data-mk="drop">Delete</button></div>`
      : ''
    $('.pm-more').innerHTML =
      tool === 'brush' || tool === 'eraser'
        ? slider('wide', 'Width', 4, 90, wide)
        : tool === 'shape'
          ? `<div class="pm-shapes">${Object.keys(SHAPES)
              .map(
                id =>
                  `<button type="button" data-mk="shape:${id}" aria-label="${SHAPES[id][0]}" title="${SHAPES[id][0]}">${outline(id)}</button>`,
              )
              .join('')}</div>` +
            pickOne(
              [
                ['full', 'Filled'],
                ['line', 'Outline'],
              ],
              line ? 'line' : 'full',
              'line',
            ) +
            (line ? slider('wide', 'Width', 4, 90, wide) : '') +
            loose
          : tool === 'text'
            ? `<input type="text" class="pm-words" maxlength="24" value="${words.replace(/[&"<]/g, c => `&#${c.charCodeAt(0)};`)}" aria-label="Words on the sticker" autocomplete="off" spellcheck="false">` +
              pickOne(
                Object.entries(FONTS).map(([id, f]) => [id, f[0]]),
                font,
                'font',
              ) +
              pickOne(
                [
                  ['none', 'No line'],
                  ['black', 'Black line'],
                  ['white', 'White line'],
                ],
                rim,
                'rim',
              ) +
              loose
            : tool === 'photo'
              ? `<button type="button" class="pm-pick" data-mk="file">Choose a picture</button><p class="note">A picture without a background is best. If it has one, use Cut out.</p>${loose}`
              : `<div class="pm-row"><button type="button" class="pm-pick" data-mk="behind">Remove background</button><button type="button" class="pm-pick" data-mk="lasso" aria-pressed="${!!lasso}">Draw a line</button></div>` +
                slider('reach', 'Strength', 2, 50, Math.round(reach * 100)) +
                `<div class="pm-shapes">${[
                  'circle',
                  'square',
                  'star',
                  'burst',
                  'heart',
                  'shield',
                  'triangle',
                ]
                  .map(
                    id =>
                      `<button type="button" data-mk="mask:${id}" aria-label="Cut as ${SHAPES[id][0].toLowerCase()}" title="Cut as ${SHAPES[id][0].toLowerCase()}">${outline(id)}</button>`,
                  )
                  .join('')}</div>` +
                `<p class="note">${lasso ? 'Draw around the part you want to keep.' : 'Tap a colour on the sticker to remove it.'}</p>`
    $('.pm-colours').innerHTML = swatches()
    $('.pm-colours').hidden = tool === 'eraser' || tool === 'cut' || tool === 'photo'
    $('.pm-edges').innerHTML = pickOne(
      Object.entries(EDGES).map(([id, e]) => [id, e[0]]),
      edge,
      'edge',
    )
  }

  // ---- cutting ----
  /** Cuts the loose picture, or the whole paper. fn(canvas, toLocal) changes a copy. */
  function cut(fn) {
    const was = state()
    if (thing?.kind === 'image') {
      const t = thing
      const image = copyOf(t.image)
      const k = Math.max(t.image.width, t.image.height) / t.size
      const [c, s] = [Math.cos(t.turn), Math.sin(t.turn)]
      const local = (x, y) => {
        const [dx, dy] = [x - t.x, y - t.y]
        return [
          (dx * c + dy * s) * k * (t.flip ? -1 : 1) + image.width / 2,
          (dy * c - dx * s) * k + image.height / 2,
        ]
      }
      if (fn(image, local) === false) return
      thing = { ...t, image }
    } else {
      press()
      const next = copyOf(paper)
      if (fn(next, (x, y) => [x, y]) === false) {
        ;({ paper, thing } = was)
        return
      }
      paper = next
    }
    keep(was)
    host.paint3d.cue('click')
    draw()
    panel()
  }
  const wipe = seeds =>
    cut((canvas, local) => {
      const data = pixels(canvas)
      if (!clearLike(data, seeds(canvas, local), reach)) return false
      canvas.getContext('2d').putImageData(data, 0, 0)
    })
  function keepInside(points) {
    if (points.length < 3) return
    cut((canvas, local) => {
      const ctx = canvas.getContext('2d')
      ctx.globalCompositeOperation = 'destination-in'
      ctx.beginPath()
      points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](...local(x, y)))
      ctx.closePath()
      ctx.fill()
    })
  }

  // ---- hands ----
  const fingers = new Map()
  let act = null
  const at = e => {
    const r = board.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * SIZE, ((e.clientY - r.top) / r.height) * SIZE]
  }
  const pair = () => {
    const [a, b] = [...fingers.values()]
    return {
      x: (a[0] + b[0]) / 2,
      y: (a[1] + b[1]) / 2,
      far: Math.max(10, Math.hypot(b[0] - a[0], b[1] - a[1])),
      angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
    }
  }
  const inThing = ([x, y]) => {
    const [w, h] = half(thing)
    const [c, s] = [Math.cos(thing.turn), Math.sin(thing.turn)]
    const [dx, dy] = [x - thing.x, y - thing.y]
    return Math.abs(dx * c + dy * s) < w + 14 && Math.abs(dy * c - dx * s) < h + 14
  }
  function stroke(from, to) {
    const ctx = paper.getContext('2d')
    ctx.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over'
    ctx.strokeStyle = colour
    ctx.lineWidth = wide
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(...from.last)
    // Through the middles of the way, so that fast lines stay round.
    const mid = [(from.p[0] + to[0]) / 2, (from.p[1] + to[1]) / 2]
    ctx.quadraticCurveTo(...from.p, ...mid)
    ctx.stroke()
    from.last = mid
    from.p = to
  }
  on(board, 'pointerdown', e => {
    if (e.button || fingers.size > 1) return
    e.preventDefault()
    board.focus({ preventScroll: true })
    board.setPointerCapture(e.pointerId)
    const p = at(e)
    fingers.set(e.pointerId, p)
    if (fingers.size === 2) {
      if (act?.was && act.kind === 'stroke') ({ paper, thing } = act.was)
      act = thing ? { kind: 'pinch', was: state(), t: { ...thing }, from: pair() } : null
      draw()
      return
    }
    const was = state()
    if (tool === 'cut' && lasso) {
      lasso = [p]
      act = { kind: 'lasso' }
    } else if (thing && Math.hypot(...corner().map((c, i) => c - p[i])) < 34) {
      act = {
        kind: 'grip',
        was,
        t: { ...thing },
        far: Math.max(8, Math.hypot(p[0] - thing.x, p[1] - thing.y)),
        angle: Math.atan2(p[1] - thing.y, p[0] - thing.x),
      }
    } else if (tool === 'cut') act = { kind: 'tap', p }
    else if (thing && inThing(p))
      act = { kind: 'move', was, dx: thing.x - p[0], dy: thing.y - p[1] }
    else if (tool === 'brush' || tool === 'eraser') {
      press()
      paper = copyOf(paper)
      act = { kind: 'stroke', was, p, last: p }
      stroke(act, [p[0] + 0.1, p[1]])
      $('.pm-hint').hidden = true
      draw()
    } else if (thing) {
      press()
      keep(was)
      draw()
      panel()
    }
  })
  on(board, 'pointermove', e => {
    if (!fingers.has(e.pointerId) || !act) return
    const p = at(e)
    fingers.set(e.pointerId, p)
    if (act.kind === 'stroke') for (const m of e.getCoalescedEvents?.() ?? [e]) stroke(act, at(m))
    else if (act.kind === 'lasso') lasso.push(p)
    else if (act.kind === 'tap') {
      // A drag moves the picture, only a tap cuts.
      if (thing && Math.hypot(p[0] - act.p[0], p[1] - act.p[1]) > 12)
        act = { kind: 'move', was: state(), dx: thing.x - act.p[0], dy: thing.y - act.p[1] }
    } else if (act.kind === 'move') {
      thing = { ...thing, x: p[0] + act.dx, y: p[1] + act.dy }
      for (const k of ['x', 'y']) if (Math.abs(thing[k] - SIZE / 2) < 6) thing[k] = SIZE / 2
      act.done = true
    } else if (act.kind === 'grip') {
      const { t } = act
      let turn = t.turn + Math.atan2(p[1] - t.y, p[0] - t.x) - act.angle
      const step = Math.round(turn / (Math.PI / 4)) * (Math.PI / 4)
      if (Math.abs(turn - step) < 0.06) turn = step
      const size = (t.size * Math.hypot(p[0] - t.x, p[1] - t.y)) / act.far
      thing = { ...thing, turn, size: clamp(size, 16, 1400) }
      act.done = true
    } else if (act.kind === 'pinch' && fingers.size === 2) {
      const [t, now] = [act.t, pair()]
      thing = {
        ...thing,
        x: t.x + now.x - act.from.x,
        y: t.y + now.y - act.from.y,
        turn: t.turn + now.angle - act.from.angle,
        size: clamp((t.size * now.far) / act.from.far, 16, 1400),
      }
      act.done = true
    }
    draw()
  })
  const end = e => {
    if (!fingers.delete(e.pointerId) || !act) return
    const a = act
    act = null
    if (a.kind === 'stroke' || a.done) keep(a.was)
    if (e.type === 'pointercancel') lasso &&= []
    else if (a.kind === 'lasso') {
      const points = lasso
      lasso = null
      keepInside(points)
    } else if (a.kind === 'tap') wipe((c, local) => [local(...a.p)])
    draw()
    panel()
  }
  on(board, 'pointerup', end)
  on(board, 'pointercancel', end)

  // ---- buttons ----
  const loose = next => {
    const was = state()
    press()
    thing = { x: SIZE / 2, y: SIZE / 2, turn: 0, ...next }
    keep(was)
    draw()
    panel()
  }
  /** Changes the loose thing when it is of this kind. */
  const recast = (kind, part) => {
    if (thing?.kind !== kind) return
    const was = state()
    thing = { ...thing, ...part }
    keep(was)
    draw()
  }
  const fit = (t, most) => {
    const w = half({ ...t, size: 100 })[0] * 2
    return { ...t, size: clamp((most / w) * 100, 40, 260) }
  }
  function write() {
    if (words.trim()) loose(fit({ kind: 'text', words, font, rim, colour, size: 100 }, SIZE * 0.86))
  }
  async function bring(source) {
    const url = source instanceof Blob ? URL.createObjectURL(source) : source
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      const k = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight))
      const c = sheetOf(Math.round(image.naturalWidth * k), Math.round(image.naturalHeight * k))
      const ctx = c.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(image, 0, 0, c.width, c.height)
      loose({ kind: 'image', image: c, size: SIZE * 0.9 })
      tool = 'cut'
      panel()
    } catch {
      say('This picture could not be opened.')
    } finally {
      if (url !== source) URL.revokeObjectURL(url)
    }
  }
  const run = {
    close() {
      hide()
      shop.done(null)
    },
    undo: () => travel(past, future),
    redo: () => travel(future, past),
    async save() {
      const c = trimmed(edged(whole(), EDGES[edge][1], '#fffdf6'))
      if (!c) return say('Draw something first.')
      const record = await store.add(c, {
        sticker: true,
        name: editing?.sticker ? editing.name : 'My sticker',
      })
      hide()
      shop.done(record)
    },
    tool(id) {
      lasso = null
      if (tool === id && id !== 'photo') return
      tool = id
      // Painting goes on top of what was loose.
      if ((id === 'brush' || id === 'eraser') && thing) return run.press()
      if (id === 'text' && thing?.kind !== 'text') write()
      if (id === 'photo' && thing?.kind !== 'image') file.click()
      panel()
      draw()
    },
    file: () => file.click(),
    colour(c) {
      colour = c
      if (thing && thing.kind !== 'image') recast(thing.kind, { colour })
      panel()
    },
    shape: id => loose({ kind: 'shape', shape: id, line, wide, colour, size: 260 }),
    line(id) {
      line = id === 'line'
      recast('shape', { line, wide })
      panel()
    },
    font(id) {
      font = id
      recast('text', { font })
      panel()
    },
    rim(id) {
      rim = id
      recast('text', { rim })
      panel()
    },
    edge(id) {
      edge = id
      draw()
      panel()
    },
    press() {
      const was = state()
      press()
      keep(was)
      draw()
      panel()
    },
    flip: () => thing && recast(thing.kind, { flip: !thing.flip }),
    drop() {
      const was = state()
      thing = null
      keep(was)
      draw()
      panel()
    },
    behind: () =>
      wipe(({ width: w, height: h }) => {
        const m = 1
        return [
          [m, m],
          [w / 2, m],
          [w - 1 - m, m],
          [w - 1 - m, h / 2],
          [w - 1 - m, h - 1 - m],
          [w / 2, h - 1 - m],
          [m, h - 1 - m],
          [m, h / 2],
        ]
      }),
    lasso() {
      lasso = lasso ? null : []
      panel()
      draw()
    },
    mask: id =>
      cut(canvas => {
        const ctx = canvas.getContext('2d')
        ctx.globalCompositeOperation = 'destination-in'
        ctx.translate(canvas.width / 2, canvas.height / 2)
        const k = (Math.min(canvas.width, canvas.height) / 2) * 0.98
        ctx.scale(k, k)
        ctx.fill(shapePath(id))
      }),
  }
  on(box, 'click', e => {
    e.stopPropagation()
    const b = e.target.closest('[data-mk]')
    if (!b || b.disabled) return
    const [name, ...rest] = b.dataset.mk.split(':')
    host.paint3d.cue(name === 'close' ? 'back' : 'click')
    Promise.resolve(run[name]?.(rest.join(':'))).catch(error => say(error.message))
  })
  on(box, 'input', e => {
    e.stopPropagation()
    const el = e.target
    if (el.dataset.mr) {
      const v = Number(el.value)
      el.style.setProperty('--at', ((v - el.min) / (el.max - el.min)) * 100 + '%')
      if (el.dataset.mr === 'reach') reach = v / 100
      else {
        wide = v
        if (thing?.kind === 'shape' && line) thing = { ...thing, wide }
        draw()
      }
    } else if (el.classList.contains('pm-words')) {
      words = el.value
      if (thing?.kind === 'text' && words.trim()) thing = { ...thing, words }
      else if (words.trim())
        loose(fit({ kind: 'text', words, font, rim, colour, size: 100 }, SIZE * 0.86))
      if (document.activeElement !== el) $('.pm-words')?.focus()
      draw()
    } else if (el.type === 'color' && hex(el.value)) {
      colour = el.value
      if (thing && thing.kind !== 'image') thing = { ...thing, colour }
      draw()
    }
  })
  on(box, 'change', e => {
    e.stopPropagation()
    if (e.target === file && file.files[0]) {
      bring(file.files[0])
      file.value = ''
    }
  })
  on(box, 'dragover', e => e.preventDefault())
  on(box, 'drop', e => {
    e.preventDefault()
    e.stopPropagation()
    const f = [...(e.dataTransfer?.files ?? [])].find(f => /^image\//.test(f.type))
    if (f) bring(f)
  })
  on(
    window,
    'keydown',
    e => {
      if (!open) return
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
      const typing = e.target.matches?.('input[type=text]')
      const stop = () => {
        e.preventDefault()
        e.stopPropagation()
      }
      if (key === 'Escape') {
        stop()
        run.close()
      } else if ((e.ctrlKey || e.metaKey) && (key === 'z' || key === 'y') && !typing) {
        stop()
        if (key === 'y' || e.shiftKey) run.redo()
        else run.undo()
      } else if (thing && e.target === board && !e.ctrlKey && !e.metaKey) {
        const step = e.shiftKey ? 20 : 4
        const part = {
          ArrowLeft: { x: thing.x - step },
          ArrowRight: { x: thing.x + step },
          ArrowUp: { y: thing.y - step },
          ArrowDown: { y: thing.y + step },
          '+': { size: thing.size * 1.05 },
          '=': { size: thing.size * 1.05 },
          '-': { size: thing.size / 1.05 },
          q: { turn: thing.turn - 0.07 },
          e: { turn: thing.turn + 0.07 },
          f: { flip: !thing.flip },
        }[key]
        if (key === 'Delete' || key === 'Backspace') {
          stop()
          run.drop()
        } else if (part) {
          stop()
          recast(thing.kind, part)
        }
      }
    },
    { capture: true },
  )

  function hide() {
    open = false
    box.hidden = true
    root.classList.remove('making')
    past = []
    future = []
    paper = thing = lasso = null
  }

  // ---- giving a sticker away ----
  function share(record) {
    const canvas = sheetOf(record.image.naturalWidth, record.image.naturalHeight)
    canvas.getContext('2d').drawImage(record.image, 0, 0)
    const link = stickerLink(canvas)
    const ask = document.createElement('div')
    ask.className = 'ps-ask'
    ask.setAttribute('role', 'dialog')
    ask.innerHTML = `<div><p>Share this sticker</p>
<button type="button" class="action" data-share="file">Save as file</button>
${link ? '<button type="button" class="tab" data-share="link">Copy link</button>' : ''}
<button type="button" class="tab" data-share="close">Close</button>
<small class="note">Import saved files with Add a picture.</small></div>`
    on(ask, 'click', async e => {
      e.stopPropagation()
      const what = e.target.closest('[data-share]')?.dataset.share
      if (!what) return
      if (what === 'file')
        canvas.toBlob(blob => {
          const a = document.createElement('a')
          a.href = URL.createObjectURL(blob)
          a.download = 'rover-sticker.png'
          a.click()
          setTimeout(() => URL.revokeObjectURL(a.href), 4000)
        }, 'image/png')
      if (what === 'link')
        try {
          await navigator.clipboard.writeText(link)
          say('Link copied.')
        } catch {
          say('Copying is not allowed here. Save it as a file instead.')
        }
      ask.remove()
    })
    root.append(ask)
    ask.querySelector('button').focus()
  }

  return {
    get busy() {
      return open
    },
    share,
    close: hide,
    /** `record` = a picture of the tray to change, or null for an empty sheet. */
    open(record) {
      open = true
      editing = record
      past = []
      future = []
      paper = sheetOf(SIZE)
      thing = null
      lasso = null
      edge = record ? 'none' : 'thick'
      tool = record ? 'cut' : 'brush'
      box.hidden = false
      root.classList.add('making')
      if (record) {
        const c = sheetOf(record.image.naturalWidth, record.image.naturalHeight)
        c.getContext('2d').drawImage(record.image, 0, 0)
        thing = { kind: 'image', image: c, x: SIZE / 2, y: SIZE / 2, turn: 0, size: SIZE * 0.94 }
      }
      panel()
      draw()
    },
    // For tests.
    state: () => ({ tool, thing, past: past.length, edge }),
    run,
    bring,
  }
}
