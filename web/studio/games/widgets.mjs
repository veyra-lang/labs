import { soundFields } from '../sounds.mjs'
import { referenceField } from '../object-reference.mjs'
import { icon } from '../icons.mjs'
import { freshId } from './project.mjs'
export const $ = id => document.getElementById(id)
export function node(tag, label, klass) {
  const n = document.createElement(tag)
  if (label !== undefined) n.textContent = label
  if (klass) n.className = klass
  return n
}
export function button(text, run, style, glyph) {
  const b = node('button', text, style)
  b.type = 'button'
  if (glyph) b.prepend(icon(glyph))
  b.onclick = run
  return b
}
export function selected(element, on) {
  if (element.getAttribute('aria-pressed') !== String(on))
    element.setAttribute('aria-pressed', String(on))
}
export function put(id, value) {
  const e = $(id)
  if (e.textContent !== String(value)) e.textContent = value
}
export function uniqueEntry(p, collection, object) {
  const copy = structuredClone(object)
  copy.id = freshId(p[collection], object.id.replace(/\d+$/, '') || 'item')
  copy.label = object.label
    .split('|')
    .map(name => name.slice(0, 51) + ' 2')
    .join('|')
  for (const key of ['x', 'x2', 'y', 'y2']) if (typeof copy[key] === 'number') copy[key] += 16
  p[collection].push(copy)
  return copy.id
}
function row(...children) {
  const r = node('div', undefined, 'row')
  r.append(...children)
  return r
}

export function panels(api) {
  const { tr, doc, edit, select, notify } = api
  const side = $('properties')
  const tree = $('tree')
  const group = (title, body) => {
    const g = node('section', undefined, 'group')
    if (title) g.append(node('h3', tr(title)))
    if (body) g.append(node('p', tr(body), 'muted'))
    side.append(g)
    return g
  }
  const picked = () => doc.project[api.list].find(o => o.id === api.current)
  function scene() {
    const items = doc.project[api.list]
    const filter = $('filter').value.trim().toLowerCase()
    const before = tree.scrollTop
    tree.replaceChildren()
    const objects = api.list === 'objects'
    selected($('objectTab'), objects)
    selected($('layerTab'), !objects)
    const p = Array.from(items)
    if (!objects) p.reverse()
    for (const entry of p) {
      if (
        filter &&
        !(entry.label + ' ' + entry.id + ' ' + (entry.kind ?? '')).toLowerCase().includes(filter)
      )
        continue
      const choice = button('', () => select(api.list, entry.id, true))
      choice.dataset.record = entry.id
      choice.title = entry.id
      if (objects) choice.append(icon('group'))
      else {
        const tint = node('i')
        tint.style.backgroundColor = entry.color
        choice.append(tint)
      }
      choice.append(node('span', tr(entry.label)))
      selected(choice, entry.id === api.current)
      tree.append(choice)
    }
    const n = tree.childElementCount
    if (!n)
      tree.append(
        node(
          'p',
          filter ? 'No matching items.' : 'Choose Add to place your first object.',
          'muted',
        ),
      )
    put('count', n + ' / ' + items.length)
    tree.scrollTop = before
  }
  function entryControl(field, key, source, onChange, spec = {}) {
    const text = tr(field)
    const select = spec.choices
    const input = node(select ? 'select' : 'input')
    input.id = 'prop-' + key
    input.setAttribute('aria-label', text)
    if (select) {
      for (const item of select) {
        const [id, label] = Array.isArray(item) ? item : [item, item]
        const option = node('option', tr(label))
        option.value = id
        input.append(option)
      }
    } else {
      input.type = spec.type ?? (typeof source === 'number' ? 'number' : 'text')
      if (input.type === 'number') {
        input.step = spec.step ?? 'any'
        if (spec.min != null) input.min = spec.min
        if (spec.max != null) input.max = spec.max
      } else if (spec.maxLength) input.maxLength = spec.maxLength
    }
    input.value = source
    input.disabled = api.playing
    input.onchange = () => {
      if (input.type === 'number' && !Number.isFinite(input.valueAsNumber)) {
        input.value = source
        return
      }
      const value = input.type === 'number' ? input.valueAsNumber : input.value
      if (!onChange(value)) input.value = source
    }
    const wrap = node('label', undefined, 'row')
    wrap.append(node('span', text), input)
    return wrap
  }
  function tune() {
    const project = doc.project
    const start = group()
    start.append(node('p', tr(project.goal || project.name), 'lead'))
    if (project.instructions) start.append(node('p', tr(project.instructions), 'muted'))
    if (project.parameters.length) {
      const params = group('Gameplay')
      for (const param of project.parameters) {
        const wrap = node('div', undefined, 'adjustment')
        const title = tr(param.label)
        const label = node('label', title)
        const num = node('input')
        const range = node('input')
        num.type = 'number'
        num.id = 'param-' + param.id
        label.htmlFor = num.id
        range.type = 'range'
        range.setAttribute('aria-label', title)
        const name = param.id
        for (const control of [num, range]) {
          control.min = param.min
          control.max = param.max
          control.step =
            param.type === 'int'
              ? 1
              : Math.abs(
                    (param.value - param.min) / param.step -
                      Math.round((param.value - param.min) / param.step),
                  ) < 1e-8
                ? param.step
                : 'any'
          control.value = param.value
          control.title = name
          control.disabled = api.playing
          control.onchange = () => {
            const value = control.valueAsNumber
            if (
              !Number.isFinite(value) ||
              !edit(p => {
                p.parameters.find(v => v.id === name).value = value
              })
            ) {
              num.value = range.value = param.value
            }
          }
        }
        range.oninput = () => {
          num.value = range.value
        }
        num.oninput = () => {
          if (Number.isFinite(num.valueAsNumber)) range.value = num.value
        }
        wrap.append(label, range, num)
        params.append(wrap)
      }
    }
    const canvas = group('Drawing surface')
    const field = (title, key, spec) =>
      entryControl(
        title,
        key,
        project[key],
        v =>
          edit(p => {
            p[key] = v
          }),
        spec,
      )
    canvas.append(
      field('Backdrop', 'surface', {
        choices: [
          ['plain', 'Plain'],
          ['paper', 'Paper'],
          ['slate', 'Slate'],
          ['water', 'Water'],
        ],
      }),
      field('Colour', 'background', { type: 'color' }),
      field('Tall screens', 'portrait', {
        choices: [
          ['fit', 'Fit'],
          ['rotate', 'Turn'],
        ],
      }),
      field('Width', 'width', { min: 1, max: 8192, step: 1 }),
      field('Height', 'height', { min: 1, max: 8192, step: 1 }),
      field('Ticks per second', 'hz', { min: 1, max: 240, step: 1 }),
    )
    if (project.events.length) {
      soundFields(
        group('Event sounds'),
        project,
        project.events.map(e => [e.id, e.label]),
        (key, label, ...fields) => entryControl(label, key, ...fields),
        edit,
      )
      const fx = group('Effects')
      for (const [i, e] of project.events.entries()) {
        const effect = entryControl(
          e.label,
          'event-' + e.id,
          e.effect,
          v =>
            edit(p => {
              p.events[i].effect = v
            }),
          {
            choices: [
              ['burst', 'Burst'],
              ['ring', 'Ring'],
              ['spark', 'Spark'],
              ['trail', 'Trail'],
              ['pulse', 'Pulse'],
              ['label', 'Label'],
            ],
          },
        )
        fx.append(
          effect,
          entryControl(
            'Colour',
            'ink-' + e.id,
            e.color,
            v =>
              edit(p => {
                p.events[i].color = v
              }),
            { type: 'color' },
          ),
        )
      }
    }
    const info = group('Player instructions')
    info.append(
      field('Goal', 'goal', { maxLength: 512 }),
      field('How to play', 'instructions', { maxLength: 1024 }),
    )
  }
  function inspect() {
    const item = picked()
    const objects = api.list === 'objects'
    if (!item) {
      const intro = group('Selection', 'Select an item in the scene or click a shape.')
      intro.append(button('Scene', () => api.show('scene'), 'outline', 'list'))
      return
    }
    const list = api.list
    const index = doc.project[list].indexOf(item)
    const update = (key, v) =>
      edit(p => {
        p[list][index][key] = v
      })
    const change = (title, key, spec = {}, fallback) =>
      entryControl(title, key, item[key] ?? fallback, v => update(key, v), spec)
    const info = group(objects ? 'Object' : 'Drawing layer')
    info.append(change('Name', 'label', { maxLength: 120 }))
    info.append(
      objects
        ? referenceField(item.id, tr)
        : node('span', item.id + (item.field ? ' / ' + item.field : ''), 'binding'),
    )
    if (objects) {
      const vector = node('div', undefined, 'vector')
      for (const [key, title] of [
        ['x', 'X'],
        ['y', 'Y'],
        ['width', 'Width'],
        ['height', 'Height'],
        ['radius', 'Radius'],
        ['angle', 'Radians'],
      ]) {
        const label = change(title, key)
        label.classList.remove('row')
        vector.append(label)
      }
      info.append(vector, change('Tag', 'tag', { step: 1 }), change('Value', 'value'))
      const uses = doc.project.graphics.filter(
        g =>
          g.field === 'playObject' &&
          (!g.when || (g.when.read === 'playObject.tag' && g.when.equals === item.tag)),
      )
      if (uses.length) {
        const related = group('Layers using this object')
        for (const g of uses)
          related.append(
            button(tr(g.label), () => select('graphics', g.id, true), 'outline', 'art'),
          )
      }
    } else {
      const look = group('Appearance')
      const kinds = [
        ['disc', 'Disc'],
        ['ring', 'Ring'],
        ['rect', 'Rectangle'],
        ['line', 'Line'],
        ['kite', 'Kite'],
        ['polygon', 'Polygon'],
        ['text', 'Text'],
      ]
      if (item.points) kinds.push(['path', 'Outline'])
      if (doc.project.assets.length) kinds.push(['sprite', 'Sprite'])
      look.append(
        entryControl(
          'Shape',
          'kind',
          item.kind,
          v =>
            edit(p => {
              const target = p.graphics[index]
              target.kind = v
              if (v === 'sprite') target.asset ??= p.assets[0]?.id
              if (v === 'text') target.text ??= 'Text'
            }),
          { choices: kinds },
        ),
      )
      if (item.kind === 'sprite')
        look.append(
          change('Sprite', 'asset', {
            choices: doc.project.assets.map(a => [a.id, a.name]),
          }),
        )
      if (item.kind === 'text') look.append(change('Text', 'text', { maxLength: 256 }, ''))
      if (item.kind === 'polygon')
        look.append(change('Sides', 'sides', { min: 3, max: 12, step: 1 }, 6))
      if (item.palette) {
        for (const [i, c] of item.palette.entries())
          look.append(
            entryControl(
              'Colour ' + i,
              'palette-' + i,
              c,
              v =>
                edit(p => {
                  p.graphics[index].palette[i] = v
                }),
              { type: 'color' },
            ),
          )
      } else look.append(change('Colour', 'color', { type: 'color' }))
      look.append(
        change('Finish', 'finish', {
          choices: [
            ['flat', 'Flat'],
            ['glass', 'Glass'],
            ['enamel', 'Enamel'],
            ['metal', 'Metal'],
            ['stone', 'Stone'],
            ['glow', 'Glow'],
          ],
        }),
      )
      const transform = group('Geometry and bindings')
      const keys = [
        'x',
        'y',
        ...(item.kind === 'line' ? ['x2', 'y2'] : ['radius']),
        'width',
        'height',
        'angle',
        'alpha',
        'glow',
        'shadow',
      ]
      for (const key of keys) {
        const current = item[key]
        const name =
          {
            radius: 'Radius',
            width: 'Width',
            height: 'Height',
            angle: 'Radians',
            alpha: 'Opacity',
            glow: 'Glow',
            shadow: 'Shadow',
          }[key] ?? key.toUpperCase()
        let value =
          typeof current === 'string'
            ? current
            : typeof current === 'object'
              ? current.read
              : (current ?? { alpha: 1, width: 20, height: 20, radius: 10 }[key] ?? 0)
        const options = entryControl(
          name,
          key,
          value,
          v => {
            if (typeof v === 'number') return update(key, v)
            if (v.trim() && Number.isFinite(Number(v))) return update(key, Number(v))
            return update(
              key,
              typeof current === 'object' ? { ...current, read: v.trim() } : v.trim(),
            )
          },
          { type: 'text', maxLength: 128 },
        )
        transform.append(options)
        if (typeof current === 'object') {
          for (const [property, limit] of [
            ['scale', 'Scale'],
            ['offset', 'Offset'],
          ])
            transform.append(
              entryControl(limit, key + '-' + property, current[property], v =>
                update(key, { ...current, [property]: v }),
              ),
            )
        }
      }
      transform.append(
        node('small', 'Type a number or a state name. A field uses a column such as playObject.x.'),
      )
      const order = group('Drawing order')
      const move = direction =>
        edit(p => {
          const [moved] = p.graphics.splice(index, 1)
          p.graphics.splice(index + direction, 0, moved)
        })
      const back = button('Backward', () => move(-1), 'outline')
      const front = button('Forward', () => move(1), 'outline')
      back.disabled = index === 0
      front.disabled = index === doc.project.graphics.length - 1
      order.append(row(back, front))
    }
    const ops = group()
    const copy = button('Duplicate', duplicate, 'outline', 'clone')
    copy.id = 'clone'
    const remove = button('Remove', erase, 'danger', 'delete')
    remove.id = 'delete'
    ops.append(row(copy, remove))
  }
  function duplicate() {
    const selected = picked(),
      list = api.list
    if (!selected) return
    let id
    if (
      edit(p => {
        id = uniqueEntry(p, list, selected)
      })
    )
      select(list, id, true)
  }
  function erase() {
    if (!picked()) return
    const list = api.list
    if (
      edit(p => {
        p[list] = p[list].filter(v => v.id !== api.current)
      })
    ) {
      const items = doc.project[list]
      select(list, items[0]?.id ?? null, true)
    }
  }
  function inputs() {
    const intro = group(
      'Actions',
      'Press a key in a binding to replace it. Escape cancels. Action order defines the bits in a replay.',
    )
    if (!doc.project.actions.length)
      intro.append(node('small', 'This game only uses pointer input.'))
    for (const [i, a] of doc.project.actions.entries()) {
      const card = group(a.label)
      card.append(node('span', 'ACT_' + a.id + ' · ' + (1 << i), 'binding'))
      const b = button(
        a.keys.join(' / ') || 'Choose a key',
        () => {
          b.focus()
          b.textContent = 'Press a key…'
        },
        'outline',
      )
      b.dataset.action = a.id
      b.onblur = () => (b.textContent = a.keys.join(' / ') || 'Choose a key')
      b.onkeydown = e => {
        if (e.key === 'Tab') return
        e.preventDefault()
        e.stopPropagation()
        if (e.key === 'Escape') {
          b.blur()
          return
        }
        if (doc.project.actions.some((other, j) => i !== j && other.keys.includes(e.code))) {
          notify('That key belongs to another action.', true)
          return
        }
        edit(p => {
          p.actions[i].keys = e.key === 'Backspace' ? [] : [e.code]
        })
      }
      card.append(
        b,
        entryControl(
          'Touch',
          'touch-' + a.id,
          a.touch,
          v =>
            edit(p => {
              p.actions[i].touch = v
            }),
          {
            choices: [
              ['button', 'Button'],
              ['left', 'Left'],
              ['right', 'Right'],
              ['up', 'Up'],
              ['down', 'Down'],
              ['none', 'Hide'],
            ],
          },
        ),
      )
    }
    const add = button('Add an action', () => api.addAction(), 'outline', 'plus')
    add.disabled = doc.project.actions.length >= 10
    intro.append(add)
  }
  function paint(reset = false) {
    scene()
    const before = reset ? 0 : side.scrollTop
    side.replaceChildren()
    if (api.pane === 'inspect') inspect()
    else if (api.pane === 'input') inputs()
    else if (api.pane === 'tune') tune()
    for (const control of side.querySelectorAll('input,button,select')) {
      if (api.playing) control.disabled = true
    }
    side.scrollTop = before
  }
  return { scene, paint, duplicate, erase, picked }
}
