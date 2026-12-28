// Coordinates, import of the composed study positions and notation only.
// The simulation decides which moves exist and whether they check the king.
const letters = ' PNBRQK'
export const square = n => 'abcdefgh'[n % 8] + (1 + Math.floor(n / 8))
export const indexOf = text => 'abcdefgh'.indexOf(text[0]) + 8 * (Number(text[1]) - 1)
export const decode = m => ({ from: m & 63, to: (m >> 6) & 63, promote: m >> 12 })

export function readPosition(vm, notation) {
  const [pieces, turn, rights, ep, half] = notation.split(' ')
  const ranks = pieces.split('/').reverse()
  if (ranks.length !== 8 || !['w', 'b'].includes(turn)) throw Error('Invalid chess position')
  const board = new Int32Array(64)
  for (const [rank, row] of ranks.entries()) {
    let file = 0
    for (const unit of row) {
      if (/^[1-8]$/.test(unit)) file += +unit
      else {
        const kind = letters.indexOf(unit.toUpperCase())
        if (kind < 1 || file >= 8) throw Error('Invalid chess piece')
        board[rank * 8 + file++] = unit === unit.toUpperCase() ? kind : -kind
      }
    }
    if (file !== 8) throw Error('Invalid chess rank')
  }
  const flags = Array.from('KQkq').reduce(
    (value, key, i) => value | (+rights.includes(key) << i),
    0,
  )
  vm.arrays.board.set(board)
  const target = ep === '-' ? -1 : indexOf(ep)
  if (!vm.exports.setup(turn === 'w' ? 1 : -1, flags, target, +half)) {
    throw Error('Illegal study position')
  }
}

export function notation(vm, from, to, promote = 0) {
  const { board, moves } = vm.arrays
  const p = Math.abs(board[from])
  if (p === 6 && Math.abs(from - to) === 2) return to > from ? 'O-O' : 'O-O-O'
  const capture = !!board[to] || (p === 1 && from % 8 !== to % 8)
  const name = square(from)
  let prefix = p === 1 ? (capture ? name[0] : '') : letters[p]
  if (p !== 1) {
    let ambiguous = false,
      sameFile = false,
      sameRank = false
    for (let i = 0; i < vm.exports.legalCount.value; i++) {
      const m = decode(moves[i])
      if (m.from === from || m.to !== to || board[m.from] !== board[from]) continue
      ambiguous = true
      sameFile ||= m.from % 8 === from % 8
      sameRank ||= Math.floor(m.from / 8) === Math.floor(from / 8)
    }
    if (ambiguous) prefix += !sameFile ? name[0] : !sameRank ? name[1] : name
  }
  return prefix + (capture ? 'x' : '') + square(to) + (promote ? '=' + letters[promote] : '')
}

export function scoreSheet(moves, outcome, start) {
  const headers = [
    '[Event "The Brass File"]',
    '[Site "Veyra"]',
    '[Date "????.??.??"]',
    '[Round "-"]',
    '[White "White"]',
    '[Black "Black"]',
    '[Result "' + outcome + '"]',
  ]
  if (start) headers.push('[SetUp "1"]', '[FEN "' + start + '"]')
  const turns = []
  for (let i = 0; i < moves.length; i += 2)
    turns.push(1 + i / 2 + '. ' + moves.slice(i, i + 2).join(' '))
  let line = '',
    content = ''
  for (const item of [...turns, outcome]) {
    if (line.length + item.length > 78) {
      content += line + '\n'
      line = ''
    }
    line += (line ? ' ' : '') + item
  }
  return headers.join('\n') + '\n\n' + content + line + '\n'
}
