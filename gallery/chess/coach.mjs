import { square } from './notation.mjs'

export function coach() {
  const piece = ['', 'Pawn', 'Knight', 'Bishop', 'Rook', 'Queen', 'King']
  const basics = [
    '',
    'Pawns move forward, two squares on their first move if clear, and capture diagonally.',
    'A knight jumps two squares in one direction and one across.',
    'A bishop slides diagonally. Its path must be clear.',
    'A rook slides along a single row or column.',
    'A queen slides any distance along a row, column or diagonal.',
    'A king steps onto a safe adjacent square. Move two squares towards a rook to castle.',
  ]
  const studies = [
    {
      name: 'Full game',
      intro: 'Choose a piece, then a square. Try a blocked move to see what stops it.',
    },
    {
      name: 'Mate in one',
      intro: 'Black’s own pawns block the king. Where can your rook deliver mate in one?',
      fen: '6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1',
      solution: 'e1e8',
      reason: 'The rook covers the back rank. The king’s own pawns cut off every retreat.',
    },
    {
      name: 'Pinned rook',
      intro: 'Try sliding the rook sideways. Then remove the threat along the e-file.',
      fen: 'k3r3/8/8/8/8/8/4R3/4K3 w - - 0 1',
      solution: 'e2e8',
      reason: 'Your rook shields the king. It can still capture the attacker along that line.',
    },
    {
      name: 'En passant',
      intro: 'Check. Black has just played d7 to d5. Use your pawn to capture it through d6.',
      fen: '4k3/8/8/3pP3/4K3/8/8/8 w - d6 0 1',
      solution: 'e5d6',
      reason: 'The pawn on d5 is gone. This capture is legal only on the reply to its double step.',
    },
    {
      name: 'Castle to mate',
      intro: 'Move both king and rook in one turn. The knights guard both escape squares.',
      fen: '5k2/4p1p1/3N3N/8/8/8/8/4K2R w K - 0 1',
      solution: 'e1g1',
      reason: 'The king lands on g1. The rook comes to f1 and gives mate.',
    },
    {
      name: 'Mate in two',
      intro: 'Promote and mate on your next turn. A queen would leave Black with no legal move.',
      fen: '8/k1P5/2K5/8/8/8/8/8 w - - 0 1',
      solution: 'c7c8r',
      reason: 'A rook leaves exactly one reply. After it, mate on a8.',
    },
  ]
  function why({ code, kind, obstacle, danger, exposed }) {
    const stop = obstacle >= 0 ? square(obstacle) : ''
    const threat = danger >= 0 ? square(danger) : ''
    const king = exposed >= 0 ? square(exposed) : ''
    switch (code) {
      case 1:
        return 'Start with one of your pieces.'
      case 2:
        return 'It is the other side’s turn.'
      case 3:
        return 'One of your pieces is already on ' + stop + '.'
      case 4:
        return 'The king cannot be captured. Give check and leave no legal reply.'
      case 6:
        return 'The path is blocked at ' + stop + '. Pawns only capture diagonally.'
      case 7:
        return 'An empty diagonal is only legal for an immediate en passant capture.'
      case 11:
        return 'Castling rights with that rook are gone.'
      case 12:
        return 'Clear ' + stop + ' first. Every square between the king and rook must be empty.'
      case 13:
        return (
          'The piece on ' +
          threat +
          ' attacks ' +
          king +
          '. You cannot castle out of, through or into check.'
        )
      case 14:
        return 'The path is blocked at ' + stop + '. Only knights can jump over other pieces.'
      case 15:
        return 'That move leaves the king on ' + king + ' under attack from ' + threat + '.'
      default:
        return basics[kind] || studies[0].intro
    }
  }
  return { piece, basics, studies, why }
}
