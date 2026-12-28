import { readFileSync as read } from 'node:fs'

export const extensions = {
  Veyra: 'vey',
  Rust: 'rs',
  TypeScript: 'ts',
  'C++': 'cpp',
  Go: 'go',
  Python: 'py',
}
export const languages = Object.keys(extensions).slice(1)

// Links, the two code columns and the language check read the same source files.
const tasks = [
  [
    'switches',
    'Train a network',
    'A gate opens when exactly one switch is on. Train a network with four hidden neurons on the four possible combinations. Replay training and inspect the errors.',
    4,
  ],
  [
    'quarry',
    'Mine a voxel world',
    'Cut a tunnel through a grassy ridge. Count the faces exposed to air, including those underneath. Remove one block and compare the new surface.',
    414,
  ],
  [
    'julia',
    'Draw a fractal',
    'Iterate a Julia set on a 256 by 144 grid. Colour each pixel by how long it takes to escape. Count the pixels that reach step 64.',
    6465,
  ],
  [
    'gravity',
    'Change an orbit',
    'Fire a thruster once at step 125. Follow 481 positions and find the closest approach to the centre, rounded to the nearest unit.',
    37,
  ],
  [
    'packet-run',
    'Pack a game command',
    'Encode a move in a 20-byte VY1 packet, check its header and read the sequence number back.',
    513,
  ],
  [
    'route-run',
    'Find a route',
    'Find the shortest walk through two gates, then follow the recorded steps back to the start.',
    28,
  ],
  [
    'basin',
    'Catch the rain',
    'How many units of water can a ridge hold? Trace the water level at each column.',
    27,
  ],
  [
    'motion',
    'Move particles',
    'Give 65,536 particles the same velocity. Advance one frame and read the last position.',
    2,
  ],
  [
    'flags',
    'Filter a set',
    'Count positions that are even and not multiples of three, from 0 through 1023.',
    341,
  ],
  [
    'score',
    'Score a hit',
    'Subtract 7 points of armour from 14 damage. Double the remainder for a critical hit.',
    14,
  ],
]

export const samples = tasks.map(([id, name, description, result]) => ({
  id,
  name,
  description,
  result,
  ...Object.fromEntries(
    Object.entries(extensions).map(([lang, ext]) => [
      lang,
      read(
        new URL('../../examples/tour/' + id + '/main.' + ext, import.meta.url),
        'utf8',
      ).trimEnd(),
    ]),
  ),
}))
