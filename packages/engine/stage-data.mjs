import { bases, envelope, planes } from './transforms.mjs'

// A large scene is a table that one short loop reads. Thousands of generated
// calls would exceed the working memory of the compiler. Equal movements,
// rotations and collision shapes share a row.
export const planeLimit = 16384

const upright = ['group', 'decor', 'tree', 'grass']

// The shortest decimal that gives the same 32-bit number.
function real(value) {
  const v = Math.fround(value)
  for (let digits = 6; digits < 10; digits++) {
    const text = String(Number(v.toPrecision(digits)))
    if (Math.fround(Number(text)) === v) return /[.e]/.test(text) ? text : text + '.0'
  }
  throw RangeError('Expected a finite number in the scene.')
}

class Table {
  #rows = new Map()
  #values = []
  constructor(name, type) {
    this.name = name
    this.type = type
  }
  // Returns the index of an equal row or adds one.
  share(values) {
    const row = values.map(this.type === 'int' ? String : real),
      key = row.join()
    let index = this.#rows.get(key)
    if (index === undefined) {
      this.#rows.set(key, (index = this.#rows.size))
      this.#values.push(...row)
    }
    return index
  }
  add(values) {
    this.#values.push(...values.map(this.type === 'int' ? String : real))
  }
  get source() {
    const lines = []
    for (let i = 0; i < this.#values.length; i += 12)
      lines.push('    ' + this.#values.slice(i, i + 12).join(', '))
    if (!lines.length) lines.push(this.type === 'int' ? '    0' : '    0.0')
    return 'buffer ' + this.name + ': ' + this.type + '[] = [\n' + lines.join(',\n') + '\n]\n'
  }
}

const reads = (table, row, width, from = 0, to = width) =>
  Array.from({ length: to - from }, (_, k) => `${table}[${row} * ${width} + ${from + k}]`).join(
    ', ',
  )

/** @returns Veyra tables and the statements of `buildLevel` that read them. */
export function stageData(nodes, rows, side) {
  const frames = bases(nodes, side)
  const words = new Table('stageRows', 'int'),
    spots = new Table('stageSpots', 'real'),
    moves = new Table('stageMoves', 'real'),
    turns = new Table('stageTurns', 'real'),
    shells = new Table('stageShells', 'real'),
    spans = new Table('stageSpans', 'int'),
    faces = new Table('stageFaces', 'real')
  const hulls = new Map()
  let count = 0
  for (const [i, n] of nodes.entries()) {
    const row = rows[i],
      m = frames.get(n.id)
    let turn = -1,
      span = -1
    if (m) {
      turn = turns.share(m)
      if (!upright.includes(n.kind)) {
        const { center, radii } = envelope(n, m),
          key = [turn, n.kind === 'floor', n.width, n.height, n.depth].join()
        let hull = hulls.get(key)
        if (hull === undefined) {
          const cuts = planes(n, m, side)
          if (count + cuts.length > planeLimit)
            throw RangeError(
              'This scene has too many different tilted shapes. Give ' +
                n.id +
                ' the rotation and size of another object, or turn it only around Y.',
            )
          hull = spans.share([shells.share([...center, ...radii]), count, count + cuts.length])
          hulls.set(key, hull)
          for (const cut of cuts) faces.add(cut)
          count += cuts.length
        }
        span = hull
      }
    }
    // Four bits of kind, four of channel, three of movement, one for a moving
    // parent, and the parent row above them.
    const word =
      row.kind |
      (row.channel << 4) |
      (row.axis << 8) |
      (+row.moving << 11) |
      ((row.parent + 1) << 12)
    words.add([
      word,
      moves.share([n.travel, n.duration, n.phase, n.kind === 'pad' ? n.force : 13]),
      turn,
      span,
    ])
    spots.add([n.x, n.y, side ? 0 : n.z, n.width, n.height, n.depth])
  }
  return {
    framed: frames.size > 0,
    count,
    source: [words, spots, moves, turns, shells, spans, faces].map(t => t.source).join(''),
    lines: `    for j in 0..${count} {
        stageSetPlane(j, ${reads('stageFaces', 'j', 4)})
    }
    for i in 0..${nodes.length} {
        let word = stageRows[i * 4]
        let move = stageRows[i * 4 + 1]
        let turn = stageRows[i * 4 + 2]
        let span = stageRows[i * 4 + 3]
        if HAS_BASIS && turn >= 0 {
            stageSetBasis(i, ${reads('stageTurns', 'turn', 9)})
        }
        if HAS_BASIS && span >= 0 {
            let shell = stageSpans[span * 3]
            stageSetEnvelope(i, ${reads('stageShells', 'shell', 6)},
                stageSpans[span * 3 + 1], stageSpans[span * 3 + 2])
        }
        place(word & 15, (word >> 12) - 1, (word >> 4) & 15,
            ${reads('stageSpots', 'i', 6)},
            (word >> 8) & 7, ${reads('stageMoves', 'move', 4, 0, 3)}, (word & 2048) != 0)
        item[i].force = stageMoves[move * 4 + 3]
    }`.split('\n'),
  }
}
