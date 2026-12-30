import { instantiate } from '../../src/index.mjs'
import { indexOf, readPosition, square } from './notation.mjs'

const STORAGE = 'veyra.brass.missed.v1'
const letters = ' PNBRQK'
export const example = {
  fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
  played: 'h2h3',
  preview: true,
}

// Each saved item is a position and the actual move, never an answer.
// Veyra checks legality and proves that a mate exists when the card opens.
export function position(vm) {
  const { side, rights, ep, quiet, ply } = vm.exports
  const rows = []
  for (let rank = 7; rank >= 0; rank--) {
    let empty = 0,
      text = ''
    for (const p of vm.arrays.board.subarray(rank * 8, rank * 8 + 8)) {
      if (!p) {
        empty++
        continue
      }
      if (empty) text += empty
      empty = 0
      text += p > 0 ? letters[p] : letters[-p].toLowerCase()
    }
    rows.push(text + (empty || ''))
  }
  const castle = Array.from('KQkq')
    .filter((_, bit) => rights.value & (1 << bit))
    .join('')
  return [
    rows.join('/'),
    side.value === 1 ? 'w' : 'b',
    castle || '-',
    ep.value < 0 ? '-' : square(ep.value),
    quiet.value,
    Math.floor(ply.value / 2) + 1,
  ].join(' ')
}

export function lessonTitle(card) {
  const fields = card.fen.split(' ')
  return (fields[1] === 'w' ? 'White' : 'Black') + ' · Move ' + fields[5]
}

function valid(card) {
  if (typeof card?.fen !== 'string' || typeof card.played !== 'string' || card.fen.length > 128)
    return false
  const fields = card.fen.split(' ')
  return (
    fields.length === 6 &&
    /^[pnbrqkPNBRQK1-8/]+$/.test(fields[0]) &&
    /^[wb]$/.test(fields[1]) &&
    /^(?:-|K?Q?k?q?)$/.test(fields[2]) &&
    /^(?:-|[a-h][36])$/.test(fields[3]) &&
    /^\d{1,3}$/.test(fields[4]) &&
    /^[1-9]\d{0,3}$/.test(fields[5]) &&
    /^[a-h][1-8][a-h][1-8][nbrq]?$/.test(card.played)
  )
}

export function exercise(module, card) {
  if (!valid(card)) throw Error('Invalid puzzle')
  const vm = instantiate(module)
  readPosition(vm, card.fen)
  const from = indexOf(card.played.slice(0, 2)),
    to = indexOf(card.played.slice(2, 4))
  const promo = card.played[4] ? '  nbrq'.indexOf(card.played[4]) : 0
  if (!vm.exports.openLesson(from, to, promo)) throw Error('No missed checkmate in this position')
  return vm
}

export function notebook(store) {
  let records = [],
    temporary = false
  const safe = card => ({
    fen: card.fen,
    played: card.played,
    solved: card.solved === true,
    clean: card.clean === true,
  })
  try {
    const data = store()?.getItem(STORAGE)
    if (data && data.length <= 8192) {
      const parsed = JSON.parse(data)
      if (Array.isArray(parsed)) records = parsed.slice(0, 12).filter(valid).map(safe)
    }
  } catch {
    temporary = true
  }
  function save() {
    try {
      if (records.length) store().setItem(STORAGE, JSON.stringify(records))
      else store().removeItem(STORAGE)
      temporary = false
    } catch {
      temporary = true
    }
  }
  return {
    get cards() {
      return records
    },
    get temporary() {
      return temporary
    },
    add(fen, played) {
      const card = safe({ fen, played })
      if (!valid(card)) return null
      const key = fen.split(' ').slice(0, 4).join(' ')
      records = [
        card,
        ...records.filter(r => r.fen.split(' ').slice(0, 4).join(' ') !== key),
      ].slice(0, 12)
      save()
      return card
    },
    complete(card, clean) {
      if (!records.includes(card)) return
      card.solved = true
      card.clean ||= !!clean
      save()
    },
    clear() {
      records = []
      save()
    },
  }
}
