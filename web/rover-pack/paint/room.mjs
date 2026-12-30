// Today's race server (protocol 1) hands on one still picture of a player, up
// to 48 KB, as a decal on the side of the rover. Players with the old page see
// it there, whatever we put in. So we send one picture with all five sides:
// the middle of it is what the old page shows on the side of the rover, and
// the rest lies outside of the panel, where the old page draws nothing.
import { onFace, boardOf } from './draw.mjs'
import { drawItem } from './stick.mjs'
import { SIX } from './shell.mjs'

const BYTES = 49152
// The panel of the old page on the left and right side, in metres of our panels.
const PANEL = { wide: 0.486, u: { left: 0.092, right: -0.092 }, v: 0.3905 }
const WIDE = 1.64 // the picture is square, in metres of the rover
const MOST = 1024 // pixels, as on the old page
// The scale of the decal tells pages with this pack what they get.
const MARK = { left: 3.3745, right: 3.3746 }
const GAP = 0.01

/** Where the panels lie on the picture, in metres from its middle. */
export function plan(middle) {
  const other = middle === 'left' ? 'right' : 'left'
  const c = SIX.cell
  const cells = {}
  const put = (side, x, y) => (cells[side] = { x, y, w: c[side].w, h: c[side].h })
  const m = c[middle]
  put(middle, m.u0 - PANEL.u[middle], PANEL.v - m.v1)
  const mid = cells[middle]
  // The free column is on the side of the nose: lid and back wall go there.
  const column = middle === 'left' ? w => WIDE / 2 - w : () => -WIDE / 2
  put('lid', column(c.lid.w), -WIDE / 2)
  put('back', column(c.back.w), -WIDE / 2 + c.lid.h + GAP)
  const row = middle === 'left' ? () => -WIDE / 2 : w => WIDE / 2 - w
  put('front', row(c.front.w), mid.y - GAP - c.front.h)
  put(other, row(c[other].w), mid.y + mid.h + GAP)
  return cells
}

/** Draws what a room picture holds onto the sheet of a rover. */
export function roomSheet(ctx, board, { image, middle }) {
  const cells = plan(middle)
  const k = image.width / WIDE
  for (const [side, at] of Object.entries(cells))
    onFace(ctx, side, board, () => {
      // The panel of this body, stretched when it is another kind.
      const [a0, a1, b0, b1] = SIX.face[side]
      const [u0, u1, v0, v1] = board.shell.face[side]
      const [w, h] = [(u1 - u0) / (a1 - a0), (v1 - v0) / (b1 - b0)]
      const c = SIX.cell[side]
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(
        image,
        (at.x + WIDE / 2) * k,
        (at.y + WIDE / 2) * k,
        at.w * k,
        at.h * k,
        (u0 + (c.u0 - a0) * w) * 1000,
        -(v1 + (c.v1 - b1) * h) * 1000,
        at.w * w * 1000,
        at.h * h * 1000,
      )
    })
}

/** The picture for the room as a canvas, `k` pixels a metre. */
export function roomCanvas(design, pics, middle, k) {
  const cells = plan(middle)
  // First every panel on a clear sheet, then each one to its place.
  const board = boardOf(SIX, k * SIX.sheet.width)
  const sheet = document.createElement('canvas')
  sheet.width = Math.ceil(board.width)
  sheet.height = Math.ceil(board.height)
  const pen = sheet.getContext('2d')
  for (const item of design.items) drawItem(pen, board, item, pics)
  const out = document.createElement('canvas')
  out.width = out.height = Math.min(MOST, Math.round(WIDE * k))
  const ctx = out.getContext('2d')
  for (const [side, at] of Object.entries(cells)) {
    const c = SIX.cell[side]
    ctx.drawImage(
      sheet,
      c.x * board.scale,
      c.y * board.scale,
      c.w * board.scale,
      c.h * board.scale,
      (at.x + WIDE / 2) * k,
      (at.y + WIDE / 2) * k,
      at.w * k,
      at.h * k,
    )
  }
  return out
}

/** The decal for today's server: { src, side, x, y, scale, rotation }, or null. */
export async function forRoom(art, tools) {
  if (!art?.design?.items.length) return null
  const on = side => art.design.items.some(i => i.side === side)
  const middle = on('right') && !on('left') ? 'right' : 'left'
  const seat = {
    side: on('left') && on('right') ? 'both' : middle,
    x: 0.5,
    y: 0.5,
    scale: MARK[middle],
    rotation: 0,
  }
  for (const [k, quality] of [
    [MOST / WIDE, 0.86],
    [560, 0.82],
    [500, 0.78],
    [440, 0.74],
    [360, 0.7],
    [290, 0.64],
    [230, 0.56],
    [170, 0.5],
    [120, 0.4],
  ]) {
    const canvas = roomCanvas(art.design, art.pics, middle, k)
    const blob = await new Promise(done => canvas.toBlob(done, 'image/webp', quality))
    let src
    if (blob?.type === 'image/webp') {
      if (blob.size > BYTES) continue
      src = tools.still(await read(blob))
    } else src = tools.lossless(canvas)
    src = src && tools.still(src)
    if (src) return { src, ...seat }
  }
  return null
}
const read = blob =>
  new Promise((done, fail) => {
    const r = new FileReader()
    r.onload = () => done(r.result)
    r.onerror = () => fail(r.error)
    r.readAsDataURL(blob)
  })

/** What a decal from the room is: { image, middle } when it holds all sides, else null. */
export function fromRoom(decal, image) {
  if (decal?.x !== 0.5 || decal.y !== 0.5 || decal.rotation !== 0) return null
  const middle = Object.keys(MARK).find(m => Math.abs(MARK[m] - decal.scale) < 5e-5)
  return middle ? { image, middle } : null
}
