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
          tr(
            filter
              ? 'No matching items.|Нет совпадений.'
              : 'Choose Add to place your first object.|Нажми «Добавить», чтобы поставить первый объект.',
          ),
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
      const params = group('Gameplay|Правила')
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
    const canvas = group('Drawing surface|Холст')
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
      field('Backdrop|Фон', 'surface', {
        choices: [
          ['plain', 'Plain|Цвет'],
          ['paper', 'Paper|Бумага'],
          ['slate', 'Slate|Графит'],
          ['water', 'Water|Вода'],
        ],
      }),
      field('Colour|Цвет', 'background', { type: 'color' }),
      field('Tall screens|Портретный экран', 'portrait', {
        choices: [
          ['fit', 'Fit|Вписать'],
          ['rotate', 'Turn|Повернуть'],
        ],
      }),
      field('Width|Ширина', 'width', { min: 1, max: 8192, step: 1 }),
      field('Height|Высота', 'height', { min: 1, max: 8192, step: 1 }),
      field('Ticks per second|Шагов в секунду', 'hz', { min: 1, max: 240, step: 1 }),
    )
    if (project.events.length) {
      const fx = group('Effects|Эффекты')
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
              ['burst', 'Burst|Вспышка'],
              ['ring', 'Ring|Кольцо'],
              ['spark', 'Spark|Искры'],
              ['trail', 'Trail|След'],
              ['pulse', 'Pulse|Импульс'],
              ['label', 'Label|Текст'],
            ],
          },
        )
        fx.append(
          effect,
          entryControl(
            'Colour|Цвет',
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
    const info = group('Player instructions|Подсказки игроку')
    info.append(
      field('Goal|Цель', 'goal', { maxLength: 512 }),
      field('How to play|Как играть', 'instructions', { maxLength: 1024 }),
    )
  }
  function inspect() {
    const item = picked()
    const objects = api.list === 'objects'
    if (!item) {
      const intro = group(
        'Selection|Выбор',
        'Select an item in the scene or click a shape.|Выбери объект в списке или нажми на фигуру.',
      )
      intro.append(button(tr('Scene|Сцена'), () => api.show('scene'), 'outline', 'list'))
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
    const info = group(objects ? 'Object|Объект' : 'Drawing layer|Слой')
    info.append(change('Name|Имя', 'label', { maxLength: 120 }))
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
        ['width', 'Width|Ширина'],
        ['height', 'Height|Высота'],
        ['radius', 'Radius|Радиус'],
        ['angle', 'Radians|Радианы'],
      ]) {
        const label = change(title, key)
        label.classList.remove('row')
        vector.append(label)
      }
      info.append(vector, change('Tag|Тип', 'tag', { step: 1 }), change('Value|Значение', 'value'))
      const uses = doc.project.graphics.filter(
        g =>
          g.field === 'playObject' &&
          (!g.when || (g.when.read === 'playObject.tag' && g.when.equals === item.tag)),
      )
      if (uses.length) {
        const related = group('Layers using this object|Связанные слои')
        for (const g of uses)
          related.append(
            button(tr(g.label), () => select('graphics', g.id, true), 'outline', 'art'),
          )
      }
    } else {
      const look = group('Appearance|Оформление')
      const kinds = [
        ['disc', 'Disc|Круг'],
        ['ring', 'Ring|Кольцо'],
        ['rect', 'Rectangle|Прямоугольник'],
        ['line', 'Line|Линия'],
        ['kite', 'Kite|Ромб'],
        ['polygon', 'Polygon|Многоугольник'],
        ['text', 'Text|Текст'],
      ]
      if (item.points) kinds.push(['path', 'Outline|Контур'])
      if (doc.project.assets.length) kinds.push(['sprite', 'Sprite|Картинка'])
      look.append(
        entryControl(
          'Shape|Форма',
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
          change('Sprite|Картинка', 'asset', {
            choices: doc.project.assets.map(a => [a.id, a.name]),
          }),
        )
      if (item.kind === 'text') look.append(change('Text|Текст', 'text', { maxLength: 256 }, ''))
      if (item.kind === 'polygon')
        look.append(change('Sides|Стороны', 'sides', { min: 3, max: 12, step: 1 }, 6))
      if (item.palette) {
        for (const [i, c] of item.palette.entries())
          look.append(
            entryControl(
              'Colour ' + i + '|Цвет ' + i,
              'palette-' + i,
              c,
              v =>
                edit(p => {
                  p.graphics[index].palette[i] = v
                }),
              { type: 'color' },
            ),
          )
      } else look.append(change('Colour|Цвет', 'color', { type: 'color' }))
      look.append(
        change('Finish|Материал', 'finish', {
          choices: [
            ['flat', 'Flat|Плоский'],
            ['glass', 'Glass|Стекло'],
            ['enamel', 'Enamel|Эмаль'],
            ['metal', 'Metal|Металл'],
            ['stone', 'Stone|Камень'],
            ['glow', 'Glow|Свет'],
          ],
        }),
      )
      const transform = group('Geometry and bindings|Размеры и привязки')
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
            radius: 'Radius|Радиус',
            width: 'Width|Ширина',
            height: 'Height|Высота',
            angle: 'Radians|Радианы',
            alpha: 'Opacity|Непрозрачность',
            glow: 'Glow|Свечение',
            shadow: 'Shadow|Тень',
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
            ['scale', 'Scale|Масштаб'],
            ['offset', 'Offset|Смещение'],
          ])
            transform.append(
              entryControl(limit, key + '-' + property, current[property], v =>
                update(key, { ...current, [property]: v }),
              ),
            )
        }
      }
      transform.append(
        node(
          'small',
          tr(
            'Type a number or a state name. A field uses a column such as playObject.x.|Введи число, имя состояния или столбца поля, например playObject.x.',
          ),
        ),
      )
      const order = group('Drawing order|Порядок отрисовки')
      const move = direction =>
        edit(p => {
          const [moved] = p.graphics.splice(index, 1)
          p.graphics.splice(index + direction, 0, moved)
        })
      const back = button(tr('Backward|Назад'), () => move(-1), 'outline')
      const front = button(tr('Forward|Вперёд'), () => move(1), 'outline')
      back.disabled = index === 0
      front.disabled = index === doc.project.graphics.length - 1
      order.append(row(back, front))
    }
    const ops = group()
    const copy = button(tr('Duplicate|Копия'), duplicate, 'outline', 'clone')
    copy.id = 'clone'
    const remove = button(tr('Remove|Убрать'), erase, 'danger', 'delete')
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
      'Actions|Действия',
      'Press a key in a binding to replace it. Escape cancels. Action order defines the bits in a replay.|Нажми клавишу в поле привязки. Escape отменяет ввод. Порядок действий задаёт биты в записи.',
    )
    if (!doc.project.actions.length)
      intro.append(
        node(
          'small',
          tr('This game only uses pointer input.|В игре используется только указатель.'),
        ),
      )
    for (const [i, a] of doc.project.actions.entries()) {
      const card = group(a.label)
      card.append(node('span', 'ACT_' + a.id + ' · ' + (1 << i), 'binding'))
      const b = button(
        a.keys.join(' / ') || tr('Choose a key|Выбрать клавишу'),
        () => {
          b.focus()
          b.textContent = tr('Press a key…|Нажми клавишу…')
        },
        'outline',
      )
      b.dataset.action = a.id
      b.onblur = () => (b.textContent = a.keys.join(' / ') || tr('Choose a key|Выбрать клавишу'))
      b.onkeydown = e => {
        if (e.key === 'Tab') return
        e.preventDefault()
        e.stopPropagation()
        if (e.key === 'Escape') {
          b.blur()
          return
        }
        if (doc.project.actions.some((other, j) => i !== j && other.keys.includes(e.code))) {
          notify(tr('That key belongs to another action.|Эта клавиша уже занята.'), true)
          return
        }
        edit(p => {
          p.actions[i].keys = e.key === 'Backspace' ? [] : [e.code]
        })
      }
      card.append(
        b,
        entryControl(
          'Touch|Касание',
          'touch-' + a.id,
          a.touch,
          v =>
            edit(p => {
              p.actions[i].touch = v
            }),
          {
            choices: [
              ['button', 'Button|Кнопка'],
              ['left', 'Left|Влево'],
              ['right', 'Right|Вправо'],
              ['up', 'Up|Вверх'],
              ['down', 'Down|Вниз'],
              ['none', 'Hide|Скрыть'],
            ],
          },
        ),
      )
    }
    const add = button(
      tr('Add an action|Добавить действие'),
      () => api.addAction(),
      'outline',
      'plus',
    )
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
