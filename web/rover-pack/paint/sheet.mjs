// The sheet of a rover: one texture with all panels, drawn on the processor
// when the rover is made or changed, never during a race.
import { boardOf, plate } from './draw.mjs'
import { livery } from './liveries.mjs'
import { roomSheet } from './room.mjs'
import { SIX } from './shell.mjs'
import { drawItem } from './stick.mjs'

/** Widths of a sheet: the garage, your rover in a race, the others. */
export const WIDTH = {
  pit: [2048, 3072, 3072],
  hero: [1536, 1920, 1920],
  rival: [768, 1024, 1024],
}

/** Draws the livery and the number on a canvas and returns its board. */
export function base(canvas, width, { skin, text, shell = SIX, jets = 0 }) {
  const board = boardOf(shell, width)
  if (canvas.width !== board.width) canvas.width = board.width
  if (canvas.height !== board.height) canvas.height = board.height
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, board.width, board.height)
  livery(ctx, board, skin, text, jets)
  plate(ctx, board, text)
  return board
}

/**
 * Draws a whole sheet: the livery, then the pictures and stickers.
 * look = { skin, text, shell, jets, design, pics: { key: image }, room: { image, middle } }
 */
export function bake(canvas, width, look) {
  const board = base(canvas, width, look)
  const ctx = canvas.getContext('2d', { alpha: false })
  for (const item of look.design?.items ?? []) drawItem(ctx, board, item, look.pics)
  if (look.room) roomSheet(ctx, board, look.room)
  return board
}

/** The texture of a rover. `draw(look)` paints it anew. */
export function makeSheet(T, width, look) {
  const canvas = document.createElement('canvas')
  const sheet = {
    canvas,
    look,
    board: bake(canvas, width, look),
    map: new T.Canvas(canvas),
    draw(next) {
      sheet.look = { ...sheet.look, design: null, pics: null, room: null, ...next }
      sheet.board = bake(canvas, width, sheet.look)
      sheet.map.needsUpdate = true
    },
  }
  sheet.map.colorSpace = T.space
  sheet.map.anisotropy = 8
  sheet.map.name = 'Paint of a rover'
  return sheet
}
