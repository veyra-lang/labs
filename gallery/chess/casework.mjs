import { campaignBook } from '../campaign-map.mjs'
import { cases } from './cases.mjs'
import { puzzleRush, dailyCount, rushClock } from './rush.mjs'
import { coach } from './coach.mjs'
import { engraving } from './engraving.mjs'
import { decode, square, notation } from './notation.mjs'

const chapters = [
  'The closing move',
  'Force a reply',
  'Quiet intentions',
  'Three moves ahead',
  'The last dossier',
]
const colour = side => (side > 0 ? 'White' : 'Black')
const asTurn = n => (n === 1 ? 'one' : n === 2 ? 'two' : 'three')
const compact = m => [m.from, m.to, m.promote ?? 0]
export function brassCases(app) {
  const rush = puzzleRush(app)
  const { e, a, vm, $, get, extra } = app
  const art = engraving(app)
  const { piece, why } = coach()
  document.body.classList.add('chess', 'dossier')
  extra.innerHTML = `<div id="desk">
  <div id="slab"><div id="chessBoard" role="group" aria-label="Chessboard"></div></div>
  <button id="caseMap" aria-label="Choose a study"><small></small><b></b></button>
  <div id="caseRule"><i></i><span id="caseTurn"></span><b id="caseAim"></b></div>
  <section id="caseNote"><strong></strong><p role="status"></p></section>
  <div id="caseTrail"></div>
  <div id="caseActions">
   <button id="caseUndo">Back</button><button id="caseFlip">Flip</button><button id="caseSpeed" title="Reply speed">1×</button>
   <button id="caseHint">Hint</button><button id="caseGo">Review</button>
  </div></div>`
  const crown = document.createElement('dialog')
  crown.id = 'chooseCrown'
  crown.innerHTML =
    '<header><b>Promote pawn</b><button id="closeCrown" aria-label="Cancel promotion">×</button></header><div></div>'
  crown.addEventListener('keydown', ev => ev.stopPropagation())
  document.body.append(crown)
  $('closeCrown').onclick = () => crown.close()
  const book =
    rush?.book ??
    campaignBook(app, {
      chapters,
      titles: cases.map(row => row[0]),
      noun: 'Case',
      stamps: 'files sealed',
      open,
    })
  if (rush) {
    $('desk').classList.add('rushing')
    $('caseTrail').innerHTML =
      '<div id="rushClock"><i></i><b></b></div><div id="rushMarks" role="img"></div>'
    rush.load = () => open(0, null)
    rush.retry = () => rush.begin()
  }
  const buttons = [],
    speeds = [1, 2, 4, 0.5]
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
    mark: -1,
    net: null,
  }
  const board = $('chessBoard'),
    desk = $('desk')
  const stage = () => get('filePhase')
  let notes = [],
    moves = [],
    timer = 0,
    speed = 0,
    variant = 0,
    alternate = 0,
    title = '',
    brief = '',
    pointer = null,
    blocked = false
  const legal = () => !blocked && !crown.open && !book.shown && !rush?.hold && stage() === 0
  function clear() {
    view.selected = -1
    view.tiles.clear()
    view.attempt = null
    view.mark = -1
    view.hint = null
    view.over = -1
    view.drag = null
    pointer = null
    art.invalidate()
  }
  function opening() {
    title =
      get('checked') >= 0
        ? 'Your king is in check'
        : rush
          ? 'One move works'
          : 'Find the continuation'
    if (rush) {
      brief =
        get('fileLeft') === 1
          ? 'Give mate. Every other move is a miss.'
          : 'Mate in two. The first move must hold against every reply.'
      return
    }
    brief =
      book.current === 1
        ? 'Choose your queen on g4, then a square that gives mate.'
        : get('fileLeft') === 1
          ? 'Give check and leave no legal reply.'
          : 'Find a move that works against every legal defence.'
  }
  function save() {
    book.save({ variant, moves: moves.slice() })
  }
  function log(m, description) {
    notes.push(description + (get('result') === 1 ? '#' : get('checked') >= 0 ? '+' : ''))
    view.last = [m.from, m.to]
  }
  function reply(playback = false) {
    if (stage() !== 1) return
    const response = decode(get('fileDefence'))
    const text = notation(vm, ...compact(response))
    if (get('ply') === 1 && get('legalCount') > 1) {
      let at = a.moves.indexOf(get('fileDefence'))
      alternate = 1 + ((at + 1) % get('legalCount'))
    }
    if (!e.fileReply()) throw Error('Rejected a legal defence')
    log(response, text)
    if (!playback) art.move(response)
    if (stage() === 2) {
      title = 'A way out'
      brief =
        text +
        ' defeats that line. ' +
        (get('fileLeft')
          ? 'Mate is no longer forced in time.'
          : 'No moves left. Try a different finish.')
    } else {
      title = 'They played ' + text
      brief =
        get('checked') >= 0
          ? 'Answer the check and keep your attack.'
          : get('fileLeft') === 1
            ? 'One move left. Finish the net.'
            : 'Two moves left. Every reply must lead to mate.'
    }
    if (!playback) {
      save()
      sync()
    }
  }
  function attempt(m, playback = false) {
    const text = notation(vm, ...compact(m))
    rush?.wake()
    const code = e.filePlay(...compact(m))
    if (code !== 0) {
      if (playback) return false
      const detail = {
        kind: Math.abs(a.board[m.from]),
        obstacle: get('obstacle'),
        danger: get('danger'),
        exposed: get('exposed'),
        code,
      }
      view.attempt = { ...detail, to: m.to }
      title = 'Illegal move'
      brief = why(detail)
      sync()
      return false
    }
    clear()
    log(m, text)
    moves.push(compact(m))
    if (!playback) art.move(m)
    if (rush && stage() !== 3 && (stage() === 2 || get('fileFault'))) {
      miss(text)
      return true
    }
    if (stage() === 3) {
      if (playback) return false
      book.finish()
      title = rush ? 'Checkmate' : book.practice ? 'Mate · practice' : 'Case sealed'
      brief =
        get('lessonCovered') +
        ' squares covered · ' +
        get('lessonBlocked') +
        ' blocked by their own pieces.'
    } else if (stage() === 2) {
      if (!playback) book.slip()
      title = get('result') === 2 ? 'Stalemate' : 'Draw'
      brief = 'The king has escaped checkmate. Take back the last move.'
    } else {
      title = 'Defence pending'
      brief =
        get('fileBranches') === 1
          ? 'Only one legal answer.'
          : get('fileBranches') + ' legal replies. Watch the counterplay.'
      timer = 0.63
    }
    if (!playback) {
      if (stage() !== 3) save()
      sync()
    }
    return true
  }
  // Take the wrong move back and show the one that works.
  function miss(text) {
    rush.missed()
    e.fileUndo()
    const best = e.fileClue()
    art.stop()
    clear()
    view.last = []
    notes = []
    title = text + ' is not mate'
    brief =
      best < 0 ? 'Another move was needed.' : notation(vm, ...compact(decode(best))) + ' works.'
    if (best >= 0) view.hint = decode(best)
    sync()
  }
  function open(id, saved) {
    variant =
      Number.isInteger(saved?.variant) && saved.variant >= 0 && saved.variant <= 255
        ? saved.variant
        : 0
    if (!(rush ? rush.deal() : e.fileOpen(id, variant))) throw Error('Invalid composition')
    art.stop()
    clear()
    view.flip = get('filePlayer') < 0
    view.last = []
    view.focus = -1
    alternate = 0
    timer = 0
    notes = []
    moves = []
    opening()
    if (Array.isArray(saved?.moves) && saved.moves.length <= get('fileLimit')) {
      for (const row of saved.moves) {
        if (
          !Array.isArray(row) ||
          row.length !== 3 ||
          !row.every(Number.isSafeInteger) ||
          row[0] < 0 ||
          row[0] >= 64 ||
          row[1] < 0 ||
          row[1] >= 64 ||
          row[2] < 0 ||
          row[2] > 5 ||
          stage() !== 0
        )
          return open(id, null)
        if (!attempt({ from: row[0], to: row[1], promote: row[2] }, true)) return open(id, null)
        if (stage() === 1) reply(true)
      }
    }
    if (!rush) {
      $('caseMap').firstElementChild.textContent = book.label + ' ▾'
      $('caseMap').lastElementChild.textContent = book.title
    }
    sync()
  }
  function sync() {
    const p = stage()
    $('caseTurn').textContent =
      colour(get('filePlayer')) + (p === 1 ? ' · wait' : p === 3 ? ' wins' : ' to play')
    $('caseRule').firstElementChild.dataset.white = String(get('filePlayer') > 0)
    $('caseAim').textContent =
      p === 3
        ? 'Checkmate'
        : p === 2
          ? 'Refuted'
          : 'Mate in ' + asTurn(Math.max(1, get('fileLeft')))
    $('caseNote').dataset.mode = String(p)
    $('caseNote').firstElementChild.textContent = title
    $('caseNote').lastElementChild.textContent = brief
    if (rush) meter()
    else $('caseTrail').textContent = notes.length ? notes.join('   ·   ') : book.chapter
    $('caseUndo').disabled = p !== 3 && get('ply') === 0
    $('caseUndo').textContent = p === 3 ? 'Replay' : 'Back'
    $('caseHint').disabled = p !== 0 && (p !== 3 || !alternate)
    $('caseHint').textContent =
      p === 3 && alternate
        ? 'New reply'
        : p === 0 && get('fileHint') === 1
          ? 'Piece'
          : p === 0 && get('fileHint') >= 2
            ? 'Move'
            : 'Hint'
    $('caseGo').textContent =
      p === 3
        ? book.current === 50
          ? 'All cases'
          : 'Next case'
        : p === 1
          ? 'Reply now'
          : p === 2
            ? 'Retry'
            : 'Map'
    $('caseSpeed').textContent = speeds[speed] + '×'
    view.check = get('checked') >= 0 ? get(get('side') === 1 ? 'whiteKing' : 'blackKing') : -1
    view.net = p === 3 ? a.lessonNet : null
    for (const [k, b] of buttons.entries()) {
      b.style.gridColumn = String(view.flip ? 8 - (k % 8) : 1 + (k % 8))
      b.style.gridRow = String(view.flip ? 1 + (k >> 3) : 8 - (k >> 3))
      const code = a.board[k]
      const text =
        square(k) +
        ' · ' +
        (code ? colour(code) + ' ' + piece[Math.abs(code)] : 'empty') +
        (view.tiles.has(k) ? ' · legal destination' : '')
      b.setAttribute('aria-label', text)
      b.setAttribute('aria-pressed', String(k === view.selected))
      b.disabled = p !== 0 || !!rush?.hold
      b.tabIndex =
        k ===
        (view.focus >= 0
          ? view.focus
          : get('filePlayer') === 1
            ? get('whiteKing')
            : get('blackKing'))
          ? 0
          : -1
    }
    art.invalidate()
  }
  function meter() {
    const f = rush.facts
    $('caseMap').firstElementChild.textContent = rush.daily
      ? 'Position ' + Math.min(dailyCount, f.index + 1) + ' / ' + dailyCount
      : f.streak > 1
        ? f.streak + ' in a row'
        : 'Solved'
    $('caseMap').lastElementChild.textContent = f.solved + (rush.daily ? ' solved' : '')
    $('rushClock').hidden = rush.daily
    const row = $('rushMarks'),
      slots = rush.daily ? dailyCount : 3
    row.replaceChildren(
      ...Array.from({ length: slots }, (_, i) => {
        const mark = document.createElement('i')
        mark.className = rush.daily
          ? f.marks[i] === undefined
            ? i === f.index
              ? 'now'
              : ''
            : f.marks[i]
              ? 'yes'
              : 'no'
          : i < f.strikes
            ? 'no'
            : ''
        return mark
      }),
    )
    row.setAttribute('aria-label', rush.daily ? f.solved + ' solved' : f.strikes + ' of 3 misses')
  }
  function clockFace() {
    const { clock } = rush.facts
    $('rushClock').firstElementChild.style.transform = 'scaleX(' + clock / rushClock + ')'
    $('rushClock').classList.toggle('late', clock < 20)
    const text = Math.floor(clock / 60) + ':' + String(Math.floor(clock % 60)).padStart(2, '0')
    if ($('rushClock').lastElementChild.textContent !== text)
      $('rushClock').lastElementChild.textContent = text
  }
  function select(k) {
    clear()
    view.selected = k
    for (let j = 0; j < get('legalCount'); j++) {
      const m = decode(a.moves[j])
      if (m.from === k) view.tiles.add(m.to)
    }
    title = piece[Math.abs(a.board[k])] + ' · ' + square(k)
    brief = view.tiles.size
      ? 'Gold marks legal destinations. Choose one.'
      : 'No legal moves from here. Pick another piece.'
    sync()
  }
  function choose(k) {
    if (!legal() || k < 0 || k >= 64) return
    if (view.selected === k) {
      clear()
      opening()
      sync()
      return
    }
    if (a.board[k] * get('side') > 0) {
      select(k)
      return
    }
    if (view.selected < 0) {
      title = 'Choose a ' + colour(get('side')).toLowerCase() + ' piece'
      brief = 'Select the moving piece first, then its destination.'
      sync()
      return
    }
    const m = { from: view.selected, to: k, promote: 0 }
    if (view.tiles.has(k) && Math.abs(a.board[m.from]) === 1 && (k < 8 || k >= 56)) {
      const row = crown.lastElementChild
      row.replaceChildren()
      for (const kind of [5, 4, 3, 2]) {
        const b = document.createElement('button')
        b.id = 'crown-' + kind
        b.textContent = piece[kind]
        const c = document.createElement('canvas')
        c.width = c.height = 88
        c.getContext('2d').drawImage(art.icons.get(kind * get('side')), 0, 0, 88, 88)
        b.prepend(c)
        b.onclick = () => {
          crown.close()
          attempt({ ...m, promote: kind })
        }
        row.append(b)
      }
      crown.showModal()
    } else attempt(m)
  }
  function locate(ev) {
    const r = board.getBoundingClientRect()
    const x = Math.floor(((ev.clientX - r.left) * 8) / r.width),
      y = Math.floor(((ev.clientY - r.top) * 8) / r.height)
    return x < 0 || x >= 8 || y < 0 || y >= 8 ? -1 : view.flip ? 7 - x + y * 8 : x + (7 - y) * 8
  }
  for (let k = 0; k < 64; k++) {
    const b = document.createElement('button')
    b.id = 'square-' + square(k)
    b.onfocus = () => {
      view.focus = k
      art.invalidate()
    }
    b.onblur = () => {
      view.focus = -1
      art.invalidate()
    }
    b.onpointerdown = ev => {
      if (!legal() || ev.button !== 0 || pointer) return
      ev.preventDefault()
      b.setPointerCapture(ev.pointerId)
      pointer = { k, id: ev.pointerId, x: ev.clientX, y: ev.clientY }
    }
    b.onpointermove = ev => {
      if (pointer?.id !== ev.pointerId || a.board[k] * get('side') <= 0) return
      if (!view.drag && Math.hypot(ev.clientX - pointer.x, ev.clientY - pointer.y) < 6) return
      if (view.selected !== k) {
        const prior = pointer
        select(k)
        pointer = prior
      }
      const r = app.c.getBoundingClientRect()
      view.drag = { from: k, x: ev.clientX - r.left, y: ev.clientY - r.top }
      view.over = locate(ev)
      art.invalidate()
    }
    b.onpointercancel = () => {
      clear()
      sync()
    }
    b.onpointerup = ev => {
      if (pointer?.id !== ev.pointerId) return
      const target = locate(ev)
      const dragging = !!view.drag
      view.drag = null
      view.over = -1
      pointer = null
      if (target >= 0 && (target !== k || !dragging)) choose(target)
      else art.invalidate()
    }
    b.onclick = ev => {
      if (ev.detail === 0) choose(k)
    }
    buttons.push(b)
    board.append(b)
  }
  function retry(version = 0) {
    if (rush) {
      rush.begin()
      return
    }
    open(book.current, { variant: version })
    save()
  }
  function undo() {
    if (rush) return
    if (stage() === 3) {
      retry()
      return
    }
    if (!e.fileUndo()) return
    clear()
    art.stop()
    timer = 0
    moves.pop()
    notes = notes.slice(0, get('ply'))
    view.last = []
    if (get('ply') === 0) alternate = 0
    opening()
    save()
    sync()
  }
  function hint() {
    if (rush) return
    if (stage() === 0) book.slip()
    if (stage() === 3 && alternate) {
      retry(alternate)
      return
    }
    if (!legal()) return
    const best = e.fileClue()
    if (best < 0) return
    const m = decode(best),
      n = get('fileHint')
    clear()
    title = n === 1 ? 'A thought' : n === 2 ? 'The piece' : 'The move'
    brief =
      n === 1
        ? get('ply') === 0
          ? cases[book.current - 1][1]
          : get('fileLeft') === 1
            ? 'Check each flight square before committing to the last move.'
            : 'Leave no answer that can defend against the final check.'
        : n === 2
          ? 'Look at the ' +
            piece[Math.abs(a.board[m.from])].toLowerCase() +
            ' on ' +
            square(m.from) +
            '.'
          : notation(vm, ...compact(m)) +
            ' · ' +
            square(m.from) +
            ' to ' +
            square(m.to) +
            (m.promote ? '. Promote to ' + piece[m.promote].toLowerCase() + '.' : '.')
    if (n === 2) view.mark = m.from
    if (n === 3) view.hint = m
    sync()
  }
  $('caseMap').onclick = () => book.map()
  $('caseGo').onclick = () => {
    if (stage() === 1) reply()
    else if (stage() === 2) undo()
    else if (stage() === 3) book.next()
    else book.map()
  }
  $('caseUndo').onclick = undo
  $('caseHint').onclick = hint
  $('caseSpeed').onclick = () => {
    speed = (speed + 1) % speeds.length
    sync()
  }
  $('caseFlip').onclick = () => {
    view.flip = !view.flip
    clear()
    art.stop()
    sync()
  }
  function resize() {
    const portrait = (app.px < 595 && app.py > app.px * 0.84) || app.py > app.px * 1.03
    const side = Math.min(354, Math.max(229, app.px * 0.282)),
      space = Math.min(48, app.px * 0.041)
    const extent = Math.max(
      124,
      Math.floor(
        Math.min(
          866,
          portrait
            ? Math.min(app.px - 14, app.py - 202)
            : Math.min(app.py - 24, app.px - side - space - 32),
        ),
      ),
    )
    desk.classList.toggle('stackFiles', portrait)
    desk.classList.toggle('closeFiles', app.py < 530)
    desk.style.setProperty('--extent', extent + 'px')
    desk.style.setProperty('--side', side + 'px')
    desk.style.setProperty('--space', space + 'px')
    const b = board.getBoundingClientRect(),
      c = app.c.getBoundingClientRect()
    view.x = b.left - c.left
    view.y = b.top - c.top
    view.size = b.width
    art.stop()
  }
  book.start()
  return {
    update(dt) {
      if (rush && !blocked) {
        rush.tick(dt)
        clockFace()
        if (rush.hold) return
      }
      if (!blocked && !book.shown && stage() === 1 && (timer -= dt * speeds[speed]) <= 0) reply()
    },
    draw(t) {
      art.paint(view)
      art.light(t, view)
    },
    resize,
    reset() {
      retry()
    },
    key(code, ev) {
      if (crown.open || book.shown) return
      if (code === 'Space' && ev.target.closest('button')) {
        ev.target.click()
        return
      }
      if (code === 'KeyH') hint()
      if (code === 'KeyF') $('caseFlip').click()
      if (code === 'KeyU') undo()
      if (code.startsWith('Arrow')) {
        const s =
          view.focus >= 0
            ? view.focus
            : get('filePlayer') === 1
              ? get('whiteKing')
              : get('blackKing')
        const dx = Number(code === 'ArrowRight') - Number(code === 'ArrowLeft'),
          dy = Number(code === 'ArrowUp') - Number(code === 'ArrowDown'),
          sign = view.flip ? -1 : 1
        buttons[
          (((s % 8) + dx * sign + 8) % 8) + 8 * ((Math.floor(s / 8) + dy * sign + 8) % 8)
        ].focus()
      }
    },
    pause(on) {
      blocked = desk.inert = on
      clear()
    },
  }
}
