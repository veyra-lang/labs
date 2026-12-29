import { icon, paintIcon, houseIcon, lemon } from './icons.mjs'
import { recipes } from './recipes.mjs'
const labels = {
  select: 'Move',
  house: 'House',
  path: 'Path',
  river: 'River',
  bridge: 'Bridge',
  flowers: 'Flowers',
  tree: 'Trees',
  erase: 'Erase',
}
const hints = {
  select: 'Drag to orbit · Tap a house to edit',
  house: 'Drag across a clearing to grow a house',
  path: 'Drag to lay a path',
  river: 'Draw a stream from the shore inland',
  bridge: 'Drag from one dry bank to the other',
  flowers: 'Paint a patch of flowers',
  tree: 'Tap to plant · Drag to make a grove',
  erase: 'Tap a building or sweep a brush over the ground',
}
export const styleNames = ['Marina', 'Azzurro', 'Limone', 'Rosato']
export const treeNames = ['Lemon', 'Cypress', 'Olive', 'Planter']
export const keys = Object.keys(labels)
export function timeLabel(hour) {
  const m = Math.round(hour * 60) % 1440
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
}
function button(key, name, image, cls = '', active = false) {
  return (
    '<button data-action="' +
    key +
    '" class="' +
    cls +
    (active ? ' active' : '') +
    '" title="' +
    name +
    '" aria-label="' +
    name +
    '"' +
    (active ? ' aria-pressed="true"' : '') +
    '>' +
    image +
    '</button>'
  )
}
const single = (id, name, shape, cls = '') => button(id, name, icon(shape), 'single ' + cls)
const textButton = (id, name, shape, cls = '') =>
  button(id, name, icon(shape) + '<b>' + name + '</b>', 'textButton ' + cls)
export function topBar(c) {
  const mode = c.mode,
    walk = mode === 'walk',
    photo = mode === 'photo'
  const brand = button(
    'menu',
    'Island menu',
    lemon + '<span>Cala <i>Luma</i></span>' + icon('menu'),
    'brand paper',
  )
  const daylight =
    '<div class="daylight paper"><button data-action="sun" aria-label="' +
    'Cycle sunlight' +
    '">' +
    icon('sun') +
    '</button>' +
    '<input aria-label="' +
    'Time of day' +
    '" id="hours" type="range" min="0" max="23.99" step=".01" value="' +
    c.vm.s.sunHour +
    '">' +
    '<time id="clock">' +
    timeLabel(c.vm.s.sunHour) +
    '</time></div>'
  const end = photo
    ? textButton('return', 'Done', 'check', 'paper')
    : single('photo', 'Photo mode', 'camera', 'paper') +
      (walk
        ? textButton('edit', 'Build', 'edit', 'paper')
        : textButton('walk', 'Walk', 'walk', 'deep'))
  return (
    '<div class="topbar"><div class="topLeft">' +
    brand +
    '</div>' +
    daylight +
    '<div class="topRight">' +
    end +
    '</div></div>'
  )
}
export function editBar(c) {
  const deck = keys
    .map(k =>
      button(
        'tool-' + k,
        labels[k],
        paintIcon(k) + '<span>' + labels[k] + '</span>',
        'tool',
        c.tool === k,
      ),
    )
    .join('')
  return (
    '<div class="hudLeft smalltray paper">' +
    single('undo', 'Undo', 'undo') +
    single('redo', 'Redo', 'redo') +
    '</div>' +
    '<section class="dock paper">' +
    deck +
    '</section><div class="hudRight smalltray paper">' +
    single('out', 'Zoom out', 'minus') +
    single('frame', 'Centre island', 'target', 'frame') +
    single('in', 'Zoom in', 'plus') +
    '</div>' +
    '<div id="floater"></div><div id="manipulators"></div>'
  )
}
export function contextual(c) {
  const sel = c.vm.s.selected,
    chosen = sel >= 0
  if (c.mode !== 'edit') return ''
  const tool = c.tool
  let content = ''
  if (chosen || tool === 'house') {
    const at = chosen ? c.vm.a.house.style[sel] : c.style
    content = styleNames
      .map((name, i) => button('style-' + i, name, houseIcon(i), 'swatch', at === i))
      .join('')
    if (chosen)
      content +=
        '<div class="separate"></div>' +
        single('rotate', 'Rotate house', 'rotate') +
        single('remove', 'Remove house', 'trash', 'danger') +
        single('done', 'Finish editing', 'check', 'accept')
  } else if (tool === 'tree') {
    content = treeNames
      .map((name, i) =>
        button('tree-' + i, name, '<span>' + name + '</span>', 'choice', c.tree === i),
      )
      .join('')
  } else if (['path', 'river', 'flowers', 'erase'].includes(tool)) {
    content =
      '<span class="sizeLabel">' +
      'Size' +
      '</span>' +
      [0, 1, 2]
        .map(n =>
          button(
            'size-' + n,
            String(n + 1),
            '<i style="width:' + (8 + n * 7) + 'px"></i>',
            'size',
            c.radius === n,
          ),
        )
        .join('')
  }
  const tip = chosen ? 'Drag a handle to shape the walls or roof' : hints[tool]
  return (
    (c.showTips ? '<div class="tip">' + tip + '</div>' : '') +
    (content ? '<div class="palette paper">' + content + '</div>' : '')
  )
}
export function handles(c) {
  if (c.mode !== 'edit' || c.vm.s.selected < 0) return ''
  return (
    [
      ['wall', 'drag', 'Wall height'],
      ['roof', 'drag', 'Roof height'],
      ['corner', 'diagonal', 'Footprint'],
      ['move', 'move', 'Move house'],
    ]
      .map(
        ([key, shape, label]) =>
          '<button class="handle ' +
          key +
          '" data-handle="' +
          key +
          '" aria-label="' +
          label +
          '" title="' +
          label +
          '">' +
          icon(shape) +
          '</button>',
      )
      .join('') + '<span id="measure"></span>'
  )
}
export function walkBar(c) {
  return (
    '<div id="quest" class="quest paper"></div><button id="trail" data-action="track">' +
    icon('up') +
    '<span></span></button>' +
    '<div class="walkFoot"><div class="walkGuide paper"><kbd>WASD</kbd> ' +
    'Move' +
    ' <kbd>' +
    'Space' +
    '</kbd> ' +
    'Jump' +
    '</div>' +
    '<div id="stick" aria-label="' +
    'Move' +
    '"><i></i></div><div id="actionSlot"></div>' +
    '<button class="jump paper" data-action="jump" aria-label="' +
    'Jump' +
    '">' +
    icon('jump') +
    '</button></div>'
  )
}
export function updateWalk(c) {
  const { api: e, s } = c.vm
  const label = s.lit
    ? 'The harbour is glowing'
    : s.blocked
      ? 'Build a bridge to the lighthouse'
      : s.greet > 0
        ? 'Prrrr…'
        : s.mission === 1
          ? 'Follow Zest to the lighthouse'
          : 'Meet Zest, the harbour cat'
  const box = document.getElementById('quest')
  if (box.textContent !== label) box.textContent = label
  const slot = document.getElementById('actionSlot'),
    action = e.actionNear()
  const state = action && !s.greet && !s.Bell ? action : 0
  if (slot.dataset.current !== String(state)) {
    slot.dataset.current = String(state)
    const text = state === 1 ? 'Pet Zest' : 'Light the beacon'
    slot.innerHTML = state
      ? button(
          'interact',
          text,
          icon(state === 1 ? 'pet' : 'bell') + '<b>' + text + '</b><kbd>E</kbd>',
          'action gold',
        )
      : ''
  }
  const trace = document.getElementById('trail')
  const x = s.mission === 1 && s.nextPoint === 0 ? 9.18 : s.catX,
    z = s.mission === 1 && s.nextPoint === 0 ? 4.1 : s.catZ
  const dx = x - s.playerX,
    dz = z - s.playerZ
  const distance = Math.hypot(dx, dz)
  trace.hidden = distance < 1.6 || !!s.lit
  if (!trace.hidden) {
    const phi = Math.atan2(dx, -dz) + c.view.playerView.yaw
    trace.firstElementChild.style.transform = 'rotate(' + phi + 'rad)'
    const text = Math.ceil(distance) + ' m'
    if (trace.lastElementChild.textContent !== text) trace.lastElementChild.textContent = text
  }
}
export function photoBar(c) {
  return (
    '<div class="cameraGuide"></div><div class="photoTools paper">' +
    single('bookmarks', 'Saved views', 'save') +
    single('bookmark', 'Save this view', 'plus') +
    button('capture', 'Save PNG', '<i></i>', 'capture') +
    single('link', 'Copy a link including the island and camera', 'link') +
    single('frame', 'Centre island', 'target') +
    '</div>' +
    '<div class="coordinates paper"><output id="metrics"></output><label>' +
    'Focus' +
    ' <input id="focus" type="range" min="0" max="1.5" step=".05" value="' +
    c.view.cameraState.lens +
    '"></label></div>'
  )
}
export function panel(c, kind) {
  let title = '',
    content = ''
  if (kind === 'menu') {
    title = 'Cala Luma'
    content =
      '<div class="menuButtons">' +
      textButton('guide', 'Controls', 'move') +
      textButton('recipes', 'Build with Veyra', 'edit') +
      textButton('link', 'Copy island link', 'link') +
      textButton('bookmarks', 'Saved views', 'save') +
      textButton('tips', c.showTips ? 'Hide tips' : 'Show tips', 'check') +
      textButton('resetAsk', 'Restore the village', 'restart', 'danger') +
      textButton('emptyAsk', 'Start on bare land', 'trash', 'danger') +
      '</div><p>' +
      'Changes stay in this browser. Share a link to send a copy.' +
      '</p>'
  } else if (kind === 'recipes') {
    title = 'Build with Veyra'
    const names = {
      terrace: 'Sunset terrace',
      canal: 'A third bridge',
      garden: 'Lemon garden',
    }
    content =
      '<p>' +
      'Each example starts from the original village. Undo restores your island.' +
      '</p>' +
      recipes
        .map(
          ({ id }) =>
            '<details class="recipe"' +
            (id === 'terrace' ? ' open' : '') +
            '><summary>' +
            names[id] +
            '</summary><pre id="source-' +
            id +
            '"></pre>' +
            textButton('recipe-' + id, 'Apply', 'check', 'deep') +
            '</details>',
        )
        .join('')
  } else if (kind === 'guide') {
    title = 'Island guide'
    content =
      '<p>' +
      'Pick House and drag a rectangle on open land. Tap an existing home to move it, resize it, raise the roof or paint it.' +
      '</p>' +
      '<p>' +
      'Paint a river, then drag a bridge between dry banks. Switch to Walk to meet the cat by the pier. Press E or tap the action.' +
      '</p>' +
      '<p>' +
      'Drag in Move to orbit. Hold Shift to pan. A wheel or two fingers zoom, two fingers also pan. In Walk, drag to look. In Photo, save the shot or share its exact view.' +
      '</p>'
  } else if (kind === 'bookmarks') {
    title = 'Saved views'
    content =
      '<div class="bookList">' +
      c.saved
        .map(
          (b, i) =>
            '<div class="bookmark">' +
            button(
              'visit-' + i,
              'Open view',
              '<img src="' + b.thumbnail + '" alt=""><b>' + timeLabel(b.pose.hour) + '</b>',
              'viewLink',
            ) +
            single('forget-' + i, 'Delete view', 'close') +
            '</div>',
        )
        .join('') +
      '</div>'
    if (!c.saved.length) content = '<p>' + 'Tap + in Photo mode to save a view here.' + '</p>'
    content += textButton('bookmark', 'Save current view', 'plus', 'deep')
  } else if (kind === 'link') {
    title = 'Share a copy'
    content =
      '<p>' +
      'Copy this link to reopen the same island, sunlight and view.' +
      '</p><textarea id="copyText" readonly></textarea>'
  } else {
    title = kind === 'resetAsk' ? 'Restore the village?' : 'Clear the island?'
    content =
      '<p>' +
      'You can undo this edit. Your saved views stay here.' +
      '</p><div class="menuButtons">' +
      textButton(kind === 'resetAsk' ? 'reset' : 'empty', 'Continue', 'check', 'deep') +
      textButton('close', 'Cancel', 'close') +
      '</div>'
  }
  return (
    '<div class="shade"><section class="panel paper" role="dialog" aria-modal="true" aria-labelledby="modalHeading"><header><h2 id="modalHeading">' +
    title +
    '</h2>' +
    single('close', 'Close', 'close') +
    '</header><div class="panelBody">' +
    content +
    '</div></section></div>'
  )
}
