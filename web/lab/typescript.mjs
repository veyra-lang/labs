import { text, bundle } from '../../tools/build.mjs'
import { file } from '../site/base.mjs'
import { samples } from '../site/examples.mjs'
const groups = [
  [
    'Essentials',
    [
      [
        'simple',
        'Kinetic energy',
        'Multiply mass by speed squared, then divide by two. Double the speed to see what grows faster.',
        'joules = 24',
      ],
      [
        'scan',
        'Running totals',
        'Replace each array entry with the sum up to that point. Try an empty array.',
        'total = 16',
      ],
      [
        'search',
        'Find a price',
        'Find the first occurrence of a price in a sorted list with duplicates.',
        'first = 2',
      ],
      [
        'runs',
        'Longest streak',
        'Find the longest stretch of positive readings. Change one zero and count again.',
        'days = 3',
      ],
      [
        'signal',
        'Measure power',
        'Compare the average squared signal with the average of its samples.',
        'watts = 2',
      ],
    ],
  ],
  [
    'Games',
    [
      [
        'landing-zone',
        'Brake before landing',
        'The engine slows the descent by half a unit each frame. Try less thrust. A negative clearance means the craft hit the ground.',
        'clearance = 22',
      ],
      [
        'gravity-well',
        'Nearest planet',
        'Find the closest of three planets by comparing squared distances. Take just one square root.',
        'radius = 5',
      ],
      [
        'critical',
        'Armour and damage',
        'Apply armour before doubling a critical hit. Try armour greater than the attack.',
        'hp = 30',
      ],
      [
        'tiles',
        'Tile addresses',
        'Convert row and column coordinates to one offset in an eight-column level.',
        'goal = 53',
      ],
      [
        'path',
        'Two-step jumps',
        'Spend the least energy on a trail where you can jump one or two steps.',
        'energy = 6',
      ],
      [
        'aim',
        'Aim assist',
        'Compare the cursor direction with a target at (3, 4). Try the opposite direction and a zero vector.',
        'aligned = 1',
      ],
      [
        'scoreboard',
        'Stable rankings',
        'Insert a score after players with equal scores. Change 82 to 83 to move ahead.',
        'place = 4',
      ],
    ],
  ],
  [
    'Learning',
    [
      [
        'perceptron',
        'Teach an AND gate',
        'Train two weights and a bias. Both switches must be on for the gate to open.',
        'both = true',
      ],
      [
        'neuron',
        'Fit a neuron',
        'Teach a line with two observations. Ask it to predict a value outside the training range.',
        'prediction = 7',
      ],
      [
        'nearest',
        'Closest training example',
        'Compare a query with four labelled points. Move the query to change which point wins.',
        'match = 2',
      ],
      [
        'product',
        'Weighted sensors',
        'Project three readings onto a vector of weights. Change a single weight.',
        'confidence = 4',
      ],
      [
        'gate',
        'Choose an action',
        'Select the index of the largest score. Give two actions the same score to test tie breaking.',
        'action = 2',
      ],
    ],
  ],
  [
    'WebAssembly loops',
    [
      [
        'drift',
        'Move four particles',
        'Advance four positions. Inspect the Veyra function compiled from the annotated loop.',
        'last = 11',
      ],
      [
        'precision',
        'Where one disappears',
        'Store a large value in a Float32Array. Keep double precision between reads and writes to retain the extra unit.',
        'delta = 1',
      ],
      [
        'normalise',
        'Clamp a signal',
        'Amplify four samples and clip the result. Inspect the generated kernel.',
        'peak = 1',
      ],
      [
        'dependency',
        'Why a loop stays in JS',
        'Each step needs the value just written by the previous step. Inspect why Veyra keeps the loop in JavaScript.',
        'end = 16',
      ],
    ],
  ],
  [
    'Networking',
    [
      [
        'latency',
        'Latency estimator',
        'Smooth changes in round-trip time. Compare the estimate with the last reply.',
        'prediction = 30',
      ],
      [
        'budget',
        'Packet budget',
        'Allow twenty header bytes per packet. Find the number of packets needed to carry 3,000 bytes.',
        'count = 3',
      ],
      [
        'reorder',
        'Discard stale moves',
        'Drop late or repeated sequence numbers. Try a sequence arriving in order.',
        'rejected = 2',
      ],
    ],
  ],
  [
    'TypeScript types',
    [
      [
        'events',
        'Event reducer',
        'Choose a different branch for each shape of message. Remove a branch to expose an incomplete return.',
        'balance = 7',
      ],
      [
        'generics',
        'Generic grouping',
        'Infer the item type and key from a list of materials and a grouping function.',
        'items = 2',
      ],
      [
        'entity',
        'Private inventory',
        'Accumulate materials with a private map. Check the total after chained updates.',
        'total = 4',
      ],
      [
        'palette',
        'Typed palette',
        'Keep the three channels of each colour in a tuple. Remove a terrain entry to see the type error.',
        'blue = 144',
      ],
      [
        'bigint',
        'Exact factorial',
        'Compute 30 factorial with BigInt. Change 30n to 50n to keep every digit.',
        'exact = 265252859812191058636308480000000n',
      ],
      [
        'language',
        'Typed event names',
        'Turn a union of actions into a checked set of event handlers.',
        'replay = "start at 120"',
      ],
    ],
  ],
]
export const typescriptExamples = [
  ...groups.flatMap(([group, items]) =>
    items.map(([id, name, description, expected]) => ({
      id: 'ts-' + id,
      language: 'ts',
      name,
      description,
      group,
      expected,
      source: text('examples/typescript/' + id + '.ts'),
    })),
  ),
  ...samples.map(({ id, name, description, result, TypeScript }) => ({
    id: 'ts-tour-' + id,
    tour: id,
    language: 'ts',
    name,
    description,
    group: 'Side by side',
    expected: 'result = ' + result,
    source: TypeScript + '\n',
  })),
]

// The browser compiler sees only these declaration files. Follow the
// standard library dependency graph at build time, never from a user's text.
function libraries() {
  const sources = new Map()
  function visit(key) {
    const file = 'lib.' + key + '.d.ts'
    if (sources.has(file)) return
    const code = text('node_modules/typescript-compat/lib/' + file)
    sources.set(file, code)
    for (const [, ref] of code.matchAll(/^\/\/\/\s*<reference lib="([\w.]+)"\s*\/>/gm)) visit(ref)
  }
  visit('es2024')
  return Object.fromEntries([...sources.entries()].reverse())
}

export async function buildTS() {
  file(
    'lab/ts-check.js',
    await bundle('web/lab/ts-check.mjs', { __DECLARATIONS__: JSON.stringify(libraries()) }),
  )
  file('lab/ts-run.js', await bundle('web/lab/ts-run.mjs'))
  file(
    'lab/THIRD_PARTY.txt',
    [
      'TypeScript 5.9.3',
      text('node_modules/typescript-compat/LICENSE.txt'),
      text('node_modules/typescript-compat/ThirdPartyNoticeText.txt'),
      'quickjs-emscripten 0.32.0',
      text('node_modules/quickjs-emscripten-core/LICENSE'),
      text('node_modules/@jitl/quickjs-singlefile-browser-release-sync/LICENSE'),
    ].join('\n\n'),
  )
}
