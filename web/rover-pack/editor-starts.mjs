// What a new circuit begins with: a road that is fun at once, so that one can drive after
// one tap and change it from there. The next new circuit begins with the next one.
import * as edit from './editor-edits.mjs'
import { clean } from './editor-sketch.mjs'
import { SHAPES } from './editor-shapes.mjs'

const shapeOf = name => SHAPES.find(s => s.name === name).line
const BARE = {
  points: [
    { x: 0, z: 0 },
    { x: 9, z: 0 },
    { x: 9, z: 9 },
    { x: 0, z: 9 },
  ],
}

// Places along the road are shares of the lap. Items: [type, place, values?].
// Painted road: [what, from, to, value]. Heights: [point, metres]. Pads: [place, side].
export const STARTS = [
  {
    look: { name: 'Harbour hop', place: 0, time: 1 },
    shape: 'Kidney',
    items: [
      ['table', 0.2],
      ['bowl', 0.4],
      ['kicker', 0.62],
      ['washboard', 0.85],
    ],
  },
  {
    look: { name: 'Frost knot', place: 10, time: 4 },
    shape: 'Eight',
    paint: [['ground', 0.17, 0.34, 6]],
    items: [
      ['bowl', 0.2],
      ['kicker', 0.42],
      ['bowl', 0.7],
      ['rhythm', 0.9],
    ],
    pads: [[0.36, 0]],
  },
  {
    look: { name: 'Clay flyer', place: 5 },
    shape: 'Horseshoe',
    items: [
      ['gap', 0.12],
      ['bowl', 0.27],
      ['rhythm', 0.42],
      ['moguls', 0.6],
      ['table', 0.76],
      ['crest', 0.92],
    ],
    pads: [[0.06, 0]],
  },
  {
    look: { name: 'Mossy clover', place: 7, time: 3 },
    shape: 'Clover',
    heights: [
      [3, 2],
      [4, 2.5],
      [5, 1.5],
    ],
    items: [
      ['logs', 0.12],
      ['ford', 0.55],
      ['kicker', 0.75],
      ['steps', 0.9],
    ],
  },
]

/** A new sketch. Every call with the next number gives another one. */
export function begin(k = 0) {
  const { look, shape, heights = [], paint = [], items, pads = [] } = STARTS[k % STARTS.length]
  let now = edit.drawNew(clean({ ...BARE, ...look }), shapeOf(shape))
  const at = share => share * now.line.length
  const take = next => {
    if (!next.no) now = { sketch: next.sketch, line: next.line }
    return !next.no
  }
  for (const [point, h] of heights) take(edit.lift(now, point, h))
  for (const [what, from, to, value] of paint)
    take(edit.paintRoad(now, what, at(from), at(to - from), value))
  for (const [type, share, values = {}] of items) {
    const next = edit.addItem(now, type, at(share))
    if (!take(next)) continue
    for (const [key, value] of Object.entries(values))
      take(edit.setItem(now, next.pick, key, value))
  }
  for (const [share, d] of pads) take(edit.addPad(now, at(share), d))
  return now.sketch
}
