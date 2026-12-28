// Small authored charts that exercise walking, climbing and jumping.
import { TileMap } from './index.mjs'

export function chartExample(key = 'estuary') {
  const map = new TileMap()
  function rect(x, z, w, d, h = 1, m = 'grass') {
    for (let j = z; j < z + d; j++) for (let i = x; i < x + w; i++) map.paint(i, j, h, m)
  }
  function spot(tag, ...locations) {
    for (const [x, z] of locations)
      if (!map.place(x, z, tag)) throw Error('Missing ground at ' + x + ' ' + z)
  }
  if (key === 'estuary') {
    map.setName('Salt road')
    rect(1, 8, 7, 5, 1, 'sand')
    rect(2, 7, 4, 7)
    rect(4, 6, 3, 4)
    rect(7, 8, 3, 2, 1, 'clay')
    rect(11, 5, 5, 7, 2)
    rect(10, 6, 3, 5, 2)
    rect(12, 4, 3, 3, 3, 'sand')
    rect(13, 9, 4, 2, 1, 'slate')
    rect(17, 8, 2, 3, 1, 'slate')
    rect(19, 5, 4, 7)
    rect(18, 4, 4, 4)
    rect(20, 3, 2, 2)
    rect(20, 11, 2, 2, 1, 'sand')
    spot('player', [2, 10])
    spot('portal', [21, 5])
    spot('light', [5, 7], [13, 5], [21, 11])
    spot('tree', [2, 8], [4, 12], [5, 11], [11, 10], [14, 7], [15, 11], [18, 6], [20, 3], [22, 9])
    spot('flag', [12, 8])
    spot('hazard', [15, 9], [20, 8])
  } else if (key === 'climb') {
    map.setName('Pine stair')
    map.setTheme('dusk')
    rect(2, 10, 5, 4, 1, 'sand')
    rect(7, 11, 4, 2, 2)
    rect(11, 10, 4, 4, 3, 'clay')
    rect(12, 7, 2, 3, 4, 'slate')
    rect(10, 4, 5, 3, 5)
    rect(7, 4, 3, 2, 6, 'sand')
    rect(2, 2, 5, 5, 7)
    rect(16, 3, 3, 4, 6, 'clay')
    rect(19, 3, 3, 3, 7, 'slate')
    rect(19, 6, 4, 3, 8)
    spot('player', [3, 12])
    spot('portal', [21, 7])
    spot('light', [14, 11], [3, 3], [17, 5])
    spot('flag', [11, 5])
    spot('hazard', [10, 4], [12, 11], [7, 11])
    spot(
      'tree',
      [2, 10],
      [3, 10],
      [6, 13],
      [11, 13],
      [13, 4],
      [2, 5],
      [5, 2],
      [5, 3],
      [20, 6],
      [22, 8],
    )
  } else if (key === 'night') {
    map.setName('The narrow sea')
    map.setTheme('midnight')
    for (let i = 0; i < 5; i++) {
      rect(1 + i * 5, 6, 3, 4, 2, i % 2 ? 'slate' : 'clay')
      rect(1 + i * 5, 4, 2, 2, 2, 'sand')
      rect(2 + i * 5, 10, 2, 2, 2, 'grass')
      if (i !== 4) rect(4 + i * 5, 7 + (i % 2), 1, 1, 2, 'slate')
    }
    spot('player', [1, 8])
    spot('portal', [22, 5])
    spot('light', [2, 4], [7, 11], [12, 4], [17, 11], [23, 11])
    spot('tree', [3, 10], [6, 5], [13, 11], [16, 5], [21, 8])
    spot('flag', [11, 7])
    spot('hazard', [7, 7], [12, 8], [17, 7], [22, 8])
  } else if (key === 'blank') {
    map.setName('New crossing')
    rect(2, 7, 4, 3)
    rect(18, 7, 4, 3, 1, 'sand')
    spot('player', [3, 8])
    spot('portal', [20, 8])
  } else throw RangeError('Choose a chart example.')
  return map
}
