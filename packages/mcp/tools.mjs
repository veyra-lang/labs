// The server accepts text and numbers. It has no route for paths, native
// builds, shell commands, credentials, browser access or network requests.
const text = (description, maxLength = 65536) => ({
  type: 'string',
  minLength: 1,
  maxLength,
  description,
})
const source = text('Full UTF-8 Veyra source text, including tests.')
const identifier = text('An exported function name.', 128)
const memory = {
  type: 'integer',
  minimum: 1,
  maximum: 16384,
  description: 'Maximum declared storage in KiB. Defaults to 16384.',
}
const args = {
  type: 'array',
  maxItems: 16,
  items: { type: ['number', 'boolean'] },
  description: 'Positional scalar arguments.',
}
export function scalar(x) {
  if (typeof x !== 'number') return x ?? null
  return Object.is(x, -0) ? '-0' : Number.isFinite(x) ? x : String(x)
}
const projectSource = {
  id: text('Example ID. Omit id and source to use launch files.', 64),
  source,
  budget: {
    type: 'integer',
    minimum: 1,
    maximum: 10000000,
    description: 'Steps per test. Default 5000000.',
  },
  memoryKiB: { ...memory, maximum: 65536 },
}
const target = text('One function name in the editable file.', 128)
const tools = [
  [
    'veyra_focus',
    'Request a short Veyra edit prompt with dependencies, a related test and a revision. Omit target to find functions.',
    {
      ...projectSource,
      target,
      goal: text('One concrete change.', 1024),
      maxChars: {
        type: 'integer',
        minimum: 256,
        maximum: 32768,
        description: 'Prompt bytes. Default 6000.',
      },
    },
    [],
  ],
  [
    'veyra_patch',
    'Check one replacement in memory against the original tests and interface. Never writes a file.',
    {
      ...projectSource,
      target,
      revision: {
        ...text('Revision from veyra_focus.', 64),
        minLength: 64,
        pattern: '^[a-f0-9]{64}$',
      },
      find: text('Optional unique span of whole tokens inside the body.', 8192),
      replacement: { ...text('Text for find, or a body starting with { or =.'), minLength: 0 },
      tests: text('Only additional test blocks.'),
    },
    ['target', 'revision', 'replacement'],
  ],
  [
    'veyra_guide',
    'Look up a keyword or topic offline. Try start, flow, ai, arrays, world, random, motion, properties or guard.',
    { topic: text('Keyword or topic. Defaults to start.', 96) },
    [],
  ],
  [
    'veyra_examples',
    'List complete runnable starters or read the source of one starter. Use game, model, voxel or service to begin.',
    { id: text('Exact starter ID from the catalogue.', 64) },
    [],
  ],
  ['veyra_format', 'Format a Veyra module. Does not read or write files.', { source }, ['source']],
  [
    'veyra_check',
    'Compile the module and run its embedded assertions. Return exports, storage, test results and a smaller reproduction for eligible failures.',
    { source, memoryKiB: memory },
    ['source'],
  ],
  [
    'veyra_review',
    'Check a proposal against the original interface and tests. Retain omitted assertions. Use repair only if the original fails to compile.',
    {
      original: source,
      proposed: source,
      memoryKiB: memory,
      repair: {
        type: 'boolean',
        description: 'Allow a broken original. The report states which checks were possible.',
      },
    },
    ['original', 'proposed'],
  ],
  [
    'veyra_trace',
    'Record a bounded timeline for a function or a test. Returns source locations, local values and samples of model weights, buffers or other selected data.',
    {
      source,
      entry: identifier,
      args,
      test: text('Exact title of an embedded test. Omit entry and args.', 256),
      frames: {
        type: 'integer',
        minimum: 3,
        maximum: 24,
        description: 'Number of representative steps, from 3 to 24.',
      },
      focus: text('Name of a buffer, network, volume or collection.', 128),
      memoryKiB: memory,
    },
    ['source'],
  ],
  [
    'veyra_compare',
    'Find the first changed return value, global or array element while replaying one sequence on two fresh programs. Compare the same entry point after each step.',
    {
      original: source,
      proposed: source,
      entry: identifier,
      setup: text('Optional no-argument function to call on both instances before comparing.', 128),
      inputs: {
        type: 'array',
        minItems: 1,
        maxItems: 4096,
        items: args,
        description: 'One positional argument array per call. Example: [[1], [1], [0]].',
      },
      fields: {
        type: 'array',
        minItems: 1,
        maxItems: 32,
        items: text('A global, buffer, or field column name.', 128),
        description:
          'Optionally limit state comparisons to these fields. Return values are always checked.',
      },
      memoryKiB: memory,
    },
    ['original', 'proposed', 'entry', 'inputs'],
  ],
]
export const definitions = tools.map(([name, description, properties, required]) => ({
  name,
  description,
  inputSchema: { type: 'object', properties, required, additionalProperties: false },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
}))
export const record = v => v !== null && typeof v === 'object' && !Array.isArray(v)
function valid(type, value) {
  if (type === 'integer') return Number.isSafeInteger(value)
  if (type === 'number') return Number.isFinite(value)
  if (type === 'array') return Array.isArray(value)
  return typeof value === type
}
function validate(value, schema, key) {
  const kinds = Array.isArray(schema.type) ? schema.type : [schema.type]
  if (!kinds.some(type => valid(type, value)))
    throw TypeError('Expected ' + kinds.join(' or ') + ' for ' + key + '.')
  if (
    (typeof value === 'number' && (value < schema.minimum || value > schema.maximum)) ||
    (Array.isArray(value) && (value.length < schema.minItems || value.length > schema.maxItems)) ||
    (typeof value === 'string' &&
      (value.length < schema.minLength || value.length > schema.maxLength))
  )
    throw RangeError('Outside the declared limits for ' + key + '.')
  if (schema.items) for (const item of value) validate(item, schema.items, key + '[]')
}
export function validateCall(name, args) {
  const schema = definitions.find(t => t.name === name)?.inputSchema
  if (!schema) throw Error('Unknown Veyra tool.')
  if (!record(args)) throw TypeError('Pass a JSON object as arguments.')
  for (const key of schema.required)
    if (!Object.hasOwn(args, key)) throw TypeError('Missing ' + key + '.')
  for (const [key, value] of Object.entries(args)) {
    if (!Object.hasOwn(schema.properties, key))
      throw TypeError('Unknown tool argument. Only the listed parameters are accepted.')
    validate(value, schema.properties[key], key)
  }
  if (name === 'veyra_focus' || name === 'veyra_patch') {
    if (args.id !== undefined && args.source !== undefined)
      throw TypeError('Choose an example ID or source text.')
    if (name === 'veyra_patch' && !args.find && !args.replacement.trim())
      throw TypeError('Provide a body or an exact span to delete.')
    if (name === 'veyra_patch' && !/^[a-f0-9]{64}$/.test(args.revision))
      throw TypeError('Copy the revision from veyra_focus.')
  }
  if (
    name === 'veyra_trace' &&
    args.test !== undefined &&
    (args.entry !== undefined || args.args !== undefined)
  )
    throw TypeError('Choose a test or a function.')
}
