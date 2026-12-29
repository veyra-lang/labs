import { colours, palettes, scheme, swatches } from '../../packages/engine/appearance.mjs'

const titles = {
  sky: 'Sky',
  horizon: 'Horizon',
  sun: 'Sun',
  shade: 'Shade',
  surface: 'Surface',
  accent: 'Accent',
}
const names = { linen: 'Linen', lagoon: 'Lagoon', violet: 'Violet' }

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

  const background = section(host, 'Background')
  background.id = 'sceneLook'
  background.append(
    field(
      'backdrop',
      'Setting',
      backdrop,
      next =>
        edit(l => {
          l.appearance = { ...l.appearance, backdrop: next }
        }),
      {
        choices: [
          ['classic', level.mode === '2d' ? 'Valley' : 'Harbour'],
          ['city', 'Skyline'],
          ['draft', 'Drafting table'],
          ['plain', 'Solid colour'],
          ['transparent', 'Transparent'],
        ],
      },
    ),
  )

  if (backdrop === 'transparent')
    background.append(
      element(
        'p',
        'The checkerboard marks empty space. Export a snapshot for a transparent PNG.',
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
      if (key === 'sky' && backdrop === 'plain') label = 'Colour'
      if (key === 'horizon' && ['plain', 'transparent'].includes(backdrop)) label = 'Fill light'
      if (key === 'surface' && backdrop === 'classic') label = 'Water'
      if (key === 'surface' && backdrop === 'city') label = 'Glass'
      if (key === 'surface' && backdrop === 'draft') label = 'Lines'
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
        'Use theme colours',
        () =>
          edit(l => {
            l.appearance = { backdrop }
          }),
        'reset',
      ),
    )

  const shot = section(host, 'Game camera')
  const note = camera
    ? camera.mode === 'fixed'
      ? 'A fixed camera keeps this centre during play. Check that the entire route fits.'
      : 'The camera follows the player using this angle and zoom.'
    : 'Pan, orbit or zoom the scene, then save the view for play and export.'
  shot.append(
    element('p', tr(note), 'note'),
    action('saveShot', camera ? 'Update from view' : 'Use current view', api.saveShot, 'focus'),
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
    setting('mode', 'Tracking', {
      choices: [
        ['fixed', 'Fixed'],
        ['follow', 'Follow'],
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
        element('p', 'Camera angles apply in WebGL. This preview uses a fixed projection.', 'note'),
      )
    shot.append(
      setting('yaw', 'Yaw °', { min: -180, max: 180, step: 'any' }),
      setting('pitch', 'Pitch °', { min: 8, max: 85, step: 'any' }),
    )
  }
  shot.append(setting('zoom', 'Zoom', { min: 0.15, max: 8, step: 'any' }))
  const controls = element('div', null, 'savedCameraActions')
  controls.append(
    action('showShot', 'Restore view', api.showShot),
    action(
      'clearShot',
      'Default',
      () =>
        edit(l => {
          delete l.shot
        }),
      'reset',
    ),
  )
  shot.append(controls)
}
