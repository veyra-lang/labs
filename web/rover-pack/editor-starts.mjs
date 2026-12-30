// What a new circuit begins with: a road that is fun at once, so that one can drive after
// one tap and change it from there.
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

const STARTS = [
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
]

/** A new sketch. Every call takes the next one. */
export function begin(k = 0) {
  const { look, shape, items } = STARTS[k % STARTS.length]
  let now = edit.drawNew(clean({ ...BARE, ...look }), shapeOf(shape))
  for (const [type, share] of items) {
    const next = edit.addItem(now, type, share * now.line.length)
    if (!next.no) now = { sketch: next.sketch, line: next.line }
  }
  return now.sketch
}
