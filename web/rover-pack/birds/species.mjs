// The birds of the circuits: how each kind is built, painted and how it moves.
//
// All lengths are parts of the length of the bird from beak to tail, which is a little
// more than in nature: one drives past them. `paint` gives
// [colour, gloss] for a place on the bird; the shape asks it for every corner.

const mix = (a, b, t) => a + (b - a) * t
const ease = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
/** Two colours as numbers, mixed. */
export const blend = (a, b, t) => {
  const part = s => Math.round(mix((a >> s) & 255, (b >> s) & 255, Math.max(0, Math.min(1, t))))
  return (part(16) << 16) | (part(8) << 8) | part(0)
}

// What `paint` gets: part, z (0.5 is the tip of the beak, the tail is behind 0), low (0 on the
// back, 1 on the belly), u and v on the arm of the wing (from the body out, from the front
// back), i (0 is the outermost feather, 1 the innermost), t along a feather.

const rock = {
  body({ z, low }) {
    if (z > 0.315) return [blend(0x686c71, 0x7a7e82, low), 0.12]
    if (z > 0.17) {
      const neck = ease(0.17, 0.225, z)
      const plum = blend(0x939598, 0x7e6f86, low)
      return [blend(plum, 0x50666a, neck * (1 - 0.35 * low)), neck]
    }
    if (z < -0.09 && low < 0.45) return [blend(0xa4a6a8, 0xe7e7e5, ease(-0.09, -0.15, z)), 0]
    return [blend(0x8b8d90, 0x95979a, low), 0]
  },
  covert: ({ v, u }) => [v > 0.62 && v < 0.8 && u > 0.12 ? 0x302f2f : 0xa2a4a6, 0],
  primary: ({ i, t }) => [blend(0x949597, 0x424242, ease(0.2, 0.75, t) * (1 - 0.35 * i)), 0],
  secondary: ({ t, i }) => [t > 0.58 && t < 0.84 && i < 0.93 ? 0x302f2f : 0x9c9ea0, 0],
  tail: ({ t }) => [t > 0.72 && t < 0.95 ? 0x313131 : 0x8b8d90, 0],
  under: 0xe8e8e7,
}

const black = (tone, blue) => ({
  body: ({ low }) => [blend(tone, 0x232326, low * 0.5), 0.6],
  covert: () => [blue, 0.8],
  primary: ({ t }) => [blend(blue, 0x101114, t), 0.7],
  secondary: () => [blue, 0.8],
  tail: () => [tone, 0.7],
  under: 0x1d1d20,
})

const plain = {
  long: 0.36,
  fat: 1.12,
  head: 1.06,
  neck: 0.88,
  beak: { long: 0.075, deep: 0.02, hook: 0.25, tone: 0x34343a, tip: 0x4a4a50, cere: 0 },
  eye: { iris: 0xe8772e, size: 0.0135 },
  tail: { long: 0.25, wide: 0.05, fan: 0.62, round: 0.05 },
  wing: { span: 0.92, chord: 1, slim: 0, slots: 0.5 },
  leg: { long: 0.22, thick: 0.0135, toe: 0.1, tone: 0xb8564c, thigh: 1 },
  // Standing: height of the middle of the body, pitch of the body, of the neck.
  stand: { high: 0.285, pitch: 0.4, neck: 0.95 },
  // Ground: reach of a walk (m), stride (m), steps a second, 1 = hops with both feet, head bob.
  walk: { reach: 0.24, stride: 0.13, pace: 2, hops: 0, bob: 1 },
  // Air: beats a second at the start and later, height of a beat, how much it sails, speed.
  fly: { first: 8.5, later: 5.6, high: 1.12, sail: 0.25, speed: 6.4, climb: 2.55 },
  sheen: [0x3a9c78, 0x8c5ca0],
  size: 9,
  apart: 0.62,
}
const kind = (name, more) => {
  const out = { ...plain, ...more, name }
  for (const key of ['beak', 'eye', 'tail', 'wing', 'leg', 'stand', 'walk', 'fly'])
    out[key] = { ...plain[key], ...more[key] }
  return out
}

const crowLike = {
  long: 0.45,
  fat: 0.98,
  head: 1.12,
  beak: { long: 0.105, deep: 0.03, hook: 0.45, tone: 0x1b1b1f, tip: 0x2c2c31 },
  eye: { iris: 0x2a1c14, size: 0.011 },
  tail: { long: 0.27, wide: 0.055, fan: 0.6, round: 0.12 },
  wing: { span: 1.0, chord: 1.08, slots: 1 },
  leg: { long: 0.3, thick: 0.0135, toe: 0.1, tone: 0x202024, thigh: 0.85 },
  stand: { high: 0.365, pitch: 0.36, neck: 0.72 },
  walk: { reach: 0.32, stride: 0.21, pace: 1.7, bob: 0.45 },
  fly: { first: 4.2, later: 3.1, high: 1.02, sail: 0.35, speed: 6, climb: 2.4 },
  sheen: [0x3f6bd8, 0x7a57d0],
  size: 6,
  apart: 0.85,
}
const small = {
  long: 0.195,
  fat: 1.32,
  head: 1.42,
  neck: 0.7,
  beak: { long: 0.07, deep: 0.036, hook: 0.1, tone: 0x57504a, tip: 0x6d655c },
  eye: { iris: 0x1a1210, size: 0.017 },
  tail: { long: 0.3, wide: 0.055, fan: 0.5, round: -0.05 },
  wing: { span: 0.78, chord: 1.05, slots: 0.3 },
  leg: { long: 0.24, thick: 0.011, toe: 0.11, tone: 0x9a7768 },
  stand: { high: 0.315, pitch: 0.5, neck: 0.5 },
  walk: { reach: 0.2, stride: 0.085, pace: 3.6, hops: 1, bob: 0 },
  fly: { first: 13, later: 9.5, high: 1.05, sail: 0.75, speed: 6.2, climb: 2.8 },
  size: 10,
  apart: 0.36,
}

export const SPECIES = {
  pigeon: kind('pigeon', {
    beak: { cere: 0xf1efec },
    paint: rock,
  }),
  // A collared dove, the colour of sand, for quarries and dry land.
  dove: kind('dove', {
    long: 0.345,
    fat: 0.93,
    head: 0.94,
    eye: { iris: 0x8c2a22 },
    tail: { long: 0.29, round: 0.08 },
    leg: { tone: 0xb8505a },
    sheen: [0xe0b8a8, 0xd8a8b8],
    size: 8,
    paint: {
      body({ z, low }) {
        if (z > 0.235 && z < 0.275 && low < 0.8) return [0x24211f, 0]
        if (z > 0.17) return [blend(0xa08a7c, 0xa58e84, low), 0.12]
        if (z < -0.1 && low < 0.5) return [0x94887c, 0]
        return [blend(0x8d7762, 0xa4907f, ease(0.3, 0.8, low)), 0]
      },
      covert: ({ v }) => [blend(0x988069, 0x928d8a, v), 0],
      primary: ({ i }) => [blend(0x57493f, 0x8a7c70, i * 0.6), 0],
      secondary: ({ t }) => [blend(0x8d8178, 0x776b62, t), 0],
      tail: ({ t, f }) => [t > 0.62 && Math.abs(f) > 0.25 ? 0xded8d0 : 0x8a7a6b, 0],
      under: 0xc6bbad,
    },
  }),
  gull: kind('gull', {
    long: 0.42,
    fat: 1,
    head: 1.1,
    beak: { long: 0.1, deep: 0.026, hook: 0.55, tone: 0xf2bd2e, tip: 0xe0a51f, spot: 0xd8372a },
    eye: { iris: 0xf0dd8a, size: 0.0105 },
    tail: { long: 0.22, wide: 0.055, fan: 0.62, round: 0.02 },
    wing: { span: 1.14, chord: 0.88, slim: 1, slots: 0.12 },
    leg: { long: 0.29, thick: 0.0125, toe: 0.095, tone: 0xe2a39a, web: 1, thigh: 0.72 },
    stand: { high: 0.355, pitch: 0.2, neck: 1.05 },
    walk: { reach: 0.3, stride: 0.19, pace: 1.6, bob: 0.3 },
    fly: { first: 3.9, later: 2.6, high: 0.95, sail: 0.75, speed: 6.2, climb: 2.4 },
    size: 6,
    apart: 0.85,
    paint: {
      body: ({ z, low }) => [
        z < 0.15 && z > -0.13 && low < 0.36 ? 0x8f9ba7 : blend(0xe9ebea, 0xd9dddf, low * low),
        0,
      ],
      covert: ({ v, u }) => [v < 0.1 && u < 0.9 ? 0xdfe3e5 : 0x8a96a3, 0],
      primary({ i, t }) {
        if (i < 0.55 && t > 0.93) return [0xf4f4f2, 0]
        if (i < 0.18 && t > 0.7 && t < 0.86) return [0xf4f4f2, 0]
        const from = 0.32 + i * 0.75
        return [t > from ? 0x1c1d21 : 0x8f9ba7, 0]
      },
      secondary: ({ t }) => [t > 0.8 ? 0xe9ebea : 0x8a96a3, 0],
      tail: () => [0xe9ebe9, 0],
      under: 0xdfe3e5,
    },
  }),
  crow: kind('crow', { ...crowLike, paint: black(0x2b2826, 0x262526) }),
  // The grey crow of cold countries.
  hoodie: kind('hoodie', {
    ...crowLike,
    long: 0.43,
    paint: {
      ...black(0x1f1b17, 0x1b1916),
      body({ z, low }) {
        const bib = z > 0.235 - 0.06 * ease(0.6, 0.95, low)
        return bib ? [0x1a1a1d, 0.6] : [blend(0x7a7773, 0x85817b, low), 0]
      },
    },
  }),
  magpie: kind('magpie', {
    ...crowLike,
    long: 0.34,
    fat: 1.02,
    head: 1.08,
    beak: { ...crowLike.beak, long: 0.085, deep: 0.026 },
    tail: { long: 0.62, wide: 0.05, fan: 0.42, round: 0.42 },
    wing: { span: 0.86, chord: 1.05, slots: 0.8 },
    stand: { high: 0.375, pitch: 0.3, neck: 0.8 },
    fly: { first: 6, later: 4.6, high: 1.05, sail: 0.45, speed: 5.8, climb: 2.5 },
    sheen: [0x1fa08c, 0x3a5fe0],
    size: 5,
    paint: {
      body({ z, low }) {
        if (z < 0.13 && z > -0.13 && low > 0.52) return [0xf5f5f2, 0]
        return [0x17171a, 0.5]
      },
      covert: ({ u, v }) => [u < 0.3 && v < 0.75 ? 0xf5f5f2 : 0x14202c, u < 0.3 ? 0 : 0.9],
      primary: ({ t, i }) => [
        t > 0.25 && t < 0.8 && i < 0.8 ? 0xe9ebe9 : 0x12161c,
        t > 0.8 ? 0.8 : 0.2,
      ],
      secondary: () => [0x12284a, 1],
      tail: ({ t }) => [blend(0x10352f, 0x1a1f3c, t), 1],
      under: 0x24262c,
    },
  }),
  sparrow: kind('sparrow', {
    ...small,
    paint: {
      body({ z, low }) {
        if (z > 0.31 && low < 0.2) return [0x66635f, 0]
        if (z > 0.23 && low > 0.7) return [0x241f1c, 0]
        if (z > 0.41) return [0x2b2521, 0]
        if (z > 0.27) return [low < 0.45 ? 0x74421f : 0xc9c2b6, 0]
        if (z < -0.08 && low < 0.5) return [0x8f8478, 0]
        return [blend(0x7a5434, 0xb8ad9e, ease(0.38, 0.62, low)), 0]
      },
      covert: ({ v, u }) => [v > 0.62 && v < 0.8 ? 0xefe6d8 : blend(0x8a5631, 0x6b4327, u), 0],
      primary: ({ t }) => [blend(0x6a5240, 0x463a31, t), 0],
      secondary: ({ t }) => [t > 0.84 ? 0xb88f66 : 0x54402f, 0],
      tail: () => [0x5a493c, 0],
      under: 0xc9bfb2,
    },
  }),
  bullfinch: kind('bullfinch', {
    ...small,
    long: 0.21,
    fat: 1.42,
    beak: { long: 0.05, deep: 0.042, hook: 0.35, tone: 0x1d1c1f, tip: 0x29282b },
    leg: { ...small.leg, tone: 0x5b4640 },
    sheen: [0x3a55a0, 0x5a4a90],
    size: 9,
    apart: 0.4,
    paint: {
      body({ z, low }) {
        if (z > 0.315 && (low < 0.5 || z > 0.385)) return [0x15161b, 0.5]
        if (z < -0.08) return [low < 0.5 ? 0xf6f6f4 : 0xf0ecea, 0]
        if (low < 0.42) return [0x8794a3, 0]
        return [blend(0xe0573f, 0xdc6a55, ease(0.2, -0.05, z)), 0]
      },
      covert: ({ v }) => [v > 0.62 && v < 0.82 ? 0xeef0f0 : v < 0.6 ? 0x808d9c : 0x1a1c24, 0.2],
      primary: () => [0x191b22, 0.4],
      secondary: () => [0x181a24, 0.6],
      tail: () => [0x15171f, 0.6],
      under: 0xdfe1e2,
    },
  }),
}

const PLACES = [
  // Garden Quay: a town by the water.
  { sails: 'pigeon', park: 'pigeon', glass: 'pigeon', pier: 'gull' },
  { beach: 'gull', pit: 'dove', pier: 'gull', cliff: 'gull' },
  { forest: 'crow', fern: 'magpie', cliff: 'crow' },
  { lights: 'bullfinch', ice: 'hoodie', slush: 'sparrow' },
  { dock: 'gull', market: 'pigeon', cliff: 'gull' },
  // The fair on the snow.
  {},
]
const REST = ['pigeon', 'gull', 'crow', 'bullfinch', 'gull', 'bullfinch']

/** Which birds live at a circuit. */
export function species({ region = 0, theme } = {}) {
  return SPECIES[PLACES[region]?.[theme] ?? REST[region] ?? 'pigeon']
}

/** What circles high above some circuits: [kind, how many], or null. */
export function above({ region = 0, theme, id = 0 } = {}, dark = false) {
  if (theme === 'tunnel') return null
  if (region === 1 || theme === 'pier' || theme === 'dock') return ['gull', 9]
  if (region === 0) return dark ? null : ['swift', 14]
  if (region === 2) return id % 2 ? null : ['buzzard', 2]
  return null
}
