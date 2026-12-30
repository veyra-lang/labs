import { demolition } from './demolition.mjs'
import { cloudOrchard } from './orchard.mjs'
import { skyfall } from './skyfall.mjs'
import { runMode } from '../run.mjs'
import { windRoads } from './wind-roads.mjs'
import { voyageKey } from './voyage-log.mjs'
import { buildScene, colors } from './scene.mjs'
import { archive, restore, BrushLog } from './session.mjs'
import { clamp, shape, line, circle, download, tau, txt, rect } from '../paint.mjs'

const STORAGE = 'skyloam.1.'
const tools = [11, 9, 10, 12, 14, 4, 3, 1]
const items = [
  'Air',
  'Turf',
  'Clay',
  'Basalt',
  'Timber',
  'Needles',
  'Autumn leaves',
  'Copper',
  'Crystal',
  'Deck',
  'Masonry',
  'Conduit',
  'Turbine',
  'Beacon',
  'Lantern',
  'Roof tile',
  'Plaster',
  'Sand',
  'Flowers',
  'Socket',
  'Leaves',
  'Sapling',
  'Blue tile',
  'Chalk',
  'Amber',
  'Root',
]
const recipes = [
  [9, 8, [[4, 1]]],
  [11, 6, [[7, 1]]],
  [
    12,
    1,
    [
      [4, 2],
      [3, 2],
      [7, 1],
    ],
  ],
  [
    14,
    3,
    [
      [8, 1],
      [4, 1],
    ],
  ],
  [
    -1,
    1,
    [
      [3, 3],
      [7, 1],
    ],
  ],
  [
    -2,
    1,
    [
      [8, 2],
      [7, 2],
    ],
  ],
  [
    -3,
    1,
    [
      [8, 1],
      [4, 2],
      [20, 3],
    ],
  ],
  [10, 6, [[3, 2]]],
  [21, 1, [[20, 2]]],
  [15, 4, [[2, 2]]],
]
function shade(hex, k) {
  const x = parseInt(hex.slice(1), 16)
  return 'rgb(' + [16, 8, 0].map(n => Math.min(255, (((x >> n) & 255) * k) | 0)).join(',') + ')'
}
function blockIcon(id) {
  const c = document.createElement('canvas')
  c.width = c.height = 96
  const g = c.getContext('2d'),
    base = colors[id]
  shape(
    g,
    [
      [6, 24],
      [48, 4],
      [90, 24],
      [48, 45],
    ],
    shade(base, 1.3),
  )
  shape(
    g,
    [
      [6, 24],
      [48, 45],
      [48, 92],
      [6, 70],
    ],
    shade(base, 0.94),
  )
  shape(
    g,
    [
      [90, 24],
      [48, 45],
      [48, 92],
      [90, 70],
    ],
    shade(base, 0.64),
  )
  if ([11, 12, 14, 9, 10].includes(id)) {
    for (let i = 0; i < 2; i++)
      line(
        g,
        [
          [9, 36 + i * 15],
          [48, 55 + i * 15],
          [87, 36 + i * 15],
        ],
        shade(base, 0.48),
        3.1,
      )
  }
  if (id === 11 || id === 14) {
    line(
      g,
      [
        [11, 24],
        [48, 43],
        [85, 24],
      ],
      '#ffda5e',
      5,
    )
    line(
      g,
      [
        [25, 12],
        [68, 34],
      ],
      '#fff9cd',
      5,
    )
    line(
      g,
      [
        [26, 33],
        [67, 13],
      ],
      '#fbe5a6',
      5,
    )
  }
  if (id === 12) {
    circle(g, 47, 45, 28, '#553c2a')
    for (let i = 0; i < 4; i++) {
      const a = (i * tau) / 4 + 0.48
      line(
        g,
        [
          [47, 45],
          [47 + 23 * Math.cos(a), 45 + 23 * Math.sin(a)],
        ],
        '#fff4c2',
        10,
      )
    }
    circle(g, 47, 45, 6, '#ed803c')
  }
  if (id === 7 || id === 8)
    for (let i = 0; i < 3; i++)
      rect(g, 17 + i * 8, 46 + i * 10, 8, 9, id === 7 ? '#ffc271' : '#afffff')
  return c
}

export default function make(app) {
  document.body.classList.add('isles')
  const { a, e, get, keys, vm, $, c } = app
  const view = buildScene(app),
    world = view.world,
    log = new BrushLog(vm)
  const touch = matchMedia('(pointer:coarse)').matches || innerWidth < 700
  const capture = new URLSearchParams(location.search).has('capture')
  const msg = app.say
  const root = app.extra
  let mode = 'title',
    slots = [...tools],
    chosen = 0,
    seed = 902,
    storage = '',
    fresh = false,
    progress = 0,
    saveClock = 0,
    lastText = ''
  let pointer = null,
    joy = null,
    locked = false,
    cut = false,
    pressJump = false,
    lower = false,
    repeat = 0,
    savedAt = 0,
    seenWin = false
  $('pause').hidden = true
  root.innerHTML = `
    <div class="chapter" id="chapter">
      <h1>Skyloam</h1>
      <p>Bend the wind around the cliffs. Ride it to three islands and bring their gardens back to life.</p>
      <div class="chap-line"></div>
      <button id="fallingIsles">Falling isles</button>
      <button id="seedAtlas">Seed Atlas · 50 flights</button>
      <button id="windRoad">Wind Roads</button>
      <button id="cloudOrchard">Cloud Orchard</button>
      <button id="continueGame">Continue</button>
      <button id="adventure">Expedition</button>
      <button id="shatter">Shatter world</button>
      <button id="creative">Free build</button>
      <form id="world-settings"><label for="key">World seed</label><input id="key" type="number" min="1" max="9999999" value="902"></form>
      <button class="fine" id="import">Open saved world</button>
      <input id="file" type="file" hidden accept=".skyloam,.json">
    </div>
    <div class="hud-isle" id="hud-isle" hidden>
      <div class="mission"><b id="objective"></b><span id="tip"></span><button id="tipGuide">Field notes</button></div>
      <div id="bearing"></div>
      <div id="isle-actions"><button id="book">Pack <kbd>E</kbd></button><button id="map">Map <kbd>M</kbd></button><button id="buildBlast" hidden>Blast <kbd>G</kbd></button><button id="stow">Menu</button></div>
      <div class="aim"></div><div id="progress-isle"></div><div id="mark"></div>
      <div id="joystick" hidden><span></span></div><div id="holding"></div><div id="pocket"></div><div id="energy"><b></b></div>
      <div id="keyline"></div>
      <div id="touch-isle">
        <button id="jump">Jump</button><button id="lower">↓</button>
        <button id="dig">Mine</button><button id="place">Place</button>
        <button id="walkway">Bridge</button>
      </div>
    </div>
    <div id="journal" class="journal" hidden><div class="paper" id="paper"></div></div>`
  const voyage = windRoads(app, view, change, title)
  const blast = demolition(app, view, colors, log, change, title)
  $('shatter').onclick = () => {
    const key = clamp(Math.trunc(Number($('key').value)) || 902, 1, 9999999)
    if (get('worldSeed') !== key || storage || get('voyage')) {
      e.init(key, false)
      view.redraw(true)
    }
    storage = ''
    blast.open(false)
  }
  $('buildBlast').onclick = () => blast.open(true)
  $('world-settings').onsubmit = event => event.preventDefault()
  $('windRoad').onclick = () => {
    storage = ''
    voyage.open(clamp(Math.trunc(Number($('key').value)) || 902, 1, 9999999))
  }
  function inputOff() {
    $('joystick').hidden = true
    cut = pressJump = lower = false
    pointer = joy = null
    keys.clear()
    repeat = 0
    e.mining.value = 0
    e.focus.value = -1
  }
  function change(next) {
    const was = mode
    mode = next
    view.display.pause()
    if (next !== 'live') $('message').hidden = true
    document.body.dataset.view = next
    inputOff()
    $('chapter').hidden = mode !== 'title'
    $('hud-isle').hidden = mode !== 'live'
    $('journal').hidden = ['live', 'title', 'voyage', 'blast', 'orchard', 'fall'].includes(mode)
    $('buildBlast').hidden = mode !== 'live' || !get('creative')
    if (mode !== 'live' && document.pointerLockElement === c) document.exitPointerLock()
    if (mode === 'live') {
      document.activeElement?.blur()
      if (was !== 'live') refreshPocket()
      if (!touch && !capture && navigator.userActivation?.isActive) {
        try {
          c.requestPointerLock()?.catch(() => {})
        } catch {}
      }
    }
  }
  document.addEventListener('pointerlockchange', () => {
    const old = locked
    locked = document.pointerLockElement === c
    if (old && !locked && mode === 'live' && performance.now() - savedAt > 150) menu()
  })
  document.addEventListener('mousemove', ev => {
    if (mode === 'live' && locked) look(ev.movementX, ev.movementY)
  })
  function look(dx, dy) {
    if (Math.abs(dx) + Math.abs(dy) > 0) fresh = false
    e.yaw.value = (e.yaw.value + dx * 0.0034) % tau
    e.pitch.value = clamp(e.pitch.value - dy * 0.0034, -1.535, 1.535)
  }
  function local(slot) {
    try {
      return localStorage.getItem(STORAGE + slot)
    } catch {
      return null
    }
  }
  function store(silent = true) {
    if (mode === 'title' || !storage || mode === 'voyage' || mode === 'blast') return false
    try {
      const data = archive(vm, world)
      localStorage.setItem(STORAGE + storage, data)
      localStorage.setItem(STORAGE + 'last', storage)
      if (!silent) msg('World saved on this device.')
      saveClock = 0
      return true
    } catch {
      if (!silent) msg('Storage full. Export a save file instead.')
    }
  }
  function title() {
    change('title')
    $('continueGame').hidden = !local(local('last'))
  }
  function open(modeKey, data) {
    try {
      if (data) {
        restore(vm, data)
        seed = get('worldSeed')
      } else {
        seed = clamp(Math.trunc(Number($('key').value)) || 902, 1, 9999999)
        e.init(seed, modeKey === 'free')
      }
      storage = get('creative') ? 'free' : 'expedition'
      slots = [...tools]
      chosen = 0
      log.clear()
      seenWin = get('awake') === 3
      progress = saveClock = 0
      fresh = !data
      view.redraw(true)
      change('live')
    } catch (err) {
      msg('Could not load this save.' + ' ' + err.message)
    }
  }
  function start(slot) {
    const previous = local(slot)
    if (previous) {
      page(
        () => [
          'Saved world',
          `<p>This mode has a save. Starting over replaces it.</p>
        <button id="resumeOld">Continue</button>
        <button id="startOver">Start over</button>
        <button id="cancelSave">Back</button>`,
        ],
        true,
        'confirm',
      )
      $('resumeOld').onclick = () => open(slot, previous)
      $('startOver').onclick = () => open(slot)
      $('cancelSave').onclick = title
    } else open(slot)
  }
  $('continueGame').onclick = () => {
    const slot = local('last')
    open(slot, local(slot))
  }
  $('adventure').onclick = () => start('expedition')
  $('creative').onclick = () => start('free')
  $('import').onclick = () => $('file').click()
  $('file').onchange = async () => {
    const file = $('file').files[0]
    $('file').value = ''
    if (!file) return
    if (file.size > 3800000) return msg('File too large')
    const text = await file.text()
    try {
      const data = JSON.parse(text)
      if (data?.format === voyageKey) {
        if (localStorage.getItem(voyageKey) && !confirm('Replace the flight save?')) return
        storage = ''
        voyage.start(1, text)
        return
      }
      const mode = data?.values?.creative ? 'free' : 'expedition'
      if (local(mode) && !confirm('Replace the save for this mode?')) return
      open(mode, text)
    } catch {
      msg('Expected a .skyloam file')
    }
  }
  function page(render, dark, kind) {
    if (mode !== kind) change(kind)
    const book = $('paper')
    book.className = 'paper' + (dark ? ' pages' : '')
    const [heading, body] = render()
    const html = kind === 'map' && !touch ? body.replace('use Bridge', 'press Q') : body
    book.innerHTML = `<div class="paper-top"><h2>${heading}</h2></div>${html}`

    if (kind !== 'confirm') {
      const close = document.createElement('button')
      close.id = 'exitBook'
      close.textContent = '×'
      close.setAttribute('aria-label', 'Close')
      close.onclick = () => change('live')
      book.appendChild(close)
    }
  }
  function menu() {
    page(
      () => [
        'Camp',
        `<p>World ${get('worldSeed')} · ${get('creative') ? 'Free build' : 'Expedition'} · ${Math.floor(get('travel'))} m</p>
      <button id="continue">Resume</button>
      <button id="save">Save here</button>
      <button id="export">Export world</button>
      <button id="guide">Map and controls</button>
      <button id="backHome">Return to camp</button>
      <button id="leave">Save and exit</button>`,
      ],
      true,
      'menu',
    )
    $('continue').onclick = () => change('live')
    $('save').onclick = () => store(false)
    $('export').onclick = () =>
      download(archive(vm, world), 'skyloam-' + get('worldSeed') + '.skyloam', 'application/json')
    $('guide').onclick = map
    $('backHome').onclick = () => {
      e.home()
      change('live')
    }
    $('leave').onclick = () => {
      if (store()) title()
      else msg('Could not save. Export the world first.')
    }
  }
  function toggle() {
    if (mode === 'live') menu()
    else if (mode === 'confirm') title()
    else if (mode !== 'title') change('live')
  }
  function select(index) {
    chosen = (index + slots.length) % slots.length
    refreshPocket()
  }
  function blockTile(id, inBar = false, j = 0) {
    const b = document.createElement('button')
    b.className = 'tile' + ((inBar ? chosen === j : slots[chosen] === id) ? ' current' : '')
    b.title = items[id]
    b.setAttribute('aria-label', items[id])
    b.append(blockIcon(id))
    if (inBar) {
      const s = document.createElement('small')
      s.textContent = j + 1
      b.append(s)
    }
    const count = document.createElement('em')
    count.textContent = get('creative') ? '∞' : a.bag[id]
    b.append(count)
    b.onclick = () => {
      if (inBar) select(j)
      else {
        const pos = slots.indexOf(id)
        if (pos < 0) slots[chosen] = id
        else chosen = pos
        change('live')
      }
    }
    return b
  }
  function refreshPocket() {
    $('pocket').replaceChildren(...slots.map((id, j) => blockTile(id, true, j)))
    $('holding').textContent =
      items[slots[chosen]] + (get('brush') ? ' · ' + (2 * get('brush') + 1) + '³' : '')
    $('lower').hidden = !get('creative')
    $('keyline').textContent = get('creative')
      ? 'WASD move    ·    Space / Shift altitude    ·    V brush    ·    Z / X undo / redo    ·    T day or night'
      : 'WASD move    ·    Space jump    ·    Hold left to mine    ·    Right to place    ·    Q bridge    ·    Shift edge guard    ·    R home'
  }
  function pack() {
    const free = !!get('creative')
    page(
      () => [
        'Pack',
        `
      <div class="col-book">
        <div>
          <h3>Materials</h3>
          <div class="stock" id="stock"></div>
          <p>Select a material to equip it.</p>
          <p id="inspect">${items[slots[chosen]]}</p>
          <p>Pickaxe · ${['I', 'II', 'III'][get('pickLevel') - 1]}   ${get('glider') ? ' / Glider' : ''}</p>
        </div>
        <div>
          <h3>${free ? 'Free build' : 'Recipes'}</h3>
          <div id="recipes"></div>
        </div>
      </div>`,
      ],
      false,
      'pack',
    )
    for (let id = 1; id < items.length; id++) {
      if (
        id === 13 ||
        id === 19 ||
        (free && id === 21) ||
        (!free && !a.bag[id] && !tools.includes(id))
      )
        continue
      const tile = blockTile(id)
      tile.onmouseenter = () => ($('inspect').textContent = items[id])
      $('stock').append(tile)
    }
    if (free) {
      $('recipes').innerHTML =
        `<p>Unlimited stock. F toggles flight. Space ascends, Shift descends. V switches brush size. Z undoes a stroke and X reapplies it.</p>`
      for (const [text, fn] of [
        ['Change brush', radius],
        ['Toggle flight', flight],
        ['Day or night', day],
        ['Undo', () => undo(true)],
        ['Redo', () => undo(false)],
      ]) {
        const b = document.createElement('button')
        b.className = 'recipe'
        b.textContent = text
        b.onclick = () => {
          fn()
          change('live')
        }
        $('recipes').append(b)
      }
      return
    }
    const names = ['Pickaxe II', 'Pickaxe III', 'Glider']
    recipes.forEach(([id, count, costs], i) => {
      const b = document.createElement('button')
      b.className = 'recipe'
      b.id = 'recipe-' + i
      const label = id > 0 ? items[id] + ' × ' + count : names[-id - 1]
      const done =
        (i === 4 && get('pickLevel') >= 2) ||
        (i === 5 && get('pickLevel') === 3) ||
        (i === 6 && get('glider'))
      b.disabled =
        !!done || costs.some(([k, v]) => a.bag[k] < v) || (i === 5 && get('pickLevel') !== 2)
      const materials = costs.map(([k, v]) => items[k] + ' ' + a.bag[k] + '/' + v).join(' · ')
      b.innerHTML = `<div><b>${label}</b><span>${materials}${i === 5 && get('pickLevel') < 2 ? ' · ' + names[0] : ''}</span></div><em>${done ? '✓' : b.disabled ? '' : 'Craft'}</em>`
      b.onclick = () => {
        if (e.craft(i)) {
          pack()
          refreshPocket()
          msg('Made · ' + label)
        }
      }
      $('recipes').append(b)
    })
  }
  function map() {
    page(
      () => [
        'Field notes',
        `
    <div class="col-book">
      <div><canvas class="map" id="arch" width="640" height="640"></canvas><p>The triangle marks your position. Circles mark beacons.</p>
        <p>Placed ${get('built')} · Mined ${get('harvested')} · Crafts ${get('recipes')}</p></div>
      <div>
        <h3>Relight three beacons</h3>
        <p>1. Place a conduit in the gap between the mill and the home beacon. Turbines need clear sky above the base.</p>
        <p>2. Mine trees and rock outcrops for timber, basalt, copper and crystals. Craft decking, a turbine and seven conduits per island.</p>
        <p>3. Head north and east. Face the island at the edge and use Bridge to lay up to seven deck blocks. Walk forward and repeat.</p>
        <p>4. Put the turbine on the amber marker. Follow the gold sockets to the beacon. Connections run through touching faces.</p>
        <h3>Exploration</h3>
        <p>${touch ? 'Drag on the left to walk. Swipe on the right to look. Use the buttons to jump, bridge, mine and place blocks.' : 'Look with the mouse or drag. WASD walks. Ctrl runs. Space jumps. Shift stops at ledges. E opens your pack. Q builds a bridge. R returns home.'}</p>
        <p>Hold jump in the air with a glider. Wind recharges on land. Saplings grow when you step away. Falling returns you home with your gear.</p>
      </div>
    </div>`,
      ],
      false,
      'map',
    )
    const g = $('arch').getContext('2d')
    rect(g, 0, 0, 640, 640, '#78a6a4')
    for (let x = 0; x < 160; x++)
      for (let z = 0; z < 160; z++) {
        const y = world.top(x, z)
        if (y >= 0) rect(g, x * 4, z * 4, 4, 4, colors[world.get(x, y, z)])
      }
    for (let i = 0; i < get('machines'); i++)
      if (a['machine.kind'][i] === 13) {
        const x = a['machine.x'][i] * 4 + 2,
          z = a['machine.z'][i] * 4 + 2
        circle(g, x, z, 13, a.energized[a['machine.cell'][i]] ? '#59ffee' : '#edaa39', '#273832', 4)
      }
    g.save()
    g.translate(get('px') * 4, get('pz') * 4)
    g.rotate(get('yaw'))
    shape(
      g,
      [
        [0, -18],
        [11, 11],
        [0, 6],
        [-11, 11],
      ],
      '#fbfff1',
      '#213e38',
      3,
    )
    g.restore()
  }
  function radius() {
    if (get('creative')) {
      e.brush.value = (get('brush') + 1) % 3
      refreshPocket()
    }
  }
  function day() {
    if (get('creative')) e.daylight.value = get('daylight') > 0.5 ? 0.17 : 0.72
  }
  function flight() {
    if (get('creative')) {
      e.canFly.value = +!get('canFly')
      e.vy.value = 0
      msg(get('canFly') ? 'Flying' : 'Walking')
    }
  }
  function undo(back) {
    if (!get('creative')) return
    msg(
      log.apply(back)
        ? back
          ? 'Stroke undone'
          : 'Redone'
        : 'No available stroke. Check that you are clear of the edited cells.',
    )
  }
  function bridge() {
    if (get('creative')) {
      log.clear()
    }
    const n = e.bridge()
    msg(
      n > 0
        ? 'Deck +' + n
        : n < 0
          ? 'Stand on solid ground.'
          : !a.bag[9] && !get('creative')
            ? 'Craft decking in your pack.'
            : 'Move to the edge and face the gap.',
    )
    refreshPocket()
  }
  const reasons = [
    '',
    'Occupied or protected.',
    'Too far away.',
    'Move clear of the block.',
    'Out of stock. Open your pack.',
    'Needs a solid base and open sky.',
    'Build the turbine farther from the beacon.',
    'Plant on grass or clay.',
  ]
  function action(dig, dt = 0) {
    fresh = false
    const target = e.aim()
    if (!target) {
      if (!dig) msg('Aim at a nearby block face.')
      e.mining.value = 0
      return
    }
    const x = get('Land_hitX'),
      y = get('Land_hitY'),
      z = get('Land_hitZ'),
      id = slots[chosen]
    if (get('creative')) {
      if (repeat > 0 && dig) return
      const r = get('brush'),
        shift = dig ? 0 : r + 1
      const n = e.stamp(
        x + get('Land_nx') * shift,
        y + get('Land_ny') * shift,
        z + get('Land_nz') * shift,
        r,
        dig ? 0 : id,
      )
      log.save(n)
      repeat = 0.14
    } else if (dig) {
      const drop = e.mine(x, y, z, dt)
      if (drop < 0) {
        cut = false
        msg('Beacon hardware is protected.')
      }
      if (drop > 0) {
        msg('+ ' + (drop === 7 ? 2 : 1) + '  ' + items[drop], 870)
        refreshPocket()
      }
    } else {
      const result = e.place(x + get('Land_nx'), y + get('Land_ny'), z + get('Land_nz'), id)
      if (result < 0) msg(reasons[-result])
      else refreshPocket()
    }
  }
  function hud() {
    const aim = e.aim(),
      n = get('awake')
    const text = aim ? items[aim] : ''
    if (lastText !== text) {
      $('mark').textContent = lastText = text
    }
    $('progress-isle').style.background =
      `conic-gradient(#ffce60 ${get('mining') * 360}deg,transparent 0deg)`
    $('energy').firstChild.style.width = 100 * get('wind') + '%'
    const isFree = !!get('creative')
    $('objective').textContent = isFree ? 'Free build' : 'Beacons lit  ' + n + ' / 3'
    const hint = isFree
      ? get('canFly')
        ? 'Flying · F to land'
        : 'F to fly'
      : get('buried') > 0
        ? 'Clear the sky over the turbine.'
        : n === 0
          ? 'Place a conduit in the gap ahead.'
          : n < 3
            ? 'Craft a turbine. Bridge to the next island.'
            : 'All beacons lit. Build wherever the wind takes you.'
    $('tip').textContent = touch && isFree ? 'Open the pack to choose a block or fly.' : hint
    const bearing = (get('yaw') / tau) * 8 + 8
    $('bearing').textContent = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(bearing) % 8]
    const sub = document.createElement('small')
    sub.textContent = [get('px'), get('py'), get('pz')].map(v => Math.floor(v)).join('  ·  ')
    $('bearing').append(sub)
  }
  function update(dt) {
    if (view.renderer.lost) return
    if (mode === 'blast') return blast.update(dt)
    if (mode === 'voyage') return voyage.update(dt)
    if (mode !== 'live') return
    if (keys.size || joy || pressJump) fresh = false
    const k = (a, b) => +(keys.has(a) || keys.has(b))
    progress += dt
    while (progress >= 1 / 120) {
      const dx = clamp(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + (joy?.dx || 0), -1, 1)
      const dz = clamp(k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + (joy?.dy || 0), -1, 1)
      e.move(
        dx,
        dz,
        keys.has('Space') || pressJump,
        k('ControlLeft', 'ControlRight'),
        k('ShiftLeft', 'ShiftRight') || lower,
      )
      progress -= 1 / 120
    }
    repeat = Math.max(0, repeat - dt)
    if (cut) action(true, dt)
    else {
      e.mining.value = 0
      e.focus.value = -1
    }
    const event = get('notice')
    if (event) {
      e.notice.value = 0
      if (event === 3 && !seenWin && !get('creative')) {
        seenWin = true
        store()
        page(
          () => [
            'The wind returns',
            `<p>All three beacons shine above the clouds.</p>
          <p>${Math.floor(get('travel'))} m · ${get('built')} blocks placed · ${get('recipes')} crafts</p>
          <button id="stay">Keep building</button>`,
          ],
          true,
          'win',
        )
        $('stay').onclick = () => change('live')
      } else
        msg(
          event === 4
            ? 'The wind brought you home. Your pack is safe.'
            : event === 2
              ? 'Connection lost.'
              : 'Beacon lit!',
        )
    }
    saveClock += dt
    if (saveClock > 18) store()
    hud()
  }
  $('book').onclick = pack
  $('map').onclick = map
  $('tipGuide').onclick = map
  $('stow').onclick = menu
  $('walkway').onclick = bridge
  $('place').onclick = () => action(false)
  for (const [id, f] of [
    ['dig', v => (cut = v)],
    ['jump', v => (pressJump = v)],
    ['lower', v => (lower = v)],
  ]) {
    const b = $(id)
    b.onpointerdown = ev => {
      b.setPointerCapture(ev.pointerId)
      f(true)
    }
    b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => f(false)
  }
  function key(k, ev) {
    if (mode === 'blast') return blast.key(k, ev)
    if (mode === 'voyage') return voyage.key(k, ev)
    if (k === 'Escape') {
      toggle()
      return
    }
    if ((mode === 'pack' && k === 'KeyE') || (mode === 'map' && k === 'KeyM')) {
      change('live')
      return
    }
    if (mode !== 'live') return
    if (/^Digit[1-8]$/.test(k)) return select(+k.slice(-1) - 1)
    const f = {
      KeyE: pack,
      KeyM: map,
      KeyQ: bridge,
      KeyR: () => e.home(),
      KeyF: flight,
      KeyG: () => {
        if (get('creative')) blast.open(true)
      },
      KeyT: day,
      KeyV: radius,
      KeyZ: () => undo(true),
      KeyX: () => undo(false),
      KeyB: () => action(false),
      KeyP: menu,
    }
    f[k]?.()
  }
  function press(p) {
    if (mode === 'blast') return blast.press(p)
    if (mode === 'voyage') return voyage.press(p)
    if (mode !== 'live') return
    if (p.button === 2) {
      action(false)
      return
    }
    if (p.button === 1) {
      const id = e.aim(),
        pos = slots.indexOf(id)
      if (pos >= 0) select(pos)
      else if (id > 0 && id !== 13 && id !== 19 && (get('creative') || a.bag[id])) {
        slots[chosen] = id
        refreshPocket()
      }
      return
    }
    if (touch && p.x < app.w * 0.45) {
      joy = { ...p, dx: 0, dy: 0 }
      const stick = $('joystick')
      stick.hidden = false
      stick.style.left = p.x * app.scale + 'px'
      stick.style.top = p.y * app.scale + 'px'
      stick.firstChild.style.transform = ''
      return
    }
    pointer = { ...p, dist: 0 }
    if (!touch) cut = true
  }
  function move(p) {
    if (mode === 'blast') return blast.move(p)
    if (mode === 'voyage') return voyage.move(p)
    if (joy?.id === p.id) {
      joy.dx = clamp((p.x - joy.x) / 54, -1, 1)
      joy.dy = clamp((joy.y - p.y) / 54, -1, 1)
      $('joystick').firstChild.style.transform =
        'translate(' + joy.dx * 30 + 'px,' + -joy.dy * 30 + 'px)'
    } else if (pointer?.id === p.id && !locked) {
      const x = p.x - pointer.x,
        y = p.y - pointer.y
      look(x * 1.52, y * 1.52)
      pointer.dist += Math.abs(x) + Math.abs(y)
      if (pointer.dist > 5) cut = false
      pointer.x = p.x
      pointer.y = p.y
    }
  }
  function release(p) {
    if (mode === 'blast') return blast.release(p)
    if (mode === 'voyage') return voyage.release(p)
    if (joy?.id === p.id) {
      joy = null
      $('joystick').hidden = true
    }
    if (pointer?.id === p.id) {
      pointer = null
      cut = false
    }
  }
  c.addEventListener('webglcontextlost', () => {
    inputOff()
    msg('Graphics paused. Waiting for the display to recover.')
  })
  c.addEventListener('webglcontextrestored', () => {
    msg('Graphics restored.')
  })
  window.addEventListener('pagehide', event => {
    if (mode !== 'title' && mode !== 'confirm') store()
    view.display.pause()
    if (event.isTrusted && !event.persisted) {
      blast.dispose()
      view.dispose()
    }
  })
  const runtime = {
    draw(time, dt) {
      if (view.renderer.lost) return
      const moving =
        !capture &&
        dt > 0 &&
        !document.hidden &&
        (mode !== 'blast' || (!blast.paused && blast.device.backend === 'webgl'))
      view.display.begin(performance.now(), moving)
      try {
        if (mode === 'blast') return blast.draw()
        view.draw(time, mode, slots[chosen], fresh && mode === 'live')
        if (mode === 'voyage') voyage.placeGuide()
      } finally {
        view.display.end()
      }
    },
    update,
    key,
    press,
    move,
    release,
    wheel(p, d) {
      if (mode === 'blast') return blast.wheel(p, d)
      if (mode === 'live') select(chosen + Math.sign(d))
    },
    resize() {
      if (mode === 'blast') blast.resize()
      else view.resize()
    },
    blast,
    pause(on) {
      if (on) view.display.pause()
      if (on && mode === 'voyage') return voyage.pause()
      if (on && mode === 'live') {
        inputOff()
        store()
        menu()
      }
    },
    view,
    log,
    get mode() {
      return mode
    },
  }
  // Only install the orchard callbacks while it owns the view. Ordinary
  // play and the blast continue through the same frame paths.
  function visitGarden(campaign) {
    if (mode !== 'title') return
    const key = clamp(Math.trunc(Number($('key').value)) || 902, 1, 9999999)
    const original = {}
    storage = ''
    change('orchard')
    view.roads.hide()
    const orchard = cloudOrchard(
      app,
      view,
      key,
      () => {
        Object.assign(runtime, original)
        e.closeOrchard(seed)
        view.redraw(true)
        title()
      },
      campaign,
    )
    for (const [name, fn] of Object.entries(orchard)) {
      original[name] = runtime[name]
      runtime[name] = fn
    }
  }
  function fallIsles(kind) {
    if (mode !== 'title') return
    const original = {}
    storage = ''
    change('fall')
    view.roads.hide()
    const flight = skyfall(app, view, kind, () => {
      Object.assign(runtime, original)
      e.init(seed, false)
      view.redraw(true)
      title()
    })
    for (const [name, fn] of Object.entries(flight)) {
      original[name] = runtime[name]
      runtime[name] = fn
    }
  }
  $('fallingIsles').onclick = () => fallIsles('rush')
  $('cloudOrchard').onclick = () => visitGarden(false)
  $('seedAtlas').onclick = () => visitGarden(true)
  e.init(seed, false)
  view.redraw(true)
  title()
  const link = new URLSearchParams(location.search)
  if (runMode()) fallIsles(runMode())
  else if (link.has('blast')) $('shatter').click()
  else if (link.get('campaign') === '1') $('seedAtlas').click()
  else if (link.get('garden') === '1') {
    const n = Number(link.get('seed'))
    if (Number.isInteger(n) && n >= 1 && n <= 9999999) $('key').value = n
    $('cloudOrchard').click()
  }
  return runtime
}
