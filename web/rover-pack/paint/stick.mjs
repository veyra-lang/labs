// Draws a sticker on a canvas.
import { digitPath } from './draw.mjs'
import { STICKERS, TINT } from './stickers.mjs'

const paths = new Map()
const path = d => paths.get(d) ?? (paths.set(d, new Path2D(d)), paths.get(d))
const EDGE = '#fffdf6'
const INK = '#15161b'

/** The size of a sticker with its edge, in its own units: { w, h, pad }. */
export function sizeOf(id) {
  const s = STICKERS[id]
  const pad = s.ink + s.cut + 0.5
  return { w: s.box[0] + pad * 2, h: s.box[1] + pad * 2, pad }
}

/** Draws sticker `id` with its middle at [0, 0] and its longer side `size` long. */
export function drawSticker(ctx, id, size, tint) {
  const s = STICKERS[id]
  const { w, h } = sizeOf(id)
  const colour = c => (c === TINT ? (tint ?? s.tint) : c)
  const k = size / Math.max(w, h)
  ctx.save()
  ctx.scale(k, k)
  ctx.translate(-s.box[0] / 2, -s.box[1] / 2)
  ctx.lineJoin = ctx.lineCap = 'round'
  const each = fn => {
    for (const layer of s.art) {
      if (layer.text !== undefined) {
        ctx.save()
        letters(ctx, layer)
        fn(layer)
        ctx.restore()
        continue
      }
      fn(layer)
      if (layer[2] !== 'm') continue
      ctx.save()
      ctx.translate(s.box[0], 0)
      ctx.scale(-1, 1)
      fn(layer)
      ctx.restore()
    }
    if (s.digit !== undefined) {
      ctx.save()
      ctx.transform(1, 0, -0.12, 1, 8, 0)
      fn([TINT, digitPath(s.digit)])
      ctx.restore()
    }
  }
  const outline = (width, ink) => {
    ctx.strokeStyle = ctx.fillStyle = ink
    each(l => {
      ctx.lineWidth = width * 2 + (l[4] ?? 0)
      if (l.text !== undefined) ctx.strokeText(l.text, 0, 0)
      else {
        const p = typeof l[1] === 'string' ? path(l[1]) : l[1]
        ctx.stroke(p)
        if (l[0]) ctx.fill(p)
      }
    })
  }
  if (s.cut) outline(s.ink + s.cut, EDGE)
  if (s.ink) outline(s.ink, INK)
  each(l => {
    if (l.text !== undefined) {
      ctx.fillStyle = colour(l.fill)
      ctx.fillText(l.text, 0, 0)
      return
    }
    const p = typeof l[1] === 'string' ? path(l[1]) : l[1]
    if (l[0]) {
      ctx.fillStyle = colour(l[0])
      ctx.fill(p, 'evenodd')
    } else {
      ctx.strokeStyle = colour(l[3])
      ctx.lineWidth = l[4]
      ctx.stroke(p)
    }
  })
  ctx.restore()
}

/** Sets the pen for a line of letters: its middle at [x, y], at most `wide` long. */
function letters(ctx, { text, x, y, size, font, wide }) {
  ctx.font =
    (font === 'Sprint' ? 'italic 800 ' : '700 ') + size + 'px ' + font + ', Impact, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  const m = ctx.measureText(text)
  const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
  const k = wide ? Math.min(1.6, wide / w) : 1
  ctx.translate(
    x + ((m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2) * k,
    y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
  )
  ctx.scale(k, 1)
}

const ready = new Map()
/** The sticker as a canvas, kept for the next time. `size` is its longer side in pixels. */
export function stickerImage(id, size, tint) {
  const steps = 2 ** Math.ceil(Math.log2(Math.max(32, size)))
  const key = id + steps + (tint ?? '')
  let c = ready.get(key)
  if (c) return c
  const { w, h } = sizeOf(id)
  const k = steps / Math.max(w, h)
  c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * k))
  c.height = Math.max(1, Math.round(h * k))
  const ctx = c.getContext('2d')
  ctx.translate(c.width / 2, c.height / 2)
  drawSticker(ctx, id, steps, tint)
  if (ready.size > 160) ready.delete(ready.keys().next().value)
  ready.set(key, c)
  return c
}
