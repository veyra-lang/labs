// Draws a sticker on a canvas.
import { digitPath, onFace } from './draw.mjs'
import { NEXT, carry, unfold } from './shell.mjs'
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
let held = 0 // pixels in `ready`
const MOST = 5e6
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
  held += c.width * c.height
  for (const [k, old] of ready) {
    if (held <= MOST) break
    held -= old.width * old.height
    ready.delete(k)
  }
  ready.set(key, c)
  return c
}

/** Where an item lies on a body: { side, u, v, long, angle } in metres and radians. */
export function lay(item, shell) {
  const [u0, u1, v0, v1] = shell.face[item.side]
  const [w, h] = [u1 - u0, v1 - v0]
  return {
    u: u0 + item.x * w,
    v: v1 - item.y * h,
    long: item.size * Math.sqrt(w * h),
    angle: (item.turn * Math.PI) / 180,
  }
}
/** The other way: a place on a body as { side, x, y }. */
export function lift(shell, side, u, v) {
  const [u0, u1, v0, v1] = shell.face[side]
  return { side, x: (u - u0) / (u1 - u0), y: (v1 - v) / (v1 - v0) }
}

const sizes = image => [image.naturalWidth || image.width, image.naturalHeight || image.height]
/** The width and height of an item in metres. */
export function extent(item, shell, pics) {
  const { long } = lay(item, shell)
  const own = item.id[0] === '#' && pics?.[item.id.slice(1)]
  const [w, h] = own ? sizes(own) : item.id[0] === '#' ? [1, 1] : boxOf(item.id)
  const k = long / Math.max(w, h)
  return [w * k, h * k]
}
const boxOf = id => {
  const { w, h } = sizeOf(id)
  return [w, h]
}
/** Every surface an item reaches: [{ side, u, v, angle }], its own one first. */
export function spread(item, shell, pics) {
  const { u, v, long, angle } = lay(item, shell)
  const out = [{ side: item.side, u, v, angle }]
  if (item.only) return out
  const [w, h] = extent(item, shell, pics)
  const reach = Math.hypot(w, h) / 2
  for (const side of NEXT[item.side]) {
    const t = unfold(item.side, side, u, v, long / 2, shell)
    if (!t || t.far > reach) continue
    const [x, y] = carry(t, u, v)
    out.push({ side, u: x, v: y, angle: angle - t.turn })
  }
  return out
}
/** Whether a place of the body lies on an item. */
export function covers(item, shell, pics, side, u, v) {
  const [w, h] = extent(item, shell, pics)
  return spread(item, shell, pics).some(p => {
    if (p.side !== side) return false
    const [dx, dy] = [u - p.u, p.v - v]
    const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)]
    return Math.abs(dx * c + dy * s) <= w / 2 && Math.abs(dy * c - dx * s) <= h / 2
  })
}

/** Draws one item on its surface and, over the edges, on the ones beside it. */
export function drawItem(ctx, board, item, pics, mark) {
  const { shell, scale } = board
  const own = item.id[0] === '#'
  const image = own
    ? pics?.[item.id.slice(1)]
    : stickerImage(item.id, lay(item, shell).long * scale, item.tint)
  if (!image) return
  const [iw, ih] = sizes(image)
  const [w, h] = extent(item, shell, pics).map(v => v * 1000)
  for (const { side, u, v, angle } of spread(item, shell, pics))
    onFace(ctx, side, board, () => {
      ctx.translate(u * 1000, -v * 1000)
      ctx.rotate(angle)
      if (item.flip) ctx.scale(-1, 1)
      ctx.globalAlpha = item.alpha ?? 1
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(image, 0, 0, iw, ih, -w / 2, -h / 2, w, h)
      if (!mark) return
      ctx.globalAlpha = 1
      ctx.lineWidth = 2.4
      ctx.strokeStyle = '#0b0c0a'
      ctx.strokeRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6)
      ctx.strokeStyle = '#ebff00'
      ctx.setLineDash([9, 6])
      ctx.strokeRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6)
      ctx.setLineDash([])
    })
}
