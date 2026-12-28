import { square } from './notation.mjs'

export function coach(tr) {
  const piece = tr(
    ['', 'Пешка', 'Конь', 'Слон', 'Ладья', 'Ферзь', 'Король'],
    ['', 'Pawn', 'Knight', 'Bishop', 'Rook', 'Queen', 'King'],
  )
  const basics = tr(
    [
      '',
      'Пешка идёт вперёд и бьёт по диагонали. В первый ход ей доступны две клетки.',
      'Конь прыгает на две клетки вдоль одной линии и на одну вбок.',
      'Слон ходит по диагоналям. Перепрыгивать через фигуры нельзя.',
      'Ладья ходит по прямой, вдоль ряда или столбца.',
      'Ферзь ходит по прямой и по диагонали на любое число свободных клеток.',
      'Король ходит на соседнее поле без угрозы. При рокировке сдвинь его на две клетки.',
    ],
    [
      '',
      'Pawns move forward, two squares on their first move if clear, and capture diagonally.',
      'A knight jumps two squares in one direction and one across.',
      'A bishop slides diagonally. Its path must be clear.',
      'A rook slides along a single row or column.',
      'A queen slides any distance along a row, column or diagonal.',
      'A king steps onto a safe adjacent square. Move two squares towards a rook to castle.',
    ],
  )
  const studies = [
    {
      name: tr('Партия', 'Full game'),
      intro: tr(
        'Выбери фигуру, затем поле. Попробуй любой ход, чтобы узнать, что ему мешает.',
        'Choose a piece, then a square. Try a blocked move to see what stops it.',
      ),
    },
    {
      name: tr('Мат в один ход', 'Mate in one'),
      intro: tr(
        'Чёрного короля заперли свои пешки. Как поставить мат ладьёй за один ход?',
        'Black’s own pawns block the king. Where can your rook deliver mate in one?',
      ),
      fen: '6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1',
      solution: 'e1e8',
      reason: tr(
        'Ладья держит весь последний ряд. Пешки отрезали королю отступление.',
        'The rook covers the back rank. The king’s own pawns cut off every retreat.',
      ),
    },
    {
      name: tr('Связка', 'Pinned rook'),
      intro: tr(
        'Попробуй сдвинуть ладью вбок. Затем найди, как убрать угрозу на линии e.',
        'Try sliding the rook sideways. Then remove the threat along the e-file.',
      ),
      fen: 'k3r3/8/8/8/8/8/4R3/4K3 w - - 0 1',
      solution: 'e2e8',
      reason: tr(
        'Ладья прикрывала короля. Вдоль линии угрозы она могла взять нападающего.',
        'Your rook shields the king. It can still capture the attacker along that line.',
      ),
    },
    {
      name: tr('Взятие на проходе', 'En passant'),
      intro: tr(
        'Шах. Пешка чёрных только что прошла с d7 на d5. Побей её своей пешкой через d6.',
        'Check. Black has just played d7 to d5. Use your pawn to capture it through d6.',
      ),
      fen: '4k3/8/8/3pP3/4K3/8/8/8 w - d6 0 1',
      solution: 'e5d6',
      reason: tr(
        'Пешка ушла с d5. Взятие на проходе доступно только сразу после двойного шага.',
        'The pawn on d5 is gone. This capture is legal only on the reply to its double step.',
      ),
    },
    {
      name: tr('Мат рокировкой', 'Castle to mate'),
      intro: tr(
        'За один ход перемести короля и ладью. Кони прикрывают оба пути отступления.',
        'Move both king and rook in one turn. The knights guard both escape squares.',
      ),
      fen: '5k2/4p1p1/3N3N/8/8/8/8/4K2R w K - 0 1',
      solution: 'e1g1',
      reason: tr(
        'Король шагнул на g1. Ладья встала на f1 и поставила мат.',
        'The king lands on g1. The rook comes to f1 and gives mate.',
      ),
    },
    {
      name: tr('Мат в два хода', 'Mate in two'),
      intro: tr(
        'Преврати пешку и поставь мат следующим ходом. Ферзь оставит чёрных без хода.',
        'Promote and mate on your next turn. A queen would leave Black with no legal move.',
      ),
      fen: '8/k1P5/2K5/8/8/8/8/8 w - - 0 1',
      solution: 'c7c8r',
      reason: tr(
        'Ладья оставляет ровно один ответ. После него мат на a8.',
        'A rook leaves exactly one reply. After it, mate on a8.',
      ),
    },
  ]
  function why({ code, kind, obstacle, danger, exposed }) {
    const stop = obstacle >= 0 ? square(obstacle) : ''
    const threat = danger >= 0 ? square(danger) : ''
    const king = exposed >= 0 ? square(exposed) : ''
    switch (code) {
      case 1:
        return tr('Сначала выбери свою фигуру.', 'Start with one of your pieces.')
      case 2:
        return tr('Сейчас очередь другой стороны.', 'It is the other side’s turn.')
      case 3:
        return tr(
          'На ' + stop + ' уже стоит твоя фигура.',
          'One of your pieces is already on ' + stop + '.',
        )
      case 4:
        return tr(
          'Короля не берут. Поставь шах и закрой ему все пути.',
          'The king cannot be captured. Give check and leave no legal reply.',
        )
      case 6:
        return tr(
          'На ' + stop + ' нет прохода. Пешка берёт только по диагонали.',
          'The path is blocked at ' + stop + '. Pawns only capture diagonally.',
        )
      case 7:
        return tr(
          'На пустую диагональ можно пойти только при взятии на проходе.',
          'An empty diagonal is only legal for an immediate en passant capture.',
        )
      case 11:
        return tr(
          'Права на рокировку с этой ладьёй уже нет.',
          'Castling rights with that rook are gone.',
        )
      case 12:
        return tr(
          'Сначала освободи ' + stop + '. Для рокировки нужен свободный путь до ладьи.',
          'Clear ' + stop + ' first. Every square between the king and rook must be empty.',
        )
      case 13:
        return tr(
          'Фигура с ' +
            threat +
            ' бьёт ' +
            king +
            '. Нельзя рокироваться из-под шаха или через атакованное поле.',
          'The piece on ' +
            threat +
            ' attacks ' +
            king +
            '. You cannot castle out of, through or into check.',
        )
      case 14:
        return tr(
          'Путь перекрыт на ' + stop + '. Только конь умеет перепрыгивать.',
          'The path is blocked at ' + stop + '. Only knights can jump over other pieces.',
        )
      case 15:
        return tr(
          'После этого хода фигура с ' + threat + ' бьёт короля на ' + king + '.',
          'That move leaves the king on ' + king + ' under attack from ' + threat + '.',
        )
      default:
        return basics[kind] || studies[0].intro
    }
  }
  return { piece, basics, studies, why }
}
