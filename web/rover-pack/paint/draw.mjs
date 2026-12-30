// Drawing on the panels of the shell. One unit is one millimetre, x goes to
// the right and y down, and [0, 0] is u = 0, v = 0 of the panel.
// A `board` says where: { shell, scale }, scale = pixels a metre.
import { SIX } from './shell.mjs'

/** Runs `fn` with the pen on one panel. Drawing outside it is cut off. */
export function onFace(ctx, side, { shell, scale }, fn, spill = 0.005) {
  const c = shell.cell[side]
  ctx.save()
  ctx.beginPath()
  ctx.rect(
    (c.x - spill) * scale,
    (c.y - spill) * scale,
    (c.w + spill * 2) * scale,
    (c.h + spill * 2) * scale,
  )
  ctx.clip()
  ctx.translate((c.x - c.u0) * scale, (c.y + c.v1) * scale)
  ctx.scale(scale / 1000, scale / 1000)
  fn(ctx, side)
  ctx.restore()
}
/** The same for the liveries: they are drawn for the body of the game and stretched to others. */
export function onPanel(ctx, side, board, fn) {
  if (board.shell === SIX) return onFace(ctx, side, board, fn)
  const [a0, a1, b0, b1] = SIX.face[side]
  const [u0, u1, v0, v1] = board.shell.face[side]
  const [w, h] = [(u1 - u0) / (a1 - a0), (v1 - v0) / (b1 - b0)]
  onFace(ctx, side, board, () => {
    ctx.transform(w, 0, 0, h, (u0 - a0 * w) * 1000, -(v0 - b0 * h) * 1000)
    fn(ctx, side)
  })
}

/**
 * Draws one half of a belt around the rover and its mirror image: x runs from
 * the middle of the front (-601) along the side to the middle of the back (603).
 */
export function belt(ctx, board, fn) {
  const half = (side, turn, shift, cut) =>
    onPanel(ctx, side, board, () => {
      if (cut) {
        ctx.beginPath()
        ctx.rect(cut[0], -900, cut[1], 900)
        ctx.clip()
      }
      ctx.transform(turn, 0, 0, 1, shift, 0)
      fn(ctx, turn)
    })
  half('left', 1, 0)
  half('right', -1, 0)
  half('back', 1, -603.5, [-300, 300.3])
  half('back', -1, 603.5, [-0.3, 300.3])
  half('front', 1, 601.4, [-0.3, 300.3])
  half('front', -1, -601.4, [-300, 300.3])
}

export function poly(ctx, fill, ...p) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.moveTo(p[0], p[1])
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1])
  ctx.closePath()
  ctx.fill()
}
export function shape(ctx, fill, d) {
  ctx.fillStyle = fill
  ctx.fill(new Path2D(d))
}
export function disc(ctx, fill, x, y, r) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

let glyphs = []
export const digitPath = d => glyphs[d]
export const useDigits = list => (glyphs = list.map(d => new Path2D(d)))
/** Racing digits, `h` high, with the middle at [x, y]. `turn` -1 undoes a mirror. */
export function digits(ctx, text, x, y, h, fill, { slant = 0.18, turn = 1, edge, line = 0 } = {}) {
  const wide = (text.length * 66 - 6) / 100
  ctx.save()
  ctx.translate(x, y)
  ctx.scale((turn * h) / 100, h / 100)
  ctx.transform(1, 0, -slant, 1, 0, 0)
  ctx.translate(-wide * 50, -50)
  for (const c of text) {
    if (edge) {
      ctx.strokeStyle = edge
      ctx.lineWidth = line
      ctx.lineJoin = 'round'
      ctx.stroke(glyphs[c])
    }
    ctx.fillStyle = fill
    ctx.fill(glyphs[c], 'evenodd')
    ctx.translate(66, 0)
  }
  ctx.restore()
}

/** The plate on the lid: white plastic with the number. */
export function plate(ctx, { shell, scale }, text) {
  const p = shell.plate
  ctx.save()
  ctx.scale(scale, scale)
  ctx.fillStyle = '#fff'
  ctx.fillRect(p.x - 0.005, p.y - 0.005, p.w + 0.01, p.h + 0.01)
  ctx.translate(p.x + p.w - 0.123, p.y + 0.01)
  ctx.scale(0.001, 0.001)
  digits(ctx, text, 60.4, 32.6, 47.6, '#09090c', { slant: 0.037 })
  ctx.restore()
}

export const boardOf = (shell, width) => ({
  shell,
  width,
  height: Math.round(width / 2),
  scale: width / shell.sheet.width,
})
