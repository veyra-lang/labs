import { referenceField } from './object-reference.mjs'
import { appearancePanel } from './appearance.mjs'
import { icon } from './icons.mjs'
import { family } from './document.mjs'
import { events, actionSource, hasDepthMotion } from '../../packages/engine/scene.mjs'
import { veyraCode } from '../lab/highlight.mjs'
import { assetInfo } from '../../packages/engine/assets/index.mjs'

export const labels = {
  group: 'Group|Группа',
  player: 'Player|Персонаж',
  floor: 'Platform|Платформа',
  light: 'Light|Огонёк',
  portal: 'Goal|Финиш',
  hazard: 'Spikes|Шипы',
  pad: 'Spring|Пружина',
  flag: 'Checkpoint|Чекпоинт',
  switch: 'Switch|Кнопка',
  door: 'Gate|Барьер',
  tree: 'Tree|Дерево',
  grass: 'Grass|Куст',
  wall: 'Wall|Стена',
  decor: 'Wind vane|Вертушка',
}
export const effectNames = {
  JUMPED: 'Jump|Прыжок',
  LANDED: 'Landing|Приземление',
  COLLECTED: 'Light collected|Огонёк собран',
  RESPAWNED: 'Return to checkpoint|Возврат к чекпоинту',
  LAUNCHED: 'Spring launch|Пружина',
  SAVED: 'Checkpoint reached|Новый чекпоинт',
  OPENED: 'Switch pressed|Кнопка нажата',
  FINISHED: 'Goal reached|Финиш',
  LOCKED: 'Lights missing|Не хватает огоньков',
}
export const hints = {
  group:
    'Move all children together. They inherit motion from their parent.|Перемещай дочерние объекты вместе. Они двигаются вслед за родителем.',
  player:
    'Move with A and D. Hold Space for a longer jump. In 3D, W and S change depth.|A и D для движения. Зажми пробел для длинного прыжка. В 3D клавиши W и S меняют глубину.',
  floor:
    'Y marks the top. Add motion to carry the player or a group of objects.|Y задаёт высоту верхней грани. Задай движение, чтобы везти игрока или группу объектов.',
  light:
    'The player must collect every light to unlock the goal.|Для победы нужно собрать все огоньки.',
  portal: 'Reach this arch after collecting all the lights.|Пройди через арку, собрав все огоньки.',
  hazard:
    'Touching a spike returns the player to the last checkpoint.|После касания игрок вернётся к последнему чекпоинту.',
  pad: 'Step on the spring to launch upwards. Force sets the takeoff speed.|Пружина подбрасывает вверх. Сила задаёт скорость отрыва.',
  flag: 'After a fall, start here with all collected lights.|После падения игрок начнёт здесь с уже собранными огоньками.',
  switch:
    'Step on this switch to open all gates on its channel.|Встань на кнопку, чтобы снять все барьеры на её канале.',
  door: 'Blocks passage until a switch on the same channel is pressed.|Перекрывает путь, пока не нажата кнопка того же канала.',
  tree: 'Scenery. The player can walk through its branches.|Декорация. Через ветки можно пройти.',
  grass: 'Scenery. Place it next to a path or a ledge.|Декорация для тропинки или края скалы.',
  wall: 'Solid on every side. Y marks the bottom of the wall.|Твёрдая со всех сторон. Y задаёт нижнюю грань стены.',
  decor: 'A spinning marker for a windy ledge.|Вращающийся ориентир на краю скалы.',
}
const actions = {
  award: 'Add points|Добавить очки',
  open: 'Open channel|Открыть канал',
  launch: 'Launch upwards|Подбросить',
  speed: 'Set speed|Задать скорость',
  gravity: 'Set gravity|Задать гравитацию',
  enable: 'Show object|Вернуть объект',
  disable: 'Hide object|Скрыть объект',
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
        if (typeof value === 'number' && !Number.isFinite(next))
          throw Error(tr('Enter a number.|Введи число.'))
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
    const rename = handle('name', 'Name|Имя')
    const note =
      art && n.kind === 'decor'
        ? 'Scenery. The player can pass through it.|Декорация. Игрок может проходить сквозь неё.'
        : mobile() && n.kind === 'player'
          ? 'Use the on-screen pad to move. Hold Jump to clear a longer gap.|Кнопки задают направление. Удерживай прыжок, чтобы пролететь дальше.'
          : hints[n.kind]
    if (art && n.kind === 'decor')
      kind.lastChild.textContent = tr(art.kind === 'glb' ? 'Model|Модель' : 'Sprite|Спрайт')
    first.append(kind, rename, referenceField(n.id, tr), element('p', tr(note), 'note'))
    if (n.kind !== 'group') {
      const install = button(
        tr(art ? 'Change artwork|Сменить вид' : 'Use PNG, GLB or glTF|Назначить PNG, GLB или glTF'),
        () => api.artwork(true),
        'art',
        'bordered',
      )
      install.id = 'chooseArt'
      install.disabled = api.playing
      if (art) {
        const actions = element('div', null, 'actions')
        const detach = button(tr('Restore original|Исходный вид'), api.detachArtwork, 'reset')
        detach.id = 'detachArt'
        detach.disabled = api.playing
        actions.append(install, detach)
        first.append(element('strong', art.name, 'attachedName'), actions)
        const clips = assetInfo(art).clips
        if (clips.length) {
          const edit = button(
            tr(n.clip ? 'Edit animation|Настроить анимацию' : 'Enable animation|Включить анимацию'),
            api.editClip,
            null,
            'bordered',
          )
          edit.id = 'editClip'
          edit.disabled = api.playing
          first.append(edit)
        }
        const box = section(host, 'Artwork transform|Вид объекта')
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
        box.append(change('scale', 'Scale|Масштаб', 1, { min: 0.05, max: 12, step: 0.05 }))
        const angles = element('div', null, 'vector')
        const flat = l.mode === '2d' && art.kind === 'png'
        if (flat) angles.style.gridTemplateColumns = '1fr'
        for (const axis of flat ? ['Z'] : ['X', 'Y', 'Z'])
          angles.append(
            change('rotation' + axis, flat ? 'Angle °|Поворот °' : axis + ' °', 0, {
              min: -360,
              max: 360,
              step: 5,
            }),
          )
        box.append(
          angles,
          element(
            'p',
            tr(
              'Rotation and scale affect only the artwork. Collision bounds stay fixed.|Поворот и масштаб меняют только изображение. Границы столкновений остаются прежними.',
            ),
            'note',
          ),
        )
      } else first.append(install)
    }
    const jump = button(
      tr('Background and camera|Окружение и камера'),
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
    const box = section(host, 'Position in metres|Положение в метрах')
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
        field('parent', 'Parent|Родитель', n.parent ?? '', v => api.reparent(v || null), {
          choices: [['', tr('Scene|Сцена')], ...parents.map(o => [o.id, o.name + ' · ' + o.id])],
        }),
      )
    if (n.kind !== 'player' && n.kind !== 'group') {
      const dims = section(host, 'Size in metres|Размер в метрах')
      dims.append(
        vector([
          ['width', 'Width|Ширина'],
          ['height', 'Height|Высота'],
          ['depth', 'Depth|Глубина'],
        ]),
      )
    }
    if (!art && n.kind !== 'group' && n.kind !== 'decor')
      box.append(handle('color', 'Colour|Цвет', { type: 'color' }))
    if (n.kind === 'pad') box.append(handle('force', 'Force|Сила', { min: 1, max: 40 }))
    if (n.kind === 'door' || n.kind === 'switch')
      box.append(handle('channel', 'Channel|Канал', { step: 1, min: 0, max: 15 }))
    if (n.kind !== 'player') {
      const move = section(host, 'Motion|Движение')
      const keepZ = l.mode === '2d' && hasDepthMotion(n)
      if (keepZ) {
        move.append(
          element(
            'p',
            tr(
              n.track
                ? 'Depth keys are saved. The game follows the X and Y coordinates.|Ключи по глубине сохранены. Игра учитывает движение по X и Y.'
                : 'This object moves along Z. Its motion is paused in 2D.|Объект движется по Z. В режиме 2D это движение приостановлено.',
            ),
            'note',
          ),
        )
        const resume = button(
          tr('Switch to 3D to edit|Изменить в 3D'),
          () => api.setView('3d'),
          null,
          'bordered',
        )
        resume.id = 'editDepth'
        resume.disabled = api.playing
        move.append(resume)
      } else {
        const path = button(
          tr(n.track ? 'Edit keyframes|Изменить кадры' : 'Animate with keys|Задать ключевые кадры'),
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
                tr(' keys · | кадр. · ') +
                (n.track.keys.at(-1).frame / 120).toFixed(2) +
                tr(' s| с'),
              'note',
            ),
          )
        } else
          move.append(
            handle('axis', 'Axis|Ось', {
              choices: [
                ['none', tr('Static|На месте')],
                ['x', 'X'],
                ['y', 'Y'],
                ...(l.mode === '3d' ? [['z', 'Z']] : []),
              ],
            }),
          )
        if (n.axis !== 'none') {
          move.append(
            handle('travel', 'Range · m|Размах · м', { min: 0, max: 48 }),
            handle('duration', 'Cycle · s|Цикл · с', { min: 0.5, max: 180 }),
            handle('phase', 'Phase · 0 to 1|Фаза · 0–1', { min: 0, max: 1, step: 0.05 }),
          )
        }
      }
      const row = section(host)
      row.classList.add('actions')
      row.setAttribute('role', 'group')
      row.setAttribute('aria-label', tr('Object actions|Действия с объектом'))
      for (const [text, fn, glyph, cls] of [
        ['Duplicate|Копия', api.duplicate, 'clone'],
        ['Keep group|В набор', api.keepGroup, 'save'],
        ['Delete|Удалить', api.remove, 'delete', 'danger'],
      ]) {
        const b = button(tr(text), fn, glyph, cls)
        b.disabled = api.playing
        b.id = 'act-' + glyph
        row.append(b)
      }
    }
    const play = section(host, 'Player physics|Физика игрока')
    play.append(
      global('speed', 'Run · m/s|Бег · м/с', { min: 0.25, max: 36 }),
      global('jump', 'Jump · m/s|Прыжок · м/с', { min: 1, max: 40 }),
      global('gravity', 'Gravity · m/s²|Тяжесть · м/с²', { min: 1, max: 80 }),
      global('fall', 'Reset below|Падение ниже'),
    )
    const scene = section(host, 'Scene|Сцена')
    scene.append(
      global('theme', 'Light|Освещение', {
        choices: [
          ['morning', tr('Morning|Утро')],
          ['dusk', tr('Sunset|Закат')],
          ['midnight', tr('Night|Ночь')],
        ],
      }),
      global('camera', 'View width|Поле зрения', { min: 4, max: 160 }),
      field('mode', 'View|Вид', l.mode, v => api.setView(v), {
        choices: [
          ['3d', '3D'],
          ['2d', '2D'],
        ],
      }),
    )
    if (l.projection === 'xy') {
      const depth = element(
        'p',
        tr(
          '2D keeps depth motion in the project. Switch to 3D to use it again.|Движение по глубине сохранено в проекте. Вернись в 3D, чтобы включить его.',
        ),
        'note',
      )
      depth.id = 'preserved-depth'
      scene.append(depth)
    }
    appearancePanel(api, host, { section, field, element, button })
    const health = section(host, 'During play|Во время игры')
    const text = element('p', null, 'note')
    text.id = 'runtime'
    health.append(text)
    if (api.playing)
      first.append(
        element(
          'p',
          tr(
            'Stop play to edit objects. Script changes can run live.|Останови игру для правки объектов. Код можно менять на ходу.',
          ),
          'note',
        ),
      )
    host.scrollTop = scroll
  }
  function rules() {
    const host = $('rules')
    host.replaceChildren()
    const list = section(host, 'Event rules|Действия по событиям')
    list.append(
      element(
        'p',
        tr(
          'Rules compile into the game. Your script runs after these actions.|Правила компилируются вместе с игрой. Код выполняется после них.',
        ),
        'note',
      ),
    )
    const name = id => doc.level.nodes.find(v => v.id === id)?.name
    doc.level.actions.forEach((v, i) => {
      const box = element('div', null, 'action')
      box.append(
        element('strong', tr(effectNames[v.when]) + (v.source ? ' · ' + name(v.source) : '')),
        element('p', tr(actions[v.do]) + ' ' + (v.target ? name(v.target) : v.value)),
      )
      const remove = button(
        tr('Remove|Убрать'),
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
    const form = section(host, 'New rule|Новое правило')
    const rule = { when: 'COLLECTED', source: '', do: 'award', value: 50 }
    const source = element('div'),
      target = element('div')
    const chooseSource = () => {
      rule.source = ''
      const choices = [
        ['', tr('Any|Любой')],
        ...doc.level.nodes
          .filter(n => sourceKinds[rule.when].includes(n.kind))
          .map(n => [n.id, n.name]),
      ]
      source.replaceChildren(
        field('from', 'Object|Объект', '', v => (rule.source = v), { choices }),
      )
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
          ? field('target', 'Target|Цель', rule.target ?? '', v => (rule.target = v), { choices })
          : field(
              'amount',
              rule.do === 'open' ? 'Channel|Канал' : 'Value|Значение',
              rule.value,
              v => (rule.value = v),
              { step: rule.do === 'award' || rule.do === 'open' ? 1 : 0.25 },
            ),
      )
    }
    const add = button(
      tr('Add rule|Добавить правило'),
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
        'When|Когда',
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
        'Then|Тогда',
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
    const code = section(host, 'Generated Veyra|Получившийся код')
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
    if (!count) list.append(element('p', tr('No matches|Ничего не найдено'), 'muted'))
    list.scrollTop = top
    $('count').textContent = count + ' / ' + doc.level.nodes.length
  }
  return { tree, rules, inspect }
}
