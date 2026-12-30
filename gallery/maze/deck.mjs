import { pad } from '../paint.mjs'

export function roomCode(i, width) {
  return String.fromCharCode(65 + (i % width)) + pad(Math.floor(i / width) + 1)
}

export const panel = `
  <dialog id="spliceDeck" aria-labelledby="cutTitle" aria-describedby="cutBody">
    <div class="tapeSleeve">
      <div class="tapeStock">
        <b id="cutLabel"></b>
        <span id="cutCounter"></span>
      </div>
      <div class="oxide" aria-hidden="true">
        <div class="window">
          <i class="hub"></i>
          <div class="strip"></div>
          <i class="hub"></i>
        </div>
      </div>
      <i class="screw"></i><i class="screw"></i>
    </div>
    <div class="editor">
      <h2 id="cutTitle"></h2>
      <p id="cutBody"></p>
      <div id="cutOptions">
        <button id="cutA" type="button"><b></b><small></small></button>
        <button id="cutB" type="button"><b></b><small></small></button>
      </div>
    </div>
  </dialog>
`

// A splice has two outcomes, both announced before the user commits.
// Closing the introduction never changes an existing run.
export function editDesk(app, changeSide, join) {
  const { get, e, $, keys } = app
  const desk = $('spliceDeck')
  const transcript = [
    '',
    '“The lift came down empty.”',
    '“I stopped. The footsteps didn’t.”',
    '“That’s my voice on both tracks.”',
  ]
  function set(key, text) {
    $(key).textContent = text
  }
  function button(key, title, caption, action) {
    const node = $(key)
    node.querySelector('b').textContent = title
    node.querySelector('small').textContent = caption
    node.onclick = () => {
      if (!desk.open) return
      desk.close()
      keys.clear()
      action()
    }
  }
  function enter() {
    keys.clear()
    desk.showModal()
    $('cutA').focus({ preventScroll: true })
  }
  function intro() {
    if (desk.open) return
    const toB = !get('sideB')
    const label = 'Side ' + (toB ? 'B' : 'A')
    set('cutLabel', toB ? 'Erase head' : 'Backstage')
    set('cutCounter', 'FLOOR ' + pad(get('floorCode'), 4))
    set('cutTitle', toB ? 'Play Side B' : 'Return to Side A')
    set(
      'cutBody',
      toB
        ? 'Take three tapes. After each one, hold a door, gain steps or store a rewind. On the way back the rooms behind you disappear. Only steps spend tape.'
        : 'Find three tapes and reach the lift at your own pace. Your chalk survives each change of floor.',
    )
    button(
      'cutA',
      'Start ' + label,
      get('steps') && !get('won')
        ? 'Restart this floor and clear its marks.'
        : 'Play floor ' + pad(get('floorCode'), 4) + ' from the lift.',
      () => changeSide(toB),
    )
    button('cutB', 'Stay here', 'Keep the current take.', () => {})
    enter()
  }
  function choose() {
    const final = get('found') === 3
    const saved = get('shorter')
    const file = get('archive') - 1
    const goal = file >= 0 ? app.a.requiredDoors[file] : 0
    const owed = Math.max(0, goal - get('heldDoors'))
    const master = file >= 0 && app.a.masterJob[file]
    const steps = get('remaining')
    const code = i => roomCode(i, get('size'))
    set('cutLabel', 'Erase head')
    set('cutCounter', 'CUT 0' + get('found') + ' / 03')
    set('cutTitle', transcript[get('found')])
    set(
      'cutBody',
      final
        ? 'Return to the lift. Rooms vanish ' +
            e.eraseGap() +
            ' steps behind you. ' +
            (master ? 'Take the gold master before leaving.' : 'The gold master is optional.')
        : get('found') === 1
          ? 'Each tape moves the walls. On the final run you can rewind to a fork and try the other way.'
          : saved
            ? 'Green tape will hold the old door open through the next shift.'
            : 'The old doors would take longer. Extend the tape or keep a rewind.',
    )
    if (owed > 0)
      set(
        'cutBody',
        $('cutBody').textContent + ' Hold ' + owed + ' more ' + (owed === 1 ? 'door.' : 'doors.'),
      )
    const caption = final
      ? steps + e.margin() + get('reserve') + ' steps of tape. ' + steps + ' to the lift.'
      : 'Undo a wrong turn on the way back.'
    if (saved) {
      button(
        'cutA',
        'Hold ' + code(get('spliceRoom')) + ' ↔ ' + code(e.spliceEnd()),
        (final ? 'Lift' : 'Next tape') +
          ' in ' +
          (steps - saved) +
          ' steps instead of ' +
          steps +
          '.',
        () => join(0),
      )
    } else {
      button(
        'cutA',
        'Add two steps',
        final
          ? steps + e.margin() + 2 + get('reserve') + ' steps of tape. ' + steps + ' to the lift.'
          : 'More time to reach the lift after tape three.',
        () => join(0),
      )
    }
    button('cutB', 'Keep a rewind · ' + get('spools') + ' → ' + (get('spools') + 1), caption, () =>
      join(1),
    )
    enter()
  }
  desk.oncancel = ev => {
    if (get('cutting')) ev.preventDefault()
  }
  return { desk, intro, choose }
}

// Scores are local, finite, and scoped to one layout and escape type.
// A private browsing context can refuse access. Play never depends on it.
export function personalBest(get) {
  const key =
    'backstage.side-b.1.' +
    get('size') +
    '.' +
    get('floorCode') +
    '.' +
    (get('goldAt') >= 0 ? 'master' : 'lift')
  const steps = get('steps')
  try {
    const old = Number(localStorage.getItem(key))
    const best = Number.isSafeInteger(old) && old > 0 ? Math.min(old, steps) : steps
    if (best !== old) localStorage.setItem(key, String(best))
    return best
  } catch {
    return null
  }
}
