import { referenceField } from './object-reference.mjs'
import { soundFields } from './sounds.mjs'
import { appearancePanel } from './appearance.mjs'
import { icon } from './icons.mjs'
import { family } from './document.mjs'
import {
  events,
  actionSource,
  hasDepthMotion,
  hasDepthTransform,
} from '../../packages/engine/scene.mjs'
import { veyraCode } from '../lab/highlight.mjs'
import { assetInfo } from '../../packages/engine/assets/index.mjs'

export const labels = {
  group: 'Group',
  player: 'Player',
  floor: 'Platform',
  light: 'Light',
  portal: 'Goal',
  hazard: 'Spikes',
  pad: 'Spring',
  flag: 'Checkpoint',
  switch: 'Switch',
  door: 'Gate',
  tree: 'Tree',
  grass: 'Grass',
  wall: 'Wall',
  decor: 'Wind vane',
}
export const effectNames = {
  JUMPED: 'Jump',
  LANDED: 'Landing',
  COLLECTED: 'Light collected',
  RESPAWNED: 'Return to checkpoint',
  LAUNCHED: 'Spring launch',
  SAVED: 'Checkpoint reached',
  OPENED: 'Switch pressed',
  FINISHED: 'Goal reached',
  LOCKED: 'Lights missing',
}
export const hints = {
  group: 'Move, rotate or scale the group to change every child and its path.',
  player: 'Move with A and D. Hold Space for a longer jump. In 3D, W and S change depth.',
  floor: 'Y marks the top. Add motion to carry the player or a group of objects.',
  light: 'The player must collect every light to unlock the goal.',
  portal: 'Reach this arch after collecting all the lights.',
  hazard: 'Touching a spike returns the player to the last checkpoint.',
  pad: 'Step on the spring to launch upwards. Force sets the takeoff speed.',
  flag: 'After a fall, start here with all collected lights.',
  switch: 'Step on this switch to open all gates on its channel.',
  door: 'Blocks passage until a switch on the same channel is pressed.',
  tree: 'Scenery. The player can walk through its branches.',
  grass: 'Scenery. Place it next to a path or a ledge.',
  wall: 'Solid on every side. Y marks the bottom of the wall.',
  decor: 'A spinning marker for a windy ledge.',
}
const actions = {
  award: 'Add points',
  open: 'Open channel',
  launch: 'Launch upwards',
  speed: 'Set speed',
  gravity: 'Set gravity',
  enable: 'Show object',
  disable: 'Hide object',
}
const sourceKinds = {
  JUMPED: ['player'],
  LANDED: ['floor', 'wall', 'door'],
  COLLECTED: ['light'],
  RESPAWNED: ['player', 'flag'],
  LAUNCHED: ['pad'],
  SAVED: ['flag'],
  OPENED: ['switch'],
  FINISHED: ['portal'],
  LOCKED: ['portal'],
}
const $ = id => document.getElementById(id)
export function element(tag, text, cls) {
  const node = document.createElement(tag)
  if (text != null) node.textContent = text
  if (cls) node.className = cls
  return node
}
export function button(text, action, glyph, cls) {
  const b = element('button', text, cls)
  if (glyph) b.prepend(icon(glyph))
  b.type = 'button'
  b.onclick = action
  return b
}
export function panels(api) {
  const { doc, tr, commit } = api
  const mobile = () => matchMedia('(pointer:coarse),(max-width:860px)').matches
  function section(host, title) {
    const box = element('div', null, 'block')
    if (title) box.append(element('h3', tr(title)))
    host.append(box)
    return box
  }
  function field(key, label, value, onChange, options = {}) {
    const el = element('label')
    el.append(element('span', tr(label)))
    const input = element(options.choices ? 'select' : 'input')
    input.id = 'prop-' + key
    if (options.choices) {
      for (const [id, title] of options.choices) input.append(new Option(title, id))
    } else if (typeof value === 'number') {
      input.type = 'number'
      input.step = options.step ?? 0.25
      input.inputMode = 'decimal'
      input.min = options.min ?? -4096
      input.max = options.max ?? 4096
    } else {
      input.type = options.type ?? 'text'
      input.maxLength = 64
    }
    input.value = typeof value === 'number' ? String(+value.toFixed(5)) : value
    input.onchange = () => {
      const next = typeof value === 'number' ? input.valueAsNumber : input.value
      if (next === value) return
      try {
        if (typeof value === 'number' && !Number.isFinite(next)) throw Error('Enter a number.')
        if (onChange(next) === false) input.value = value
      } catch (err) {
        input.value = value
        api.message(api.errorText(err), true)
      }
    }
    input.disabled = api.playing
    el.append(input)
    return el
  }
  function inspect() {
    const host = $('properties')
    const scroll = host.scrollTop
    host.replaceChildren()
    const n = doc.selection,
      l = doc.level
    const art = n.asset && l.assets?.find(file => file.id === n.asset)
    const handle = (key, label, settings) =>
      field(
        key,
        label,
        n[key],
        v =>
          commit(obj => {
            obj[key] = v
          }),
        settings,
      )
    const global = (key, label, settings) =>
      field(
        key,
        label,
        l[key],
        v =>
          commit((_, level) => {
            level[key] = v
          }),
        settings,
      )
    const first = section(host)
    const kind = element('div', tr(labels[n.kind]), 'prop-name')
    kind.prepend(icon(art ? (art.kind === 'glb' ? 'model' : 'art') : n.kind))
    kind.style.setProperty('--node', n.color)
    const rename = handle('name', 'Name')
    const note =
      art && n.kind === 'decor'
        ? 'Scenery. The player can pass through it.'
        : mobile() && n.kind === 'player'
          ? 'Use the on-screen pad to move. Hold Jump to clear a longer gap.'
          : hints[n.kind]
    if (art && n.kind === 'decor')
      kind.lastChild.textContent = art.kind === 'glb' ? 'Model' : 'Sprite'
    first.append(kind, rename, referenceField(n.id, tr), element('p', tr(note), 'note'))
    if (n.kind !== 'group') {
      const install = button(
        art ? 'Change artwork' : 'Use PNG, GLB or glTF',
        () => api.artwork(true),
        'art',
        'bordered',
      )
      install.id = 'chooseArt'
      install.disabled = api.playing
      if (art) {
        const actions = element('div', null, 'actions')
        const detach = button('Restore original', api.detachArtwork, 'reset')
        detach.id = 'detachArt'
        detach.disabled = api.playing
        actions.append(install, detach)
        first.append(element('strong', art.name, 'attachedName'), actions)
        const clips = assetInfo(art).clips
        if (clips.length) {
          const edit = button(
            n.clip ? 'Edit animation' : 'Enable animation',
            api.editClip,
            null,
            'bordered',
          )
          edit.id = 'editClip'
          edit.disabled = api.playing
          first.append(edit)
        }
        const box = section(host, 'Artwork transform')
        const change = (key, label, fallback, limits) =>
          field(
            key,
            label,
            n[key] ?? fallback,
            value =>
              commit(o => {
                o[key] = value
              }),
            limits,
          )
        box.append(change('scale', 'Scale', 1, { min: 0.05, max: 12, step: 0.05 }))
        const angles = element('div', null, 'vector')
        const flat = l.mode === '2d' && art.kind === 'png'
        if (flat) angles.style.gridTemplateColumns = '1fr'
        for (const axis of flat ? ['Z'] : ['X', 'Y', 'Z'])
          angles.append(
            change('rotation' + axis, flat ? 'Angle °' : axis + ' °', 0, {
              min: -360,
              max: 360,
              step: 5,
            }),
          )
        box.append(
          angles,
          element(
            'p',
            'Rotation and scale affect only the artwork. Collision bounds stay fixed.',
            'note',
          ),
        )
      } else first.append(install)
    }
    const jump = button(
      'Background and camera',
      () => {
        const area = $('sceneLook')
        host.scrollTop += area.getBoundingClientRect().top - host.getBoundingClientRect().top
        $('prop-backdrop').focus({ preventScroll: true })
      },
      'brush',
    )
    jump.id = 'jumpAppearance'
    jump.disabled = api.playing
    first.append(jump)
    const box = section(host, 'Position in metres')
    function vector(fields) {
      const v = element('div', null, 'vector')
      if (l.mode === '2d') v.style.gridTemplateColumns = '1fr 1fr'
      for (const [key, title] of fields.slice(0, l.mode === '2d' ? 2 : 3))
        v.append(handle(key, title))
      return v
    }
    box.append(
      vector([
        ['x', 'X'],
        ['y', 'Y'],
        ['z', 'Z'],
      ]),
    )
    const exclude = family(doc.objects, n.id)
    const parents = doc.objects.filter(o => !exclude.has(o.id) && o.kind !== 'player')
    if (parents.length)
      box.append(
        field('parent', 'Parent', n.parent ?? '', v => api.reparent(v || null), {
          choices: [['', 'Scene'], ...parents.map(o => [o.id, o.name + ' · ' + o.id])],
        }),
      )
    if (n.kind !== 'player') {
      const transform = section(host, 'Node transform')
      const side = l.mode === '2d'
      for (const rotation of [true, false]) {
        const row = element('div', null, 'vector')
        const axes = side ? (rotation ? ['Z'] : ['X', 'Y']) : ['X', 'Y', 'Z']
        row.style.gridTemplateColumns = 'repeat(' + axes.length + ',minmax(0,1fr))'
        for (const axis of axes) {
          const key = (rotation ? 'rotation' : 'scale') + axis
          row.append(
            field(
              'node-' + key,
              axis + (rotation ? ' °' : ' ×'),
              n.transform?.[key] ?? (rotation ? 0 : 1),
              v =>
                commit(obj => {
                  obj.transform = { ...obj.transform, [key]: v }
                }),
              rotation ? { min: -360, max: 360, step: 1 } : { min: 0.05, max: 16, step: 0.05 },
            ),
          )
        }
        transform.append(row)
      }
      const note =
        side && hasDepthTransform(n)
          ? 'X and Y angles are saved. Switch to 3D to use them.'
          : 'Rotates and scales this object, its contacts and all children.'
      transform.append(element('p', tr(note), 'note'))
      if (n.transform) {
        const reset = button(
          'Reset transform',
          () =>
            commit(obj => {
              delete obj.transform
            }),
          'reset',
          'bordered',
        )
        reset.id = 'resetTransform'
        reset.disabled = api.playing
        transform.append(reset)
      }
    }
    if (n.kind !== 'player' && n.kind !== 'group') {
      const dims = section(host, 'Size in metres')
      dims.append(
        vector([
          ['width', 'Width'],
          ['height', 'Height'],
          ['depth', 'Depth'],
        ]),
      )
    }
    if (!art && n.kind !== 'group' && n.kind !== 'decor')
      box.append(handle('color', 'Colour', { type: 'color' }))
    if (n.kind === 'pad') box.append(handle('force', 'Force', { min: 1, max: 40 }))
    if (n.kind === 'door' || n.kind === 'switch')
      box.append(handle('channel', 'Channel', { step: 1, min: 0, max: 15 }))
    if (n.kind !== 'player') {
      const move = section(host, 'Motion')
      const keepZ = l.mode === '2d' && hasDepthMotion(n)
      if (keepZ) {
        move.append(
          element(
            'p',
            n.track
              ? 'Depth keys are saved. The game follows the X and Y coordinates.'
              : 'This object moves along Z. Its motion is paused in 2D.',
            'note',
          ),
        )
        const resume = button('Switch to 3D to edit', () => api.setView('3d'), null, 'bordered')
        resume.id = 'editDepth'
        resume.disabled = api.playing
        move.append(resume)
      } else {
        const path = button(
          n.track ? 'Edit keyframes' : 'Animate with keys',
          api.animate,
          'curve',
          'bordered',
        )
        path.disabled = api.playing
        path.id = 'animateKey'
        move.append(path)
        if (n.track) {
          move.append(
            element(
              'p',
              n.track.keys.length +
                ' keys · ' +
                (n.track.keys.at(-1).frame / 120).toFixed(2) +
                ' s',
              'note',
            ),
          )
        } else
          move.append(
            handle('axis', 'Axis', {
              choices: [
                ['none', 'Static'],
                ['x', 'X'],
                ['y', 'Y'],
                ...(l.mode === '3d' ? [['z', 'Z']] : []),
              ],
            }),
          )
        if (n.axis !== 'none') {
          move.append(
            handle('travel', 'Range · m', { min: 0, max: 48 }),
            handle('duration', 'Cycle · s', { min: 0.5, max: 180 }),
            handle('phase', 'Phase · 0 to 1', { min: 0, max: 1, step: 0.05 }),
          )
        }
      }
      const row = section(host)
      row.classList.add('actions')
      row.setAttribute('role', 'group')
      row.setAttribute('aria-label', 'Object actions')
      for (const [text, fn, glyph, cls] of [
        ['Duplicate', api.duplicate, 'clone'],
        ['Keep group', api.keepGroup, 'save'],
        ['Delete', api.remove, 'delete', 'danger'],
      ]) {
        const b = button(tr(text), fn, glyph, cls)
        b.disabled = api.playing
        b.id = 'act-' + glyph
        row.append(b)
      }
    }
    const play = section(host, 'Player physics')
    play.append(
      global('speed', 'Run · m/s', { min: 0.25, max: 36 }),
      global('jump', 'Jump · m/s', { min: 1, max: 40 }),
      global('gravity', 'Gravity · m/s²', { min: 1, max: 80 }),
      global('fall', 'Reset below'),
    )
    const scene = section(host, 'Scene')
    scene.append(
      global('theme', 'Light', {
        choices: [
          ['morning', 'Morning'],
          ['dusk', 'Sunset'],
          ['midnight', 'Night'],
        ],
      }),
      global('camera', 'View width', { min: 4, max: 160 }),
      field('mode', 'View', l.mode, v => api.setView(v), {
        choices: [
          ['3d', '3D'],
          ['2d', '2D'],
        ],
      }),
    )
    if (l.projection === 'xy') {
      const depth = element(
        'p',
        '2D preserves depth motion and tilt. Switch to 3D to use them again.',
        'note',
      )
      depth.id = 'preserved-depth'
      scene.append(depth)
    }
    soundFields(section(host, 'Event sounds'), l, Object.entries(effectNames), field, change =>
      commit((_, level) => change(level)),
    )
    appearancePanel(api, host, { section, field, element, button })
    const health = section(host, 'During play')
    const text = element('p', null, 'note')
    text.id = 'runtime'
    health.append(text)
    if (api.playing)
      first.append(element('p', 'Stop play to edit objects. Script changes can run live.', 'note'))
    host.scrollTop = scroll
  }
  function rules() {
    const host = $('rules')
    host.replaceChildren()
    const list = section(host, 'Event rules')
    list.append(
      element('p', 'Rules compile into the game. Your script runs after these actions.', 'note'),
    )
    const name = id => doc.level.nodes.find(v => v.id === id)?.name
    doc.level.actions.forEach((v, i) => {
      const box = element('div', null, 'action')
      box.append(
        element('strong', tr(effectNames[v.when]) + (v.source ? ' · ' + name(v.source) : '')),
        element('p', tr(actions[v.do]) + ' ' + (v.target ? name(v.target) : v.value)),
      )
      const remove = button(
        'Remove',
        () =>
          commit((s, l) => {
            l.actions.splice(i, 1)
          }),
        'delete',
        'danger',
      )
      remove.disabled = api.playing
      box.append(remove)
      list.append(box)
    })
    const form = section(host, 'New rule')
    const rule = { when: 'COLLECTED', source: '', do: 'award', value: 50 }
    const source = element('div'),
      target = element('div')
    const chooseSource = () => {
      rule.source = ''
      const choices = [
        ['', 'Any'],
        ...doc.level.nodes
          .filter(n => sourceKinds[rule.when].includes(n.kind))
          .map(n => [n.id, n.name]),
      ]
      source.replaceChildren(field('from', 'Object', '', v => (rule.source = v), { choices }))
    }
    const chooseTarget = () => {
      const object = rule.do === 'enable' || rule.do === 'disable'
      const choices = doc.level.nodes
        .filter(n => ['door', 'hazard', 'wall', 'floor', 'pad'].includes(n.kind))
        .map(n => [n.id, n.name])
      rule.target = object ? choices[0]?.[0] : null
      rule.value = rule.do === 'award' ? 50 : rule.do === 'open' ? 0 : 12
      target.replaceChildren(
        object
          ? field('target', 'Target', rule.target ?? '', v => (rule.target = v), { choices })
          : field(
              'amount',
              rule.do === 'open' ? 'Channel' : 'Value',
              rule.value,
              v => (rule.value = v),
              { step: rule.do === 'award' || rule.do === 'open' ? 1 : 0.25 },
            ),
      )
    }
    const add = button(
      'Add rule',
      () =>
        commit((_, level) => {
          level.actions.push({ ...rule, source: rule.source || null })
        }),
      'plus',
      'bordered',
    )
    add.id = 'addRule'
    add.disabled = api.playing
    form.append(
      field(
        'when',
        'When',
        rule.when,
        v => {
          rule.when = v
          chooseSource()
        },
        { choices: events.slice(1).map(k => [k, tr(effectNames[k])]) },
      ),
      source,
      field(
        'do',
        'Then',
        rule.do,
        v => {
          rule.do = v
          chooseTarget()
        },
        { choices: Object.entries(actions).map(([v, s]) => [v, tr(s)]) },
      ),
      target,
      add,
    )
    chooseSource()
    chooseTarget()
    const code = section(host, 'Generated Veyra')
    const pre = element('pre')
    pre.tabIndex = 0
    pre.innerHTML = veyraCode(actionSource(doc.level))
    code.append(pre)
  }
  function tree() {
    const list = $('objects')
    const top = list.scrollTop
    list.replaceChildren()
    const filter = $('filter').value.toLowerCase().trim()
    const children = new Map()
    for (const obj of doc.level.nodes) {
      if (!children.has(obj.parent)) children.set(obj.parent, [])
      children.get(obj.parent).push(obj)
    }
    let count = 0
    const draw = (id, depth) => {
      for (const n of children.get(id) ?? []) {
        if (
          !filter ||
          [n.kind, n.name, n.id, tr(labels[n.kind])].join(' ').toLowerCase().includes(filter)
        ) {
          count++
          const b = button('', () => api.select(n.id, true))
          const file = doc.level.assets?.find(asset => asset.id === n.asset)
          b.append(
            icon(file ? (file.kind === 'glb' ? 'model' : 'art') : n.kind),
            element('span', n.name),
          )
          b.dataset.node = n.id
          b.dataset.kind = n.kind
          b.setAttribute('aria-pressed', String(n.id === doc.id))
          b.title = n.name + ' · ' + n.id
          b.classList.toggle('active', n.id === doc.id)
          b.style.setProperty('--depth', filter ? 0 : depth)
          if (n.kind !== 'group') b.style.setProperty('--node', n.color)
          b.ondblclick = () => api.focus(n.id)
          list.append(b)
        }
        draw(n.id, depth + 1)
      }
    }
    draw(null, 0)
    if (!count) list.append(element('p', 'No matches', 'muted'))
    list.scrollTop = top
    const total = doc.level.nodes.length
    // Four digits twice do not fit beside the two buttons.
    $('count').textContent = count === total && total > 999 ? total : count + ' / ' + total
  }
  return { tree, rules, inspect }
}
