import { enterCampaign } from '../campaign-map.mjs'
import { runMode } from '../run.mjs'
import { brassCases } from './casework.mjs'
import { download } from '../paint.mjs'
import { engraving } from './engraving.mjs'
import { coach } from './coach.mjs'
import { example, exercise, lessonTitle, notebook, position } from './notebook.mjs'
import { decode, indexOf, notation, readPosition, scoreSheet, square } from './notation.mjs'

const icons = {
  back: 'M15 5L8 12L15 19',
  next: 'M9 5L16 12L9 19',
  undo: 'M9 4L3 10L9 16 M4 10H14A6 6 0 0 1 14 22H12',
  flip: 'M4 10A8.1 8.1 0 0 1 18 7L20 9M20 3V9H14M20 14A8.1 8.1 0 0 1 6 17L4 15M4 21V15H10',
  hint: 'M9 17V15C9 12 5 12 5 8A7 7 0 0 1 19 8C19 12 15 12 15 15V17ZM10 21H14',
  menu: 'M3 6H21M3 12H21M3 18H21',
  x: 'M5 5L19 19M19 5L5 19',
}
const icon = k =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  icons[k] +
  '"/></svg>'

export default function make(app) {
  if (runMode() || enterCampaign(app)) return brassCases(app)
  const { $, extra } = app
  let { vm, e, a } = app
  const get = name => e[name].value
  const book = notebook(() => window.localStorage)
  let lesson = null
  let newest = null
  const { piece, basics, studies, why } = coach()
  const art = engraving(app)
  const colours = ['White', 'Black']
  const colour = s => colours[s === 1 ? 0 : 1]
  const opponents = ['Two players', 'Play White', 'Play Black']
  const levels = ['Learner', 'Partner', 'Tactician']
  const outcomes = [
    '',
    'Checkmate',
    'Stalemate',
    'Insufficient material',
    'Fivefold repetition',
    '75 moves without a pawn move or capture',
    'Threefold repetition',
    '50 moves without a pawn move or capture',
    'Resignation',
    'By agreement',
    'Locked pawns keep the kings apart',
  ]
  document.body.classList.add('chess')
  const btn = (id, label, symbol = '', show = true) =>
    '<button type="button" id="' +
    id +
    '" title="' +
    label +
    '" aria-label="' +
    label +
    '">' +
    (symbol ? icon(symbol) : '') +
    (show ? '<span>' + label + '</span>' : '') +
    '</button>'
  extra.innerHTML = `
    <div id="desk">
      <div id="slab"><div id="chessBoard" role="group" aria-label="Chessboard"></div></div>
      <div id="chessTitle">
        <h1>Chess</h1>
        <div><i></i><b></b><i></i></div>
      </div>
      <div id="players">
        <div class="turnBlock"><span id="turn"></span><small id="pairing"></small></div>
        ${btn('gameMenu', 'Game', 'menu')}
      </div>
      <div id="chessGuide" role="status" aria-live="polite">
        <span id="guidance"></span>
        ${btn('continueGame', '')}
      </div>
      <div id="paper">
        <div class="scoreTitle"><b id="scoreLabel"></b><span id="ply"></span>
          <button type="button" id="caseFile">Missed mates</button>
        </div>
        <div id="lessonPanel" hidden>
          <div><b id="lessonTitle"></b><small id="lessonTries"></small></div>
          <span id="lessonWhy"></span>
          <button type="button" id="openBook">Puzzles</button>
        </div>
        <div id="score" aria-label="Move history"></div>
      </div>
      <div id="lessonActions" hidden>
        ${btn('lessonMiss', 'My move')}
        ${btn('lessonRetry', 'Retry', 'undo')}
        ${btn('lessonHint', 'Hint 1/3', 'hint')}
      </div>
      <div id="chessActions">
        ${btn('previous', 'Previous move', 'back', false)}
        ${btn('next', 'Next move', 'next', false)}
        ${btn('undo', 'Undo', 'undo', false)}
        ${btn('flip', 'Flip board', 'flip', false)}
        ${btn('hint', 'Hint', 'hint')}
      </div>
    </div>
    <dialog id="chessOptions" aria-labelledby="chessMenuTitle">
      <div class="menuHead"><h2 id="chessMenuTitle"></h2>${btn('closeOptions', 'Close', 'x', false)}</div>
      <div id="menuBody"></div>
    </dialog>
  `

  const board = $('chessBoard'),
    desk = $('desk'),
    menu = $('chessOptions'),
    panel = $('menuBody')
  const cells = Array.from({ length: 64 }, (_, i) => {
    const cell = document.createElement('button')
    cell.id = 'sq-' + square(i)
    cell.type = 'button'
    cell.dataset.square = i
    cell.tabIndex = -1
    board.append(cell)
    return cell
  })
  let mode = 1,
    strength = 2,
    study = 0,
    turns = [],
    runs = [],
    search = null
  let paused = false,
    press = null,
    promotion = null,
    revision = 0
  let lastHistory = ''
  const view = {
    size: 0,
    x: 0,
    y: 0,
    flip: false,
    tiles: new Set(),
    selected: -1,
    focus: -1,
    attempt: null,
    over: -1,
    last: [],
    check: -1,
    drag: null,
    hint: null,
  }
  const human = () => !!lesson || mode === 0 || get('side') === (mode === 1 ? 1 : -1)
  const reviewing = () => get('ply') < get('last')
  const playing = () =>
    !get('result') && human() && !paused && !menu.open && (!lesson || get('lessonPhase') === 0)
  const victory = () => [1, 8].includes(get('result'))
  const outcome = () =>
    !get('result') ? '*' : !victory() ? '1/2-1/2' : get('side') === 1 ? '0-1' : '1-0'
  const solved = () => study && get('ply') && runs[0] === studies[study].solution
  const round = s => colour(s) + ' to move'
  const sideName = s => colour(s) + ' wins'
  const code = m => square(m.from) + square(m.to) + '  nbrq'.charAt(m.promote).trim()
  function message(text, kind = '') {
    $('guidance').textContent = text
    $('chessGuide').dataset.kind = kind
  }
  function textForTurn() {
    if (get('result')) return victory() ? sideName(-get('side')) : 'Draw'
    if (reviewing()) return 'Review · ' + get('ply') + '/' + get('last')
    if (!human()) return 'Thinking…'
    return get('checked') >= 0 ? 'Check · ' + round(get('side')) : round(get('side'))
  }
  function useMachine(next) {
    vm = next
    e = vm.exports
    a = vm.arrays
    view.board = a.board
    view.focus = -1
    view.net = null
    view.mark = -1
    art.stop()
    lastHistory = ''
  }
  function enterLesson(card) {
    let next
    try {
      next = exercise(app.vm.module, card)
    } catch {
      $('lessonNote').textContent = 'This position could not be verified. Choose another puzzle.'
      return
    }
    if (card === newest?.card) newest = null
    const originalFlip = lesson ? lesson.flip : view.flip
    useMachine(next)
    lesson = { card, flip: originalFlip, label: '', replay: false }
    view.flip = get('lessonSide') < 0
    promotion = null
    menu.close()
    refresh()
  }
  function leaveLesson() {
    if (!lesson) return
    if (menu.open) menu.close()
    promotion = null
    view.flip = lesson.flip
    lesson = null
    useMachine(app.vm)
    refresh()
  }
  function retryLesson() {
    if (!lesson) return
    if (menu.open) menu.close()
    e.retryLesson()
    promotion = null
    lesson.label = ''
    lesson.replay = false
    art.stop()
    refresh()
  }
  function replayMiss() {
    if (!lesson || !e.showMiss()) return
    const m = decode(get('lessonMiss'))
    lesson.replay = true
    lesson.label = square(m.from) + '–' + square(m.to)
    art.move(m)
    refresh()
  }
  function playReply() {
    if (!lesson || get('lessonReply') < 0) return
    const m = decode(get('lessonReply'))
    const text = notation(vm, m.from, m.to, m.promote)
    if (!e.showReply()) return
    lesson.label = text
    art.move(m)
    refresh()
  }
  function lessonHint() {
    if (!lesson || get('lessonPhase') !== 0) return
    const target = e.lessonClue()
    if (target < 0) return
    const level = get('lessonHints')
    const answer = decode(get('lessonAnswer'))
    clear()
    if (level === 3) view.hint = answer
    else view.mark = target
    lessonGuide()
    updateSquares()
  }
  function lessonGuide() {
    const phase = get('lessonPhase')
    if (phase === 3) {
      message(
        'Mate! ' +
          get('lessonBlocked') +
          ' exits blocked, ' +
          get('lessonCovered') +
          ' covered. Tap a marked square.',
        'success',
      )
    } else if (phase === 2) {
      const cause = [
        '',
        'is a legal reply.',
        'blocks the check.',
        'moves the king away.',
        'takes the checker.',
      ]
      message(
        lesson.label + ' ' + cause[get('lessonReplyKind')] + ' Find a move that leaves no reply.',
      )
    } else if (phase === 1) {
      const lead = (lesson.replay ? 'Original ' : '') + lesson.label + '. '
      const replies = get('legalCount')
      message(
        lead +
          (get('result')
            ? outcomes[get('result')] + '. Try for mate.'
            : (get('checked') < 0 ? 'No check. ' : 'Check. ') +
              replies +
              (replies === 1 ? ' legal reply.' : ' legal replies.')),
        'warning',
      )
    } else {
      const hints = get('lessonHints')
      const m = decode(get('lessonAnswer'))
      const text = [
        'Give checkmate in one move. Play your choice on the board.',
        'Study the marked king. Which of its exits are blocked?',
        'Try the ' + piece[Math.abs(a.board[m.from])].toLowerCase() + ' on ' + square(m.from) + '.',
        square(m.from) +
          ' → ' +
          square(m.to) +
          (m.promote ? ' · Promote to ' + piece[m.promote] : '') +
          '. Play it to see why it works.',
      ]
      message(text[hints])
    }
  }
  function syncLesson() {
    const phase = get('lessonPhase')
    const done = phase === 3
    $('turn').textContent = [
      colour(get('lessonSide')) + ' to mate',
      'A way out',
      'Defence',
      'Checkmate',
    ][phase]
    $('turn').dataset.side = get('lessonSide') === 1 ? 'white' : 'black'
    $('pairing').textContent = lesson.card.preview
      ? 'Practice example'
      : 'Your puzzle · ' + lessonTitle(lesson.card)
    const action = $('continueGame')
    action.hidden = phase === 0 || done
    const reply = phase === 1 && get('lessonReply') >= 0
    action.textContent = done ? 'Back' : reply ? 'Play reply' : 'Retry'
    action.onclick = done ? leaveLesson : reply ? playReply : retryLesson
    $('lessonHint').disabled = phase !== 0
    $('lessonRetry').disabled = false
    $('lessonHint').textContent = 'Hint ' + Math.min(get('lessonHints') + 1, 3) + '/3'
    $('lessonMiss').textContent = lesson.card.preview ? 'Play miss' : 'My move'
    $('lessonTitle').textContent = done
      ? get('lessonClean')
        ? 'First try'
        : 'Solved'
      : phase === 0
        ? 'Mate in one'
        : phase === 1
          ? 'Try another line'
          : 'Escape shown'
    $('lessonTries').textContent = 'Tries ' + get('lessonTries') + ' · Hints ' + get('lessonHints')
    $('lessonWhy').textContent = [
      'Your game is on hold. Look for checks, then rule out every escape.',
      reply
        ? 'The gold arrow gives one legal reply. Play it to see what the defence can do.'
        : 'A draw ends the game. Keep the king in check to win.',
      'This move left a way out. Try another check or protect your attacking piece.',
      'Gold marks a controlled square. Blue marks a piece blocking its own king.',
    ][phase]
    view.net = done ? a.lessonNet : null
    const m = get('ply') ? decode(a['logbook.move'][get('ply')]) : null
    view.last = m ? [m.from, m.to] : []
    view.check = get('checked') >= 0 ? get(get('side') === 1 ? 'whiteKing' : 'blackKing') : -1
    if (reply) view.hint = decode(get('lessonReply'))
    updateSquares()
  }
  function explainExit(index) {
    const guard = a.lessonNet[index]
    if (!guard) return
    view.hint = null
    if (guard < 0) {
      message(
        'The king’s own ' +
          piece[Math.abs(a.board[index])].toLowerCase() +
          ' blocks ' +
          square(index) +
          '.',
      )
    } else {
      const source = guard - 1
      view.hint = { from: source, to: index }
      message(
        piece[Math.abs(a.board[source])] +
          ' on ' +
          square(source) +
          ' covers ' +
          square(index) +
          '.',
      )
    }
    art.invalidate()
  }
  function showBook() {
    show(
      'Second chances',
      '<p id="lessonNote"></p><div id="puzzleList"></div>' +
        (book.cards.length ? btn('clearBook', 'Forget saved puzzles') : '') +
        '<p class="privacy"></p>',
    )
    $('lessonNote').textContent = book.cards.length
      ? 'Return to a missed mate. Find any winning move, or see exactly how the king escapes.'
      : 'Miss a mate in one in a full game and it becomes a puzzle here. Try this example first.'
    panel.querySelector('.privacy').textContent = book.temporary
      ? 'Storage is unavailable. New positions stay in this tab.'
      : 'Only the last 12 missed positions and your moves are saved in this browser.'
    const cardButton = (card, index) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.id = card.preview ? 'exampleMate' : 'puzzle' + index
      button.className = 'puzzleCard'
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 192
      canvas.setAttribute('aria-hidden', 'true')
      const g = canvas.getContext('2d')
      for (let i = 0; i < 64; i++) {
        g.fillStyle = ((i >> 3) + i) % 2 ? '#327567' : '#f1dab0'
        g.fillRect((i % 8) * 24, (i >> 3) * 24, 24, 24)
      }
      card.fen
        .split(' ')[0]
        .split('/')
        .forEach((row, y) => {
          let x = 0
          for (const token of row) {
            if (/^[1-8]$/.test(token)) x += +token
            else {
              const n =
                ' PNBRQK'.indexOf(token.toUpperCase()) * (token === token.toLowerCase() ? -1 : 1)
              if (art.icons.has(n)) g.drawImage(art.icons.get(n), x * 24, y * 24, 24, 24)
              x++
            }
          }
        })
      const label = document.createElement('span')
      const title = document.createElement('strong')
      title.textContent = card.preview ? 'An opening trap' : lessonTitle(card)
      const line = document.createElement('small')
      line.textContent = card.preview
        ? 'Example · White to play'
        : card.clean
          ? 'Solved on the first try'
          : card.solved
            ? 'Solved · Play again'
            : 'Mate in one · Try now'
      label.append(title, line)
      button.append(canvas, label)
      button.onclick = () => enterLesson(card)
      $('puzzleList').append(button)
    }
    book.cards.forEach(cardButton)
    cardButton(example)
    if ($('clearBook'))
      $('clearBook').onclick = () => {
        show(
          'Forget saved puzzles?',
          '<p>The current game stays open.</p>' +
            btn('confirmForget', 'Forget puzzles') +
            btn('keepPuzzles', 'Keep puzzles'),
        )
        $('keepPuzzles').onclick = showBook
        $('confirmForget').onclick = () => {
          book.clear()
          newest = null
          sync()
          showBook()
        }
      }
  }

  function guide() {
    if (lesson) return lessonGuide()
    const done = get('result'),
      turn = get('side')
    if (done) {
      const reason = outcomes[done] + '  ·  ' + outcome()
      message(
        reason +
          (solved() && done === 1
            ? '  ' + studies[study].reason
            : study && !solved()
              ? '. Try the study again.'
              : ''),
      )
    } else if (reviewing()) {
      message(
        human()
          ? 'It is ' + colour(turn) + '’s turn. Playing here replaces the later moves.'
          : 'Step forward for the reply or go back one move.',
      )
    } else if (get('claimable')) {
      const intended = get('intended')
      const move = intended >= 0 ? decode(intended) : null
      const suffix = move ? ' after ' + square(move.from) + '–' + square(move.to) : ''
      message(outcomes[get('claimable')] + suffix + '.')
    } else if (!human()) {
      message('Your opponent is weighing the replies. You can still take back the last move.')
    } else if (study) {
      message(
        !get('ply')
          ? studies[study].intro
          : solved()
            ? studies[study].reason
            : 'That move is legal. Try the study again to find its solution.',
      )
    } else if (get('checked') >= 0) {
      message(
        'Attack from ' +
          square(get('checked')) +
          '. Move your king, block the line or capture the attacker.',
        'warning',
      )
    } else if (newest && (mode || turn === newest.side)) {
      message('A mate in one slipped by. Try it without changing your game.')
    } else if (!get('ply')) message(studies[0].intro)
    else message('Last move  ' + turns[get('ply') - 1] + '. Select a piece to see its legal moves.')
  }
  function history() {
    if (lesson) return
    const n = get('ply'),
      end = get('last'),
      signature = [n, end, revision, desk.dataset.layout].join()
    if (lastHistory === signature) return
    lastHistory = signature
    const list = $('score')
    list.replaceChildren()
    $('ply').textContent = end ? String(Math.ceil(n / 2)).padStart(2, '0') : ''
    $('scoreLabel').textContent = end ? 'Score sheet' : 'Practice positions'
    list.classList.toggle('practice', !end)
    if (!end) {
      const compact = desk.dataset.layout === 'portrait' || desk.classList.contains('tight')
      for (let i = 1; i < studies.length; i++) {
        if (compact && i !== (study || 1)) continue
        const b = document.createElement('button')
        b.type = 'button'
        b.id = 'study' + i
        const n = document.createElement('span')
        n.textContent = '0' + i
        b.append(n, document.createTextNode(studies[i].name))
        b.onclick = () => begin(i)
        if (study === i) b.setAttribute('aria-current', 'step')
        list.append(b)
      }
      if (compact) {
        const all = document.createElement('button')
        all.type = 'button'
        all.textContent = 'All studies'
        all.onclick = () => showGame(study || 1)
        list.append(all)
      }
      return
    }
    const start = Math.max(0, Math.floor((n - 42) / 2) * 2)
    const stop = Math.min(end, start + 82)
    const jump = (label, index) => {
      const b = document.createElement('button')
      b.textContent = label
      b.dataset.ply = index
      b.type = 'button'
      b.onclick = () => seek(index)
      if (index === n) b.setAttribute('aria-current', 'step')
      list.append(b)
    }
    if (start > 0) {
      jump('⇤ 1', 0)
      list.lastChild.className = 'wideJump'
    }
    for (let i = start; i < stop; i += 2) {
      const row = document.createElement('span')
      row.textContent = 1 + i / 2 + '.'
      list.append(row)
      jump(turns[i], i + 1)
      if (i + 1 < stop) jump(turns[i + 1], i + 2)
    }
    if (stop < end) {
      jump('⇥ ' + Math.ceil(end / 2), end)
      list.lastChild.className = 'wideJump'
    }
    const active = list.querySelector('[aria-current]')
    if (active) {
      const container = list.getBoundingClientRect(),
        r = active.getBoundingClientRect()
      list.scrollTop += r.top - container.top - container.height * 0.52 + r.height * 0.5
      list.scrollLeft += r.left - container.left - container.width * 0.56 + r.width * 0.5
    }
  }
  function sync() {
    desk.classList.toggle('practising', !!lesson)
    $('chessActions').hidden = !!lesson
    $('lessonActions').hidden = !lesson
    $('lessonPanel').hidden = !lesson
    $('score').hidden = !!lesson
    $('gameMenu').querySelector('span').textContent = lesson ? 'Back' : 'Game'
    $('gameMenu').title = lesson ? 'Back to game' : 'Game'
    $('gameMenu').setAttribute('aria-label', $('gameMenu').title)
    $('caseFile').textContent = book.cards.length
      ? 'My puzzles · ' + book.cards.length
      : 'Missed mates'
    if (lesson) {
      syncLesson()
      return
    }
    const side = get('side'),
      done = get('result')
    const data = turns[get('ply') - 1]
    $('turn').textContent = textForTurn()
    $('turn').dataset.side = side === 1 ? 'white' : 'black'
    $('pairing').textContent = study
      ? studies[study].name
      : opponents[mode] + (mode ? ' · ' + levels[strength - 1] : '')
    const action = $('continueGame')
    action.removeAttribute('aria-label')
    action.removeAttribute('title')
    action.hidden = false
    if (study && solved() && study < studies.length - 1 && !reviewing()) {
      action.textContent = 'Next study'
      action.onclick = () => begin(study + 1)
    } else if (done || (study && get('ply') && !solved())) {
      action.textContent = 'Again'
      action.onclick = reset
    } else if (get('claimable') && !reviewing() && human()) {
      action.textContent = 'Claim draw'
      action.onclick = () => {
        e.finish(get('claimable'))
        refresh()
      }
    } else if (reviewing()) {
      action.textContent = 'Latest'
      action.onclick = () => seek(get('last'))
    } else if (newest && !study && human() && (mode || get('side') === newest.side)) {
      action.textContent = 'Try mate'
      action.onclick = () => enterLesson(newest.card)
    } else action.hidden = true
    $('previous').disabled = get('ply') === 0
    $('next').disabled = !reviewing()
    $('undo').disabled = get('ply') === 0
    $('hint').disabled = !!done || !human() || !!search
    const last = data ? decode(a['logbook.move'][get('ply')]) : null
    view.last = last ? [last.from, last.to] : []
    view.check = get('checked') >= 0 ? get(side === 1 ? 'whiteKing' : 'blackKing') : -1
    history()
    updateSquares()
  }
  function updateSquares() {
    const inspect = lesson && get('lessonPhase') === 3
    const on = playing()
    board.classList.toggle('locked', !on)
    const n =
      view.focus >= 0
        ? view.focus
        : view.selected >= 0
          ? view.selected
          : get('side') === 1
            ? 12
            : 52
    for (const [i, cell] of cells.entries()) {
      const p = a.board[i]
      const eligible = p * get('side') > 0
      const accessible = view.tiles.has(i)
      cell.tabIndex = i === n ? 0 : -1
      cell.setAttribute(
        'aria-label',
        square(i) +
          (p ? ' · ' + colour(Math.sign(p)) + ' · ' + piece[Math.abs(p)] : '') +
          (accessible ? ' · legal target' : '') +
          (inspect && a.lessonNet[i] ? (a.lessonNet[i] < 0 ? ' · blocked' : ' · protected') : ''),
      )
      cell.setAttribute('aria-pressed', String(i === view.selected))
      cell.style.cursor =
        inspect && a.lessonNet[i]
          ? 'help'
          : on
            ? eligible
              ? 'grab'
              : accessible
                ? 'pointer'
                : view.selected >= 0
                  ? 'help'
                  : 'default'
            : 'default'
      cell.style.gridColumn = String(view.flip ? 8 - (i % 8) : (i % 8) + 1)
      cell.style.gridRow = String(view.flip ? 1 + Math.floor(i / 8) : 8 - Math.floor(i / 8))
    }
    art.invalidate()
  }
  function clear() {
    press = null
    view.drag = null
    view.selected = -1
    view.tiles.clear()
    view.attempt = null
    view.hint = null
    view.mark = -1
    view.over = -1
    board.classList.remove('carrying')
    art.invalidate()
  }
  function refresh() {
    clear()
    search = null
    guide()
    sync()
  }
  function startSearch(analysis) {
    e.think(analysis ? 3 : strength)
    search = { analysis, delay: analysis ? 0 : 0.38, ready: false }
    if (analysis) message('Checking continuations…')
    $('hint').disabled = true
  }
  function seek(index) {
    if (lesson) return
    if (!e.seek(index)) return
    art.stop()
    refresh()
  }
  function undo() {
    if (lesson) return retryLesson()
    const back = mode && human() && get('ply') > 1 ? 2 : 1
    seek(Math.max(0, get('ply') - back))
  }
  function reset() {
    if (lesson) return retryLesson()
    newest = null
    if (menu.open) menu.close()
    promotion = null
    if (study) readPosition(vm, studies[study].fen)
    else e.init()
    view.flip = mode === 2
    view.focus = -1
    turns = []
    runs = []
    revision++
    art.stop()
    refresh()
  }
  function begin(next) {
    study = next
    if (study) mode = 1
    reset()
  }
  function reject(from, to, code) {
    const kind = Math.abs(a.board[from])
    view.attempt = {
      code,
      kind,
      from,
      to,
      obstacle: get('obstacle'),
      danger: get('danger'),
      exposed: get('exposed'),
    }
    message(why(view.attempt), 'warning')
    art.invalidate()
  }
  function select(index) {
    view.attempt = null
    view.hint = null
    view.mark = -1
    view.selected = index
    view.tiles.clear()
    for (let i = 0; i < get('legalCount'); i++) {
      const m = decode(a.moves[i])
      if (m.from === index) view.tiles.add(m.to)
    }
    const unit = Math.abs(a.board[index])
    if (view.tiles.size === 0) {
      let block = null
      // Find a real blocked path to illustrate why this piece cannot move.
      for (let t = 0; t < 64; t++) {
        const err = e.explain(index, t)
        if ([14, 15, 12, 13, 6].includes(err)) {
          block = t
          if (err === 15) break
        }
      }
      if (block != null) reject(index, block, e.explain(index, block))
      else message('This piece has no legal moves now. ' + basics[unit], 'warning')
    } else message(piece[unit] + ' · ' + square(index) + '   ' + basics[unit])
    updateSquares()
  }
  function commit(from, to, promote = 0) {
    const name = notation(vm, from, to, promote)
    const missed = !lesson && !study && human() && e.missedMate(from, to, promote) >= 0
    const saved = missed ? { fen: position(vm), side: get('side') } : null
    const result = lesson ? e.lessonMove(from, to, promote) : e.play(from, to, promote)
    if (result) {
      reject(from, to, result)
      return
    }
    if (lesson) {
      lesson.label = name + (get('lessonPhase') === 3 ? '#' : get('checked') >= 0 ? '+' : '')
      lesson.replay = false
      if (get('lessonPhase') === 3) book.complete(lesson.card, get('lessonClean'))
      art.move({ from, to })
      refresh()
      return
    }
    if (saved) {
      const card = book.add(saved.fen, code({ from, to, promote }))
      newest = card ? { card, side: saved.side } : null
    } else if (newest && get('side') !== newest.side) newest = null
    const n = get('ply') - 1
    turns.length = n
    runs.length = n
    turns.push(name + (get('result') === 1 ? '#' : get('checked') >= 0 ? '+' : ''))
    runs.push(code({ from, to, promote }))
    revision++
    art.move({ from, to })
    refresh()
  }
  function attempt(from, to) {
    const err = e.explain(from, to)
    if (err) {
      reject(from, to, err)
      return
    }
    if (Math.abs(a.board[from]) === 1 && (to < 8 || to >= 56)) {
      promotion = { from, to }
      showPromotion()
    } else commit(from, to)
  }
  function choose(i) {
    if (lesson && get('lessonPhase') === 3 && !paused && !menu.open) return explainExit(i)
    if (!playing()) return
    if (lesson && view.selected < 0 && view.hint?.to === i) return attempt(view.hint.from, i)
    search = null
    const own = get('side') * a.board[i] > 0
    if (view.selected === i) {
      clear()
      guide()
      sync()
      return
    }
    if (
      view.selected >= 0 &&
      (!own ||
        (Math.abs(a.board[view.selected]) === 6 &&
          Math.abs(view.selected - i) === 2 &&
          Math.floor(i / 8) === Math.floor(view.selected / 8)))
    ) {
      attempt(view.selected, i)
    } else if (own) select(i)
    else {
      message(
        a.board[i]
          ? 'It is ' + colour(get('side')) + '’s turn. Select one of your pieces.'
          : 'Choose one of your pieces first.',
      )
    }
    $('hint').disabled = !playing()
  }
  function tick(dt) {
    if (lesson || paused || menu.open || get('result')) return
    if (!search && !human() && !reviewing()) {
      if (get('claimable')) {
        e.finish(get('claimable'))
        refresh()
        return
      }
      startSearch(false)
    }
    if (!search) return
    search.delay -= dt
    if (!search.ready) {
      const begin = performance.now()
      do {
        search.ready = !!e.consider(1)
      } while (!search.ready && performance.now() - begin < 4)
    }
    if (!search.ready || search.delay > 0) return
    const { analysis } = search
    search = null
    if (get('suggestion') < 0) return
    const m = decode(get('suggestion'))
    if (!analysis) {
      commit(m.from, m.to, m.promote)
      return
    }
    const name = notation(vm, m.from, m.to, m.promote)
    clear()
    select(m.from)
    view.hint = m
    showHint(m, name)
  }
  function showHint(m, name) {
    const mate = get('evaluation') > 29990
    const suffix = mate ? 'A mating line is available.' : 'A candidate after checking replies.'
    message(name + ' · ' + square(m.from) + ' → ' + square(m.to) + '. ' + suffix)
    $('hint').disabled = false
  }

  function show(title, html) {
    $('chessMenuTitle').textContent = title
    panel.innerHTML = html
    if (!menu.open) menu.showModal()
  }
  function showPromotion() {
    show('Promote pawn', '<div id="promotions"></div>')
    for (const p of [5, 4, 3, 2]) {
      const button = document.createElement('button')
      button.type = 'button'
      button.id = 'promote' + p
      button.append(art.icons.get(get('side') * p), document.createTextNode(piece[p]))
      button.onclick = () => {
        const { from, to } = promotion
        promotion = null
        menu.close()
        commit(from, to, p)
      }
      $('promotions').append(button)
    }
  }
  function showGame(next = study) {
    const options = list =>
      list.map((name, i) => '<option value="' + i + '">' + name + '</option>').join('')
    const canFinish = human() && !get('result') && !reviewing() && !study
    show(
      'Game',
      `
      <label>Position<select id="chessPosition">${options(studies.map(x => x.name))}</select></label>
      <label id="seatLabel">Seat<select id="seat">${options(opponents)}</select></label>
      <label id="levelLabel">Opponent<select id="level">${options(levels)}</select></label>
      <p id="menuHint"></p>
      ${btn('menuBook', 'Missed mates' + (book.cards.length ? ' · ' + book.cards.length : ''))}
      ${btn('startChess', 'Start new game')}
      <div class="menuFoot">
        ${get('ply') ? btn('savePgn', 'Save game .pgn') : ''}
        ${canFinish ? btn('resign', 'Resign') : ''}
        ${canFinish && !mode && get('ply') >= 2 ? btn('agree', 'Agree draw') : ''}
      </div>`,
    )
    const position = $('chessPosition'),
      seat = $('seat'),
      level = $('level')
    $('menuBook').onclick = showBook
    position.value = next
    seat.value = mode
    level.value = strength - 1
    function changed() {
      const n = +position.value
      $('seatLabel').hidden = !!n
      $('levelLabel').hidden = !!n || +seat.value === 0
      $('startChess').textContent = n ? 'Start study' : 'Start new game'
      $('menuHint').textContent = n
        ? studies[n].intro
        : +seat.value
          ? 'Your opponent calculates moves on this device. No clock.'
          : 'Pass the device after each move.'
    }
    position.onchange = seat.onchange = changed
    changed()
    $('startChess').onclick = () => {
      mode = +seat.value
      strength = +level.value + 1
      begin(+position.value)
    }
    if ($('savePgn'))
      $('savePgn').onclick = () =>
        download(
          scoreSheet(turns.slice(0, get('ply')), outcome(), studies[study].fen),
          'chess.pgn',
          'application/x-chess-pgn',
        )
    function confirm(kind) {
      show(
        kind === 8 ? 'Resign?' : 'Both players agree?',
        `
        ${btn('acceptEnd', 'End game')}
        ${btn('keepPlaying', 'Keep playing')}`,
      )
      $('acceptEnd').onclick = () => {
        menu.close()
        e.finish(kind)
        refresh()
      }
      $('keepPlaying').onclick = () => menu.close()
    }
    if ($('resign')) $('resign').onclick = () => confirm(8)
    if ($('agree')) $('agree').onclick = () => confirm(9)
  }
  $('gameMenu').onclick = () => (lesson ? leaveLesson() : showGame())
  $('caseFile').onclick = $('openBook').onclick = showBook
  $('lessonRetry').onclick = retryLesson
  $('lessonMiss').onclick = replayMiss
  $('lessonHint').onclick = lessonHint
  $('closeOptions').onclick = () => menu.close()
  menu.addEventListener('close', () => {
    promotion = null
    updateSquares()
  })
  $('previous').onclick = () => seek(get('ply') - 1)
  $('next').onclick = () => seek(get('ply') + 1)
  $('undo').onclick = undo
  $('flip').onclick = () => {
    view.flip = !view.flip
    art.stop()
    updateSquares()
  }
  $('hint').onclick = () => startSearch(true)
  function point(ev) {
    const r = app.c.getBoundingClientRect()
    const x = ev.clientX - r.left,
      y = ev.clientY - r.top
    const col = Math.floor(((x - view.x) * 8) / view.size),
      row = Math.floor(((y - view.y) * 8) / view.size)
    const inside = col >= 0 && col < 8 && row >= 0 && row < 8
    return { x, y, index: inside ? (view.flip ? 7 - col + row * 8 : col + (7 - row) * 8) : -1 }
  }
  const cancel = () => {
    press = null
    view.drag = null
    view.over = -1
    board.classList.remove('carrying')
    art.invalidate()
  }
  board.onpointerdown = ev => {
    if (lesson && get('lessonPhase') === 3 && !paused && !menu.open) {
      explainExit(point(ev).index)
      return
    }
    if (!playing() || press || ev.button !== 0) return
    const p = point(ev)
    if (p.index < 0) return
    ev.preventDefault()
    document.activeElement?.blur()
    board.setPointerCapture(ev.pointerId)
    press = { ...p, id: ev.pointerId }
    view.focus = -1
    view.over = -1
    art.invalidate()
  }
  board.onpointermove = ev => {
    if (!playing() || (press && press.id !== ev.pointerId)) return
    const p = point(ev)
    if (
      press &&
      a.board[press.index] * get('side') > 0 &&
      Math.hypot(p.x - press.x, p.y - press.y) > 5
    ) {
      if (!view.drag) {
        search = null
        select(press.index)
        board.classList.add('carrying')
      }
      view.drag = { from: press.index, x: p.x, y: p.y }
    }
    view.over = ev.pointerType === 'touch' && !view.drag ? -1 : p.index
    art.invalidate()
  }
  board.onpointercancel = board.onlostpointercapture = cancel
  board.onpointerleave = () => {
    if (!press) cancel()
  }
  board.onpointerup = ev => {
    if (!press || press.id !== ev.pointerId) return
    const { index } = point(ev),
      from = press.index,
      drag = !!view.drag
    cancel()
    if (index < 0 || !playing()) return
    if (drag) {
      if (from !== index) attempt(from, index)
    } else if (index === from) choose(index)
  }
  board.onclick = ev => {
    if (ev.detail !== 0 || !ev.target.closest('[data-square]')) return
    const cell = ev.target.closest('[data-square]')
    if (cell) choose(Number(cell.dataset.square))
  }
  board.onfocusin = ev => {
    view.focus = Number(ev.target.dataset.square)
    art.invalidate()
  }
  board.onfocusout = () => {
    view.focus = -1
    art.invalidate()
  }
  window.addEventListener(
    'keydown',
    ev => {
      if (menu.open) {
        ev.stopImmediatePropagation()
        return
      }
      if (ev.code === 'Escape' && lesson && view.selected < 0 && !paused) {
        ev.preventDefault()
        ev.stopImmediatePropagation()
        leaveLesson()
        return
      }
      if (ev.code === 'Escape' && view.selected >= 0 && !paused) {
        ev.preventDefault()
        ev.stopImmediatePropagation()
        clear()
        guide()
        sync()
      }
    },
    true,
  )
  function key(k, ev) {
    if (paused || menu.open) return
    if (k.startsWith('Arrow')) {
      let n =
        view.focus >= 0
          ? view.focus
          : view.selected >= 0
            ? view.selected
            : get('side') === 1
              ? 12
              : 52
      const d = view.flip ? -1 : 1
      const x = (n % 8) + d * ((k === 'ArrowRight') - (k === 'ArrowLeft'))
      const y = Math.floor(n / 8) + d * ((k === 'ArrowUp') - (k === 'ArrowDown'))
      if (x >= 0 && x < 8 && y >= 0 && y < 8) n = x + y * 8
      cells[n].focus({ preventScroll: true })
    }
    if (k === 'Space' && ev.target.closest('#chessBoard')) choose(view.focus)
    if (k === 'KeyP') showBook()
    if (k === 'KeyZ') lesson ? retryLesson() : $('undo').click()
    if (k === 'KeyH') lesson ? lessonHint() : $('hint').click()
    if (k === 'KeyF') $('flip').click()
  }
  function resize() {
    const w = app.px,
      h = app.py
    const portrait = (w < 590 && h > w * 0.82) || (w < 950 && h > w * 0.97)
    const narrow = h < 500
    const spacing = portrait ? 0 : Math.min(64, w * 0.045)
    const side = Math.min(370, Math.max(232, w * 0.282))
    const margin = w < 500 ? 8 : Math.min(36, Math.min(w, h) * 0.039)
    const space = portrait ? h - (h < 550 ? 190 : h < 710 ? 231 : 327) : h - 2 * margin
    const size = Math.max(
      120,
      Math.floor(Math.min(portrait ? w - 2 * margin : w - side - spacing - 2 * margin, space, 858)),
    )
    desk.dataset.layout = portrait ? 'portrait' : 'wide'
    desk.classList.toggle('tight', narrow || (portrait && h < 575))
    desk.classList.toggle('titleless', portrait ? h < 710 : h < 440)
    desk.style.setProperty('--extent', size + 'px')
    desk.style.setProperty('--side', side + 'px')
    desk.style.setProperty('--space', spacing + 'px')
    const stageHeight = portrait
      ? Math.min(h - 2 * margin, size + (h < 550 ? 200 : h < 710 ? 236 : 350))
      : Math.min(h - 2 * margin, Math.max(size, 410))
    desk.style.height = stageHeight + 'px'
    const bounds = board.getBoundingClientRect(),
      canvas = app.c.getBoundingClientRect()
    view.size = bounds.width
    view.x = bounds.left - canvas.left
    view.y = bounds.top - canvas.top
    cancel()
    art.stop()
    lastHistory = ''
    history()
  }
  function pause(on) {
    paused = on
    desk.inert = on
    if (on) cancel()
    updateSquares()
  }
  reset()
  resize()
  return {
    update: tick,
    draw(t) {
      art.paint(view)
      art.light(t, view)
    },
    reset,
    resize,
    pause,
    key,
    // Only a game against the computer counts.
    result() {
      if (!get('result') || lesson || study || mode === 0) return null
      const seat = mode === 1 ? 1 : -1
      return victory() && get('side') !== seat ? ['won', { mode: 'game' }] : ['lost']
    },
  }
}
