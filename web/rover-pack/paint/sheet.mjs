// The sheet of a rover: one texture with all panels, drawn on the processor
// when the rover is made or changed, never during a race.
import { boardOf, plate } from './draw.mjs'
import { livery } from './liveries.mjs'
import { SIX } from './shell.mjs'
import { drawItem } from './stick.mjs'

/** Widths of a sheet: the garage, your rover in a race, the others. */
export const WIDTH = {
  pit: [2048, 3072, 3072],
  hero: [1536, 1920, 1920],
  rival: [1024, 1024, 1024],
}

/** Draws the livery and the number on a canvas and returns its board. */
export function base(canvas, width, { skin, text, shell = SIX }) {
  const board = boardOf(shell, width)
  canvas.width = board.width
  canvas.height = board.height
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, board.width, board.height)
  livery(ctx, board, skin, text)
  plate(ctx, board, text)
  return board
}
/** Draws a whole sheet: the livery, then the pictures and stickers of a design. */
export function bake(canvas, width, look) {
  const board = base(canvas, width, look)
  const ctx = canvas.getContext('2d', { alpha: false })
  for (const item of look.design?.items ?? []) drawItem(ctx, board, item, look.pics)
  return board
}

export function makeSheet(T, width, look) {
  const canvas = document.createElement('canvas')
  bake(canvas, width, look)
  const map = new T.Canvas(canvas)
  map.colorSpace = T.space
  map.anisotropy = 8
  map.name = 'Paint of a rover'
  return { map, canvas }
}
