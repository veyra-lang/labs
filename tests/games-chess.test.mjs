import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'
import { readPosition, indexOf, notation, decode, scoreSheet } from '../gallery/chess/notation.mjs'

const source = read(new URL('../gallery/chess/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
function game(position) {
  const vm = instantiate(module),
    e = vm.exports,
    a = vm.arrays
  const get = key => e[key].value
  if (position) readPosition(vm, position)
  else e.init()
  function play(uci) {
    const from = indexOf(uci.slice(0, 2)),
      to = indexOf(uci.slice(2, 4))
    const promote = uci[4] ? '  nbrq'.indexOf(uci[4]) : 0
    const name = notation(vm, from, to, promote)
    assert.equal(e.play(from, to, promote), 0, 'Rejected ' + uci)
    return name + (get('result') === 1 ? '#' : get('checked') >= 0 ? '+' : '')
  }
  function why(uci) {
    return e.explain(indexOf(uci.slice(0, 2)), indexOf(uci.slice(2)))
  }
  function positionKey() {
    return [
      [...a.board],
      ...[
        'ply',
        'last',
        'side',
        'rights',
        'ep',
        'quiet',
        'result',
        'checked',
        'repeats',
        'legalCount',
      ].map(get),
      [...a.moves.slice(0, get('legalCount'))],
    ]
  }
  return { e, a, get, play, why, positionKey, vm }
}

// Independent leaf counts, including Kiwipete, en passant, both castling
// directions and underpromotion: https://www.chessprogramming.org/Perft_Results
const reference = [
  [null, [20, 400, 8902, 197281, 4865609]],
  [
    'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    [48, 2039, 97862, 4085603],
  ],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238, 674624]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467, 422333]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379, 2103487]],
  [
    'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10',
    [46, 2079, 89890, 3894594],
  ],
]
test('Brass File: six independent perft fixtures, board and game history preserved', () => {
  for (const [fen, answers] of reference) {
    const { e, positionKey } = game(fen)
    const start = positionKey()
    assert.equal(e.perft(0), 1)
    for (const [i, n] of answers.entries())
      assert.equal(e.perft(i + 1), n, (fen || 'start') + ' at ' + (i + 1))
    assert.deepEqual(positionKey(), start)
  }
})
test('Brass File: explanations name a blocker, a pin, an attacker and a castling transit square', () => {
  const opening = game()
  assert.equal(opening.why('a1a5'), 14)
  assert.equal(opening.get('obstacle'), indexOf('a2'))
  assert.equal(opening.why('e1g1'), 12)
  assert.equal(opening.get('obstacle'), indexOf('f1'))
  assert.equal(opening.why('a7a5'), 2)
  assert.equal(opening.why('g1g3'), 8)
  const pin = game('k3r3/8/8/8/8/8/4R3/4K3 w - - 0 1')
  assert.equal(pin.why('e2d2'), 15)
  assert.equal(pin.get('danger'), indexOf('e8'))
  assert.equal(pin.get('exposed'), indexOf('e1'))
  const castle = game('k4r2/8/8/8/8/8/8/4K2R w K - 0 1')
  assert.equal(castle.why('e1g1'), 13)
  assert.equal(castle.get('danger'), indexOf('f8'))
  assert.equal(castle.get('exposed'), indexOf('f1'))
  // A black rook pinned to its king still attacks the transit square.
  const pinned = game('8/8/8/8/8/8/R4rk1/4K2R w K - 0 1')
  assert.equal(pinned.why('e1g1'), 13)
})
test('Brass File: castling, rook loss and branching history retain the correct rights', () => {
  const { e, get, a, play, why } = game('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
  assert.equal(play('e1g1'), 'O-O')
  assert.equal(a.board[indexOf('f1')], 4)
  assert.equal(get('rights'), 12)
  assert.equal(play('e8c8'), 'O-O-O')
  assert.equal(a.board[indexOf('d8')], -4)
  assert.equal(get('rights'), 0)
  assert.ok(e.seek(0))
  assert.equal(get('rights'), 15)
  assert.equal(play('a1a8'), 'Rxa8+')
  assert.equal(get('rights'), 5)
  assert.equal(get('last'), 1)
  assert.ok(!e.seek(2))
  assert.equal(why('e8c8'), 11)
})
test('Brass File: en passant expires, removes the right pawn and cannot expose a king', () => {
  const { e, a, play, why, get } = game()
  for (const m of ['e2e4', 'a7a6', 'e4e5', 'd7d5']) play(m)
  assert.equal(get('ep'), indexOf('d6'))
  assert.equal(play('e5d6'), 'exd6')
  assert.equal(a.board[indexOf('d5')], 0)
  assert.ok(e.seek(4))
  assert.equal(a.board[indexOf('d5')], -1)
  play('b2b3')
  play('a6a5')
  assert.equal(why('e5d6'), 7)
  const horizontal = game('k7/8/8/r4pPK/8/8/8/8 w - f6 0 1')
  assert.equal(horizontal.why('g5f6'), 15)
  assert.equal(horizontal.get('danger'), indexOf('a5'))
  assert.equal(horizontal.a['logbook.flags'][0] & 2047, 0)
})
test('Brass File: offer all four promotions and avoid a queen stalemate by underpromotion', () => {
  const { a, e, get, play, positionKey } = game('8/k1P5/2K5/8/8/8/8/8 w - - 0 1')
  const promotions = Array.from(a.moves.slice(0, get('legalCount')), decode).filter(
    m => m.from === indexOf('c7'),
  )
  assert.deepEqual(
    promotions.map(m => m.promote),
    [2, 3, 4, 5],
  )
  const before = positionKey()
  for (const invalid of [-1, 0, 1, 6, 7]) assert.equal(e.play(50, 58, invalid), 17)
  assert.deepEqual(positionKey(), before)
  assert.equal(play('c7c8q'), 'c8=Q')
  assert.equal(get('result'), 2)
  e.seek(0)
  assert.equal(play('c7c8r'), 'c8=R')
  assert.equal(get('result'), 0)
  e.seek(0)
  play('c7c8b')
  assert.equal(get('result'), 3)
  e.seek(0)
  play('c7c8n')
  assert.equal(get('result'), 3)
})
test('Brass File: intended threefold claim, actual claim and automatic fivefold draw', () => {
  const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8']
  for (const stop of [7, 8, 16]) {
    const { e, get, play } = game()
    for (let i = 0; i < stop; i++) play(cycle[i % 4])
    if (stop === 16) {
      assert.equal(get('result'), 4)
      assert.equal(e.play(12, 28, 0), 16)
    } else {
      assert.equal(get('result'), 0)
      assert.equal(get('claimable'), 6)
      assert.equal(get('intended') !== -1, stop === 7)
      assert.ok(e.finish(6))
      assert.equal(get('result'), 6)
    }
  }
  const rook = game('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
  for (const move of ['a1a2', 'a8a7', 'a2a1', 'a7a8']) rook.play(move)
  assert.equal(rook.get('repeats'), 1)
  const ep = game('4k1n1/8/8/3pP3/8/8/8/4K1N1 w - d6 0 1')
  for (const move of cycle) ep.play(move)
  assert.equal(ep.get('repeats'), 1)
})
test('Brass File: automatic 75-move draw yields to mate, both kinds of 50-move claim work', () => {
  for (const half of [99, 100, 149]) {
    const { get, play, e } = game('6k1/5ppp/8/8/8/8/8/4R1K1 w - - ' + half + ' 1')
    assert.equal(get('claimable'), 7)
    assert.equal(get('intended') !== -1, half === 99)
    if (half < 149) assert.ok(e.finish(7))
    else {
      play('e1e2')
      assert.equal(get('result'), 5)
      e.seek(0)
      assert.equal(play('e1e8'), 'Re8#')
      assert.equal(get('result'), 1)
    }
  }
  assert.equal(game('6k1/8/8/8/4b3/8/8/1B4K1 w - - 0 1').get('result'), 3)
  assert.equal(game('6k1/8/8/8/4b3/8/8/2B3K1 w - - 0 1').get('result'), 0)
  assert.equal(game('6k1/8/8/8/8/8/8/1NN3K1 w - - 0 1').get('result'), 0)
})
test('Brass File: search can be sliced across frames and finds the rook promotion and mate', () => {
  for (const [fen, expected] of [
    ['8/k1P5/2K5/8/8/8/8/8 w - - 0 1', 'c7c8r'],
    ['6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1', 'e1e8'],
    ['5k2/4p1p1/3N3N/8/8/8/8/4K2R w K - 0 1', 'e1g1'],
  ]) {
    const { e, get, positionKey } = game(fen),
      before = positionKey()
    e.think(3)
    let n = 0
    while (!e.consider(1)) {
      assert.deepEqual(positionKey(), before)
      assert.ok(++n < 256)
    }
    const answer = get('suggestion')
    assert.equal(decode(answer).from, indexOf(expected.slice(0, 2)))
    assert.equal(decode(answer).to, indexOf(expected.slice(2, 4)))
    assert.equal(decode(answer).promote, expected[4] === 'r' ? 4 : 0)
    e.think(3)
    assert.ok(e.consider(256))
    assert.equal(get('suggestion'), answer)
    assert.ok(get('examined') > 0)
    assert.deepEqual(positionKey(), before)
  }
})
test('Brass File: a completed game has unambiguous algebraic notation and can be replayed', () => {
  const { play, get, e } = game()
  const turns = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'].map(play)
  assert.equal(get('result'), 1)
  assert.match(scoreSheet(turns, '1-0'), /1\. e4 e5 2\. Bc4 Nc6 3\. Qh5 Nf6 4\. Qxf7# 1-0/)
  assert.ok(e.seek(0))
  assert.ok(e.seek(7))
  assert.equal(get('result'), 1)
  const amb = game('4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1')
  assert.equal(amb.play('b1d2'), 'Nbd2')
})
test('Brass File: kings cannot pass a sealed pawn wall, a gap keeps play alive', () => {
  const locked = game('4k3/8/8/p1p1p1p1/P1P1P1P1/8/8/4K3 w - - 0 1')
  assert.equal(locked.get('result'), 10)
  const gate = game('4k3/8/8/p1p1p3/P1P1P3/8/8/4K3 w - - 0 1')
  assert.equal(gate.get('result'), 0)
  const loose = game('4k3/8/p7/2p1p1p1/P1P1P1P1/8/8/4K3 w - - 0 1')
  assert.equal(loose.get('result'), 0)
})
