import { colours, palettes, scheme, swatches } from '../../packages/engine/appearance.mjs'

const titles = {
  sky: 'Sky|Небо',
  horizon: 'Horizon|Горизонт',
  sun: 'Sun|Солнце',
  shade: 'Shade|Тень',
  surface: 'Surface|Поверхность',
  accent: 'Accent|Акцент',
}
const names = { linen: 'Linen|Лён', lagoon: 'Lagoon|Лагуна', violet: 'Violet|Сирень' }

export function appearancePanel(api, host, { section, field, element, button }) {
  const { doc, tr, commit } = api
  const level = doc.level
  const palette = colours(level)
  const { backdrop } = palette
  const camera = level.shot
  const edit = change =>
    commit((_, next) => {
      change(next)
    })
  const action = (id, title, run, glyph) => {
    const control = button(tr(title), run, glyph, 'bordered')
    control.id = id
    control.disabled = api.playing
    return control
  }

  const background = section(host, 'Background|Окружение')
  background.id = 'sceneLook'
  background.append(
    field(
      'backdrop',
      'Setting|Фон',
      backdrop,
      next =>
        edit(l => {
          l.appearance = { ...l.appearance, backdrop: next }
        }),
      {
        choices: [
          ['classic', tr(level.mode === '2d' ? 'Valley|Долина' : 'Harbour|Залив')],
          ['city', tr('Skyline|Город')],
          ['draft', tr('Drafting table|Чертёж')],
          ['plain', tr('Solid colour|Один цвет')],
          ['transparent', tr('Transparent|Прозрачный')],
        ],
      },
    ),
  )

  if (backdrop === 'transparent')
    background.append(
      element(
        'p',
        tr(
          'The checkerboard marks empty space. Export a snapshot for a transparent PNG.|Клетки обозначают пустоту. Прозрачность сохранится в снимке PNG.',
        ),
        'note',
      ),
    )

  const visible = swatches.filter(key => {
    if (backdrop === 'transparent' || backdrop === 'plain')
      return (
        (backdrop === 'plain' && key === 'sky') ||
        (level.mode === '3d' && ['sun', 'horizon', 'shade'].includes(key))
      )
    return true
  })
  if (visible.length) {
    const row = element('div', null, 'paletteOptions')
    for (const [name, colors] of Object.entries(palettes)) {
      const sample = action('palette-' + name, names[name], () =>
        edit(l => {
          l.appearance = { backdrop, ...scheme(colors) }
        }),
      )
      const preview = element('span')
      preview.setAttribute('aria-hidden', 'true')
      for (const color of colors) {
        const swatch = element('i')
        swatch.style.backgroundColor = color
        preview.append(swatch)
      }
      sample.prepend(preview)
      sample.setAttribute(
        'aria-pressed',
        String(swatches.every((key, index) => palette[key] === colors[index])),
      )
      row.append(sample)
    }
    const colors = element('div', null, 'sceneSwatches')
    for (const key of visible) {
      let label = titles[key]
      if (key === 'sky' && backdrop === 'plain') label = 'Colour|Цвет'
      if (key === 'horizon' && ['plain', 'transparent'].includes(backdrop))
        label = 'Fill light|Подсветка'
      if (key === 'surface' && backdrop === 'classic') label = 'Water|Вода'
      if (key === 'surface' && backdrop === 'city') label = 'Glass|Стекло'
      if (key === 'surface' && backdrop === 'draft') label = 'Lines|Линии'
      const slot = field(
        'tone-' + key,
        label,
        palette[key],
        value =>
          edit(l => {
            l.appearance = { backdrop, ...l.appearance, [key]: value }
          }),
        { type: 'color' },
      )
      colors.append(slot)
    }
    background.append(row, colors)
  }
  if (swatches.some(key => level.appearance?.[key]))
    background.append(
      action(
        'clearPalette',
        'Use theme colours|Цвета освещения',
        () =>
          edit(l => {
            l.appearance = { backdrop }
          }),
        'reset',
      ),
    )

  const shot = section(host, 'Game camera|Камера игры')
  const note = camera
    ? camera.mode === 'fixed'
      ? 'A fixed camera keeps this centre during play. Check that the entire route fits.|Камера останется на месте. Проверь, что весь маршрут помещается в кадр.'
      : 'The camera follows the player using this angle and zoom.|Камера следует за героем с выбранным ракурсом и масштабом.'
    : 'Pan, orbit or zoom the scene, then save the view for play and export.|Сдвинь, поверни или приблизь сцену и сохрани ракурс для игры и экспорта.'
  shot.append(
    element('p', tr(note), 'note'),
    action(
      'saveShot',
      camera ? 'Update from view|Обновить из сцены' : 'Use current view|Сохранить ракурс',
      api.saveShot,
      'focus',
    ),
  )
  if (!camera) return
  const setting = (key, title, options) =>
    field(
      'shot-' + key,
      title,
      camera[key],
      value =>
        edit(l => {
          l.shot[key] = value
        }),
      options,
    )
  shot.append(
    setting('mode', 'Tracking|Режим', {
      choices: [
        ['fixed', tr('Fixed|На месте')],
        ['follow', tr('Follow|За героем')],
      ],
    }),
  )
  if (camera.mode === 'fixed') {
    const center = element('div', null, 'vector')
    for (const key of level.mode === '2d' ? ['x', 'y'] : ['x', 'y', 'z'])
      center.append(setting(key, key.toUpperCase(), { min: -100000, max: 100000, step: 'any' }))
    shot.append(center)
  }
  if (level.mode === '3d') {
    if (api.view.path !== 'WebGL 2')
      shot.append(
        element(
          'p',
          tr(
            'Camera angles apply in WebGL. This preview uses a fixed projection.|Поворот виден в WebGL. Сейчас доступна фиксированная проекция.',
          ),
          'note',
        ),
      )
    shot.append(
      setting('yaw', 'Yaw °|Поворот °', { min: -180, max: 180, step: 'any' }),
      setting('pitch', 'Pitch °|Наклон °', { min: 8, max: 85, step: 'any' }),
    )
  }
  shot.append(setting('zoom', 'Zoom|Масштаб', { min: 0.15, max: 8, step: 'any' }))
  const controls = element('div', null, 'savedCameraActions')
  controls.append(
    action('showShot', 'Restore view|Показать', api.showShot),
    action(
      'clearShot',
      'Default|Сбросить',
      () =>
        edit(l => {
          delete l.shot
        }),
      'reset',
    ),
  )
  shot.append(controls)
}
