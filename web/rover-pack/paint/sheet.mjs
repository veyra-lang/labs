// The sheet of a rover: one texture with all panels, drawn on the processor
// when the rover is made or changed, never during a race.
import { plate, size } from './draw.mjs'
import { livery } from './liveries.mjs'

/** Widths of a sheet: the garage, your rover in a race, the others. */
export const WIDTH = {
  pit: [2048, 3072, 3072],
  hero: [1536, 1920, 1920],
  rival: [1024, 1024, 1024],
}

/** Draws a whole sheet on a canvas. */
export function bake(canvas, width, { skin, text }) {
  const { height, scale } = size(width)
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  livery(ctx, scale, skin, text)
  plate(ctx, scale, text)
  return canvas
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
