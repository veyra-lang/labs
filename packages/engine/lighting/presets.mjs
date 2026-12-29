// Parameters are normalized to [0, 1]. Zero bypasses an effect. The time
// channel is supplied separately so both halves always see the same instant.
export const channels = Object.freeze([
  'noise',
  'normal',
  'roughness',
  'scattering',
  'environment',
  'shadows',
  'occlusion',
  'reflection',
  'particles',
  'shafts',
  'bloom',
  'focus',
  'blur',
  'grade',
  'vignette',
  'grain',
])
export const qualities = Object.freeze({
  economy: Object.freeze({
    scale: 2,
    pixels: 960000,
    shadow: 768,
    taps: 8,
    rays: 8,
    neighbours: 6,
    lens: 6,
    mirror: 0.36,
    field: 0.45,
    dust: 200,
  }),
  balanced: Object.freeze({
    scale: 2,
    pixels: 2100000,
    shadow: 1536,
    taps: 20,
    rays: 16,
    neighbours: 10,
    lens: 10,
    mirror: 0.58,
    field: 0.6,
    dust: 560,
  }),
  cinema: Object.freeze({
    scale: 3,
    pixels: 3350000,
    shadow: 3072,
    taps: 32,
    rays: 32,
    neighbours: 18,
    lens: 18,
    mirror: 0.9,
    field: 0.85,
    dust: 1200,
  }),
})

export const looks = Object.freeze({
  honey: Object.freeze({
    name: 'Honey hour',
    tint: 0xffd697,
    sun: 0xffdeba,
    upper: 0x456377,
    lower: 0xe0a26a,
    fill: 0x719fbb,
    key: 5.0,
    ambient: 0.46,
    exposure: 0.88,
    fog: 0x757273,
    air: 0xffca8c,
    sunDir: [-0.59, 0.36, -0.88],
    speed: 0.67,
    style: 1,
  }),
  blue: Object.freeze({
    name: 'Blue hour',
    tint: 0x799ffe,
    sun: 0xadceff,
    upper: 0x1d3f5b,
    lower: 0x6a83a8,
    fill: 0xffc28e,
    key: 2.5,
    ambient: 0.43,
    exposure: 1.05,
    fog: 0x39506d,
    air: 0xabc4ff,
    sunDir: [0.39, 0.31, -0.85],
    speed: 0.37,
    style: -1,
  }),
  storm: Object.freeze({
    name: 'After rain',
    tint: 0x8dbabb,
    sun: 0xd4eae6,
    upper: 0x19404d,
    lower: 0xabc4bd,
    fill: 0x91ceff,
    key: 2.9,
    ambient: 0.52,
    exposure: 0.95,
    fog: 0x3e6069,
    air: 0xa1d8d0,
    sunDir: [-0.71, 0.27, -0.82],
    speed: 1.18,
    style: 0,
  }),
})

function preset(values) {
  return Object.freeze(Object.fromEntries(channels.map((id, i) => [id, values[i]])))
}
export const presets = Object.freeze({
  honey: preset([
    0.88, 0.61, 0.8, 0.82, 0.76, 0.68, 0.67, 0.81, 0.58, 0.53, 0.42, 0.49, 0.43, 0.67, 0.42, 0.22,
  ]),
  blue: preset([
    0.8, 0.72, 0.69, 0.97, 0.68, 0.55, 0.72, 0.92, 0.49, 0.68, 0.6, 0.54, 0.31, 0.53, 0.51, 0.22,
  ]),
  storm: preset([
    1, 0.83, 0.97, 0.56, 0.92, 0.91, 0.85, 0.98, 0.83, 0.79, 0.27, 0.39, 0.63, 0.48, 0.54, 0.27,
  ]),
})

export function resolveLighting(name = 'honey', overrides = {}) {
  if (!Object.hasOwn(presets, name)) throw RangeError('Choose a known lighting preset.')
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides))
    throw TypeError('Expected an object with named lighting controls.')
  for (const [id, value] of Object.entries(overrides)) {
    if (!channels.includes(id)) throw RangeError('Unknown lighting channel ' + id)
    checkChannel(id, value)
  }
  return { ...presets[name], ...overrides }
}
export function checkChannel(id, value) {
  if (!Number.isFinite(value) || value < 0 || value > 1)
    throw RangeError(id + ' needs a number from 0 to 1.')
  return value
}
export function lightingSize(width, height, ratio = 1, quality = 'balanced') {
  const q = Object.hasOwn(qualities, quality) && qualities[quality]
  if (!q || ![width, height, ratio].every(x => Number.isFinite(x) && x > 0 && x <= 32768))
    throw RangeError('Invalid render size or quality tier.')
  const scale = Math.min(
    q.scale,
    Math.max(quality === 'cinema' ? 1.65 : 1, ratio),
    Math.sqrt(q.pixels / (width * height)),
    4096 / width,
    4096 / height,
  )
  return [Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale))]
}

const literal = n => (Number.isInteger(n) ? n + '.0' : String(n))
export function lightingSource({
  preset = 'honey',
  values = {},
  speed = looks[preset]?.speed,
} = {}) {
  const cfg = resolveLighting(preset, values)
  if (!Number.isFinite(speed) || Math.abs(speed) > 32) throw RangeError('Invalid angular speed.')
  return [
    '// All amounts are between 0.0 and 1.0.',
    ...channels.map(id => 'state ' + id + ' = ' + literal(cfg[id])),
    'state orbit = 0.0',
    '',
    'pub fn frame(seconds: real) {',
    '    orbit = seconds * ' + literal(speed),
    '}',
    '',
  ].join('\n')
}
