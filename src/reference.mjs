// Shared by the editor, web listings and the offline guide. The comparison
// describes a related construct. It does not imply identical semantics.
import { lex, parseTokens, syntaxTokens } from './parser.mjs'
import { sourceScopes } from './scope.mjs'

const table = Object.create(null)
function add(key, meaning, lowering, example, chapter = 'language') {
  table[key] = { key, meaning, lowering, example, chapter }
}

add(
  'view',
  'Name a view of one or two numeric buffers. Run the program to see their values.',
  'Only the names and shape are added to module metadata. A viewer reads a bounded snapshot after execution. No drawing commands are inserted in the loop.',
  'Python · plt.plot(loss)',
  'views',
)
for (const [name, note, analogue] of [
  ['plot', 'Connect samples in index order.', 'plt.plot(loss)'],
  [
    'bars',
    'Draw one bar per value from a shared zero line.',
    'plt.bar(range(len(counts)), counts)',
  ],
  ['scatter', 'Plot pairs of coordinates as separate points.', 'plt.scatter(x, y)'],
  ['path', 'Join pairs of coordinates in their recorded order.', 'plt.plot(x, y)'],
  ['heatmap', 'Display a rectangular field with one colour per sample.', 'plt.imshow(grid)'],
])
  add(
    'view.' + name,
    note,
    'The compiler resolves buffer names and checks their lengths and dimensions. The host draws the samples from a copy.',
    'Python · ' + analogue,
    'views',
  )
add(
  'fn',
  'Define a function with typed parameters and an optional result.',
  'The compiler checks every return path and emits a Wasm function or a C11 function. A short expression after = supplies the result.',
  'Rust · fn add(x: i32) -> i32 { x + 1 }',
)
add(
  'pub',
  'Expose a function to the host application.',
  'A Wasm export points to the compiled function. A native library exposes a vy_call_* wrapper with a status code.',
  'Rust · pub fn score() -> i32 { 42 }',
  'wasm',
)
add(
  'flow',
  'Give an ordered sequence of computation steps a name and typed inputs.',
  'The compiler validates every kernel argument, emits one CPU function and records the launch order. Workers and WebGPU can reuse intermediate data between steps.',
  'WebGPU · dispatchWorkgroups for each compute pass in order',
  'gpu',
)
add(
  'kernel',
  'Make a data-parallel function callable on the CPU or GPU.',
  'The checker rejects cross-row dependencies. It emits Wasm and stores a WGSL compute shader in the module metadata. The host chooses the backend.',
  'WGSL · @compute @workgroup_size(64)',
  'gpu',
)
add(
  'let',
  'Bind a value once in the current block.',
  'The type is inferred from the expression unless you provide one. Reassignment is a compile-time error. A local may disappear during optimisation.',
  'Rust · let x = 7',
)
add(
  'var',
  'Create a local value that can be reassigned.',
  'The compiler reserves a typed function local. Each call starts with a new set of locals.',
  'Rust · let mut x = 7',
)
add(
  'const',
  'Name a value known at compile time.',
  'Constant expressions are folded before the program runs. A constant can supply a buffer length, chunk size or packet ID.',
  'C++ · constexpr int width = 32',
)
add(
  'state',
  'Keep a scalar, record or enum between calls on one program instance.',
  'The host sees one slot per leaf. A module state name is qualified. A second instance has its own values.',
  'Rust · a field in a State struct',
  'storage',
)
add(
  'buffer',
  'Reserve a fixed array. Write buffer scores = [2, 5, 1] to infer the length and type, or [0; 128] to repeat a value.',
  'At module level values persist between calls. At function entry a local buffer starts fresh. Access is checked unless the index is proved safe.',
  'Rust · [f32; 256]',
  'storage',
)
add(
  'buffer.local',
  'Create a local array for one call. Without an initializer every element starts at zero.',
  'The compiler reuses temporary space across separate calls and keeps active callers apart. The length is fixed. Initialization runs on every call.',
  'Rust · let mut hit = [false; 4];',
  'storage',
)
add(
  'scratch',
  'Create a local array at the start of a function. All its entries start at zero on every call.',
  'The compiler reuses slots across separate calls and keeps active callers disjoint. A recursive owner or a kernel is rejected. Clearing costs one budget unit per element.',
  'Rust · let mut hit = [false; 4];',
  'storage',
)
add(
  'buffer.fill',
  'Write one value into the whole buffer or a range. scores.fill(5, 1, 4) updates positions 1, 2 and 3.',
  'Arguments run once from left to right. Bounds and any execution budget are checked before writing. WebAssembly fills bytes directly and copies an expanding prefix for wider cells.',
  'TypeScript · scores.fill(5, 1, 4) with strict bounds',
  'storage',
)
add(
  'field',
  'Group data by record while storing each property in its own array.',
  'A field of 1,000 positions has separate x and y columns. A loop over x reads adjacent values without stepping over y.',
  'C++ · struct Points { float x[1000], y[1000]; }',
  'storage',
)
add(
  'struct',
  'Name a record. Use it as a value, or as the row type of a field.',
  'A value takes one scalar slot per member and no heap memory. A field of records still stores one column per member.',
  'Rust · struct Ball { height: f32, speed: f32 }',
  'storage',
)
add(
  'enum',
  'List the cases of a value and the data that belongs to each. A match has to handle every case.',
  'The value holds a case number and one scalar per payload name. No memory is allocated.',
  'Rust · enum Move { Idle, Walk { speed: f32 } }',
)
add(
  'module',
  'Keep helpers private and share only the names marked pub.',
  'Names are resolved while compiling. A module adds no wrapper or host import to the program.',
  'Rust · mod market { pub fn cost() {} }',
)
add(
  'import',
  'Use a shared name from a module. Write as to give it a local name.',
  'The call goes straight to the original function.',
  'TypeScript · import { cost as cloth } from "./market"',
)
add(
  'mut',
  'Let a function write into the buffer that it receives.',
  'The call passes a position and a length. Two writable views in one call must not overlap.',
  'Rust · fn fill(dst: &mut [i32])',
)
add(
  'mask',
  'Store a fixed set of yes-or-no flags.',
  'Each 32-bit word holds 32 flags. Whole-mask operations act on words or SIMD vectors. Iteration skips unset bits.',
  'C++ · std::bitset<256>',
  'storage',
)
add(
  'list',
  'Append items in order. A size reserves a fixed buffer. Empty brackets grow on demand.',
  'A typed buffer holds the items and a counter records the live length. A full push stops at the caller. tryPush returns false instead.',
  'Rust · ArrayVec<i32, 32> from arrayvec',
  'collections',
)
add(
  'ring',
  'Keep the most recent values in insertion order.',
  'A head and length map logical indices to a fixed buffer. At capacity, push overwrites the oldest slot and advances the head.',
  'Python · deque(maxlen=120)',
  'collections',
)
add(
  'text',
  'Reserve a variable-length UTF-8 string with a byte limit.',
  'A byte buffer stores the encoded contents. The length counts bytes. A checked update must fit in full before a write begins.',
  'Rust · ArrayString<64> from arrayvec',
  'collections',
)
add(
  'tensor',
  'Declare a fixed vector or matrix of single-precision numbers.',
  'The compiler validates dimensions and lays out rows consecutively. A two-index access checks each axis separately.',
  'NumPy · np.zeros((m, n), dtype=np.float32)',
  'tensors',
)
add(
  'net',
  'Declare a fully connected neural network. The number in brackets is the input width.',
  'The compiler generates the input, target, weights, biases and gradient buffers. It emits ordinary functions for prediction, loss, backpropagation and updates.',
  'PyTorch · nn.Sequential(nn.Linear(1, 1))',
  'learning',
)
add(
  'packet',
  'Define a binary message with an explicit one-byte ID.',
  'The compiler assigns little-endian offsets, writes a six-byte header and emits pack and unpack functions. Invalid frames leave the previous fields intact.',
  'Python · struct.Struct("<if") for the payload',
  'network',
)
add(
  'world',
  'Declare a three-dimensional grid of named block materials.',
  'Each cell stores one material byte. A write marks affected chunks. The generated mesher merges matching visible faces into rectangles.',
  'C++ · a dense byte grid plus a dirty chunk set',
  'voxels',
)
add(
  'chunk',
  'Choose the edge length of a voxel chunk.',
  'The compiler accepts 4, 8, 16 or 32. Editing a boundary can mark an adjacent chunk for remeshing.',
  'Game engines · region-based mesh invalidation',
  'voxels',
)
add(
  'each',
  'Run a block once for every record in a field.',
  'The record name resolves to the current column index. Independent single-precision updates can run four lanes at once in a release build.',
  'C++ · for (auto& point : points)',
  'storage',
)
add(
  'for',
  'Visit a range, selected bits, collection elements or world coordinates.',
  'Range bounds are evaluated at loop entry. Collection iteration reads values in logical order. Mask iteration visits the set positions.',
  'Rust · for i in 0..n { … }',
)
add(
  'in',
  'Separate the loop binding from the sequence being visited.',
  'The compiler chooses a numeric loop, indexed traversal or bit scan from the expression on the right.',
  'Python · for i in range(n)',
)
add(
  'repeat',
  'Run a block a fixed number of times without naming a counter.',
  'A private integer counter starts at zero. The end expression is evaluated once. A nonpositive count skips the body.',
  'Kotlin · repeat(200) { … }',
)
add(
  'while',
  'Keep running while a condition is true.',
  'A branch checks the condition before every iteration. Metered builds charge an execution unit on each pass.',
  'Rust · while ready { … }',
)
add(
  'if',
  'Choose a branch using a boolean condition.',
  'Only the chosen branch runs. An if expression requires an else value of the same type. A constant condition can eliminate a branch.',
  'Rust · let n = if ready { 1 } else { 0 }',
)
add(
  'else',
  'Run the alternative branch or handle a failed guard.',
  'Control branches here when the first condition fails. In a value expression both branches must agree on a type.',
  'Swift · if ready { … } else { … }',
)
add(
  'unless',
  'Run the block when its condition is false.',
  'The checker inverts the branch condition. The expression is evaluated once.',
  'Ruby · unless ready',
)
add(
  'guard',
  'Handle a failed precondition before continuing.',
  'The else block must leave the current path with return, break or continue. After it, execution can proceed under the condition.',
  'Swift · guard ready else { return }',
)
add(
  'match',
  'Choose a value by comparing one input with constant cases.',
  'The input runs once. Integer ranges and unguarded enum alternatives contribute to coverage. A default handles any cases left open.',
  'Rust · match n { 0 => 10, _ => 20 }',
)
add(
  '_',
  'Supply the final catch-all case of a match expression.',
  'This arm runs only if no earlier pattern matched. It makes the expression total.',
  'Rust · _ => fallback',
)
add(
  'break',
  'Leave the innermost loop immediately.',
  'A branch jumps to the end of the enclosing loop. There is no implicit exit value.',
  'JavaScript · break',
)
add(
  'continue',
  'Skip the rest of the current iteration.',
  'A range loop advances its counter. A while loop returns to its condition.',
  'JavaScript · continue',
)
add(
  'return',
  'Finish this function and optionally send back one value.',
  'A value must start on the same line as return. The compiler checks it against the declared result type.',
  'Go · return total',
)
add(
  'test',
  'Name an executable test beside the code it exercises.',
  'Test builds export a private test entry. The CLI runs each test in a fresh instance. Release builds omit test bodies.',
  'Rust · #[test] fn checks_total() { … }',
  'debugging',
)
add(
  'assert',
  'Stop when a condition is false.',
  'A failed comparison in a debug build reports both evaluated operands and the source location. Ordinary assertions also run in release code.',
  'Rust · assert!(count > 0)',
  'debugging',
)
add(
  'samples',
  'Generate reproducible integer inputs for a test.',
  'The generator covers boundary values first, then derives each input from the seed, trial and argument position.',
  'Python · a seeded property test',
  'debugging',
)

add(
  'int',
  'A signed 32-bit integer, or an explicit conversion to that type.',
  'Run and test stop on overflow. Use +%, -% and *% for explicit wrapping. Integer division truncates toward zero.',
  'Rust · i32',
  'numbers',
)
add(
  'real',
  'A 32-bit floating-point number, or a conversion to one.',
  'Wasm uses f32. Native code uses float. Values round to single precision, including intermediate arithmetic.',
  'Rust · f32',
  'numbers',
)
add(
  'double',
  'A 64-bit floating-point number, or a conversion to one.',
  'An untyped fraction in double(0.1) rounds directly to f64. An existing real still widens from f32. A buffer uses eight bytes per element.',
  'JavaScript · Number',
  'numbers',
)
for (const [type, detail, view] of [
  ['i64', 'A signed 64-bit integer.', 'BigInt64Array'],
  ['u64', 'An unsigned 64-bit integer.', 'BigUint64Array'],
  ['u32', 'An unsigned 32-bit integer.', 'Uint32Array'],
])
  add(
    type,
    detail,
    'Use in locals, private helpers, constants and buffers. JavaScript reads a ' + view + '.',
    'JavaScript · ' + view,
    'numbers',
  )
add(
  'none',
  'Return an absent int? value.',
  'Unwrap with guard let or let value = find() else 0. Every int remains a valid result.',
  'Swift · nil',
)
add(
  'expect',
  'Compare a test expression with an int or bool literal.',
  'Use test --update to preview snapshots and -o to write a verified copy.',
  'Veyra · expect total() == 12',
  'debugging',
)
add(
  'length',
  'Compute the Euclidean length of a vector record.',
  'All fields must be real or all double. The argument runs once.',
  'GLSL · length(v)',
  'numbers',
)
add(
  'cross',
  'Compute a vector perpendicular to two three-component vectors.',
  'Both operands must have the same record type and precision.',
  'GLSL · cross(a, b)',
  'numbers',
)
add(
  'bool',
  'A true or false value.',
  'Booleans are represented as integers. Veyra requires explicit numeric conversions in conditions. Use mask for packed flags.',
  'Rust · bool',
)
add(
  'byte',
  'An unsigned eight-bit buffer element.',
  'A load produces an int in 0…255. A checked store rejects values outside this range. Use value & 255 to keep the low byte.',
  'TypeScript · Uint8Array',
  'storage',
)
add(
  'void',
  'A function with no result.',
  'The generated Wasm signature has no result slot. A native library call still returns its status code.',
  'C · void',
)
for (const [alias, type] of [
  ['i32', 'int'],
  ['f32', 'real'],
  ['f64', 'double'],
])
  add(
    alias,
    'A type alias for ' + type + '. To convert a value, write ' + type + '(x).',
    table[type].lowering +
      (alias === 'i32'
        ? ''
        : ' A suffix such as 1.0' + alias + ' fixes the precision of a literal.'),
    table[type].example,
    'numbers',
  )
for (const [t, n] of [
  ['true', 1],
  ['false', 0],
])
  add(
    t,
    'A boolean literal.',
    'The compiler represents this value as ' + n + '. It can fold constant branches.',
    'JavaScript · ' + t,
  )
add(
  '..',
  'A range that excludes its upper bound.',
  '0..3 visits 0, 1 and 2. The loop compares the current index with the saved end.',
  'Rust · 0..3',
)
add(
  '..=',
  'A range that includes its upper bound.',
  '0..=3 visits 0, 1, 2 and 3. The final iteration exits before another increment.',
  'Rust · 0..=3',
)
add(
  '|>',
  'Pass the value on the left as the first argument of the call on the right.',
  'The parser rewrites x |> clamp(0, 1) to clamp(x, 0, 1). No pipeline object is allocated.',
  'Elixir · x |> clamp(0, 1)',
)
add(
  '->',
  'Declare the result type of a function.',
  'The result becomes part of the compiled signature. Omitting the arrow means void.',
  'Rust · fn id(x: i32) -> i32',
)
add(
  '=>',
  'Separate a match pattern from the value selected by that pattern.',
  'Only the chosen expression is evaluated. A default arm handles every remaining input.',
  'Rust · _ => fallback',
)
for (const [key, name, base, formula] of [
  ['ms', 'milliseconds', 'seconds', 'divide by 1,000'],
  ['s', 'seconds', 'seconds', 'keep the value'],
  ['deg', 'degrees', 'radians', 'multiply by π / 180'],
])
  add(
    key,
    'Read a number in ' + name + '.',
    'The parser converts it to ' + base + ' at compile time. To convert manually, ' + formula + '.',
    key === 'deg'
      ? 'Rust · angle.to_radians()'
      : 'Rust · Duration::from_' + (key === 'ms' ? 'millis' : 'secs') + '(n)',
    'numbers',
  )

for (const [key, meaning, op, analog] of [
  [
    'seed',
    'Initialise the model reproducibly from an integer.',
    'An integer generator produces scaled initial weights. Biases and optimiser velocity are reset.',
    'manual_seed plus layer.reset_parameters()',
  ],
  [
    'predict',
    'Evaluate the current input without changing the weights.',
    'Generated loops compute each layer in order. The last activations remain in output.',
    'model(x)',
  ],
  [
    'predict8',
    'Predict with packed weights.',
    'Each weight occupies a signed byte. A stored scale converts the row sum back to a real value. Activations remain Float32.',
    'weight-only quantisation',
  ],
  [
    'train',
    'Take one learning step and return the loss measured before the update.',
    'The compiler calls predict, loss, backward and step in order. The last call updates weights and biases in place.',
    'loss.backward() then optimizer.step()',
  ],
  [
    'backward',
    'Calculate gradients after prediction.',
    'The generated functions walk layers in reverse. They fill gradient buffers from the target and saved activations.',
    'loss.backward()',
  ],
  [
    'loss',
    'Measure the prediction error for one example.',
    'Softmax output uses cross-entropy from saved logits. Other output layers use mean squared error.',
    'CrossEntropyLoss or MSELoss',
  ],
  [
    'step',
    'Apply the saved gradients.',
    'Each velocity becomes momentum × velocity − rate × gradient. The parameter moves by that velocity.',
    'SGD.step()',
  ],
  [
    'pack',
    'Freeze a compact copy of the current weights.',
    'Each output row has its own scale. Four signed weight bytes share a 32-bit word. Packed prediction reads the new copy.',
    'per-channel weight quantisation',
  ],
  [
    'input',
    'Write one training or inference example here.',
    'A contiguous Float32 buffer has one slot for each input feature. The forward pass reads it directly.',
    'the x in model(x)',
  ],
  [
    'target',
    'Write the expected answer for this example.',
    'The loss compares output with target. A softmax target must be a probability distribution.',
    'the y in loss_fn(logits, y)',
  ],
  [
    'output',
    'Read the result of the last prediction.',
    'The last layer writes into this reusable Float32 buffer. Reading a slot does not run the network again.',
    'model(x)[0]',
  ],
  [
    'weights',
    'Learned coefficients connecting adjacent layers.',
    'The compiler packs dense rows into one Float32 array. Each neuron reads a contiguous row.',
    'layer.weight',
  ],
  [
    'bias',
    'Learned offsets for each neuron.',
    'One scalar is added after each weighted sum and before the activation.',
    'layer.bias',
  ],
  [
    'grad',
    'The gradient of the loss with respect to the weights.',
    'The backward pass fills one value per trainable weight. step reads this buffer.',
    'layer.weight.grad',
  ],
  [
    'gradBias',
    'Gradients of the additive offsets.',
    'Backpropagation writes one derivative per bias.',
    'layer.bias.grad',
  ],
  [
    'velocity',
    'The running parameter update for momentum.',
    'The optimiser stores one velocity per weight and bias between steps.',
    'SGD momentum buffer',
  ],
  [
    'packed',
    'A snapshot of the quantised weights.',
    'Four signed 8-bit weights share each int. Use predict8 to read the snapshot.',
    'a quantised tensor',
  ],
  [
    'scales',
    'The multiplier for each quantised output row.',
    'The largest magnitude in each row determines the factor used to decode stored weights.',
    'per-channel scales',
  ],
  [
    'frozenBias',
    'The biases at the moment pack ran.',
    'Packed prediction reads a separate bias copy so later training does not silently change it.',
    'a detached bias copy',
  ],
  [
    'rate',
    'Set the size of the gradient update.',
    'A named argument is matched to its declared position at compile time. The update subtracts rate × gradient.',
    'SGD(params, lr=0.05)',
  ],
  [
    'momentum',
    'Keep a fraction of the preceding parameter update.',
    'The step reuses the saved velocity. With zero momentum only the current gradient contributes.',
    'SGD(params, momentum=0.3)',
  ],
])
  add('net.' + key, meaning, op, 'PyTorch · ' + analog, 'learning')
add(
  'linear',
  'Leave the weighted sum unchanged after adding the bias.',
  'Each output is a dot product plus a bias. The activation derivative is one.',
  'PyTorch · nn.Linear(inputs, outputs)',
  'learning',
)
add(
  'relu',
  'Keep positive activations and replace negative ones with zero.',
  'Forward evaluation computes max(value, 0). The derivative is one above zero and zero elsewhere.',
  'PyTorch · nn.ReLU()',
  'learning',
)
add(
  'sigmoid',
  'Map each neuron to a value between zero and one.',
  'The generated formula uses 0.5 + 0.5 × tanh(value / 2).',
  'PyTorch · nn.Sigmoid()',
  'learning',
)
for (const [key, meaning, op, analog] of [
  [
    'dot',
    'Sum products at matching positions of two Float32 buffers or two vectors of the same struct type.',
    'The buffer form combines four partial sums. The record form evaluates its operands once and adds the products in member order.',
    'NumPy · np.dot(a, b)',
  ],
  [
    'dotI8',
    'Multiply matching signed bytes and add the products. Supply two equal byte buffers, a row offset and a vector, or two slices of the same length.',
    'Each byte is interpreted as a signed eight-bit integer. The sum wraps to 32 bits. Both slices are checked before reading. WebAssembly can widen eight pairs at a time.',
    'NumPy · a.view(np.int8).astype(np.int32) @ b.view(np.int8).astype(np.int32)',
  ],
  [
    'matmul',
    'Multiply two matrices and write into a third.',
    'The compiler checks inner dimensions and rejects overlapping output. It generates loops for rows, columns and shared indices.',
    'NumPy · np.matmul(a, b, out=c)',
  ],
  [
    'affine',
    'Apply a dense layer to a batch of feature vectors.',
    'Each output combines a dot product with a bias. The checker validates all four shapes.',
    'PyTorch · F.linear(x, w, b)',
  ],
  [
    'softmax',
    'Turn scores into probabilities across a row.',
    'Subtract the maximum, exponentiate and divide by the sum. The shift limits overflow.',
    'PyTorch · torch.softmax(x, dim=-1)',
  ],
  [
    'normalize',
    'Rescale a vector to unit length.',
    'A double-precision sum of squares determines the scale. An all-zero vector stays zero.',
    'NumPy · x /= np.linalg.norm(x) for nonzero x',
  ],
  [
    'cosine',
    'Compare the directions of two vectors.',
    'Divide the dot product by both lengths. The result is zero if either vector has zero length.',
    'PyTorch · F.cosine_similarity(a, b)',
  ],
  [
    'attention',
    'Blend values using similarities between queries and keys.',
    'An online softmax tracks a running maximum and sum. It never needs a complete matrix of attention scores.',
    'PyTorch · F.scaled_dot_product_attention(q, k, v)',
  ],
  [
    'causal',
    'Compute attention without looking at future positions.',
    'Query i can only read keys through position i. The upper triangle is never visited.',
    'PyTorch · scaled_dot_product_attention with is_causal=True',
  ],
  [
    'argmax',
    'Find the index of the largest element.',
    'A forward scan updates only for a strictly greater value, so the first maximum wins.',
    'NumPy · np.argmax(x)',
  ],
])
  add(key, meaning, op, analog, 'tensors')
for (const [key, meaning, lowering, example] of [
  [
    'abs',
    'Return the magnitude of a number.',
    'Floating-point code clears the sign. The minimum signed int wraps to itself because its positive counterpart does not fit.',
    'Rust · x.abs()',
  ],
  [
    'min',
    'Return the smaller of two values.',
    'The operands have one numeric type. The compiler selects an integer comparison or floating-point minimum.',
    'JavaScript · Math.min(x, y)',
  ],
  [
    'max',
    'Return the larger of two values.',
    'The operands have one numeric type. The compiler selects an integer comparison or floating-point maximum.',
    'JavaScript · Math.max(x, y)',
  ],
  [
    'sqr',
    'Multiply a number by itself.',
    'The input expression is evaluated once. Its value is reused as both operands.',
    'Rust · x * x',
  ],
  [
    'sqrt',
    'Compute a square root.',
    'A typed Wasm square-root instruction or a native math operation computes the result. Negative finite inputs yield NaN.',
    'JavaScript · Math.sqrt(x)',
  ],
  [
    'mix',
    'Interpolate from the first value to the second.',
    'Compute a + (b − a) × t. Values outside zero to one extrapolate.',
    'GLSL · mix(a, b, t)',
  ],
  [
    'fract',
    'Keep the fractional part relative to the floor.',
    'The result is x − floor(x). For −1.25 the result is 0.75.',
    'GLSL · fract(x)',
  ],
  [
    'sat',
    'Limit a floating-point number to the unit interval.',
    'Clamp the value between zero and one.',
    'HLSL · saturate(x)',
  ],
  [
    'smooth',
    'Ease a value between zero and one.',
    'Clamp the input, then evaluate the cubic t × t × (3 − 2 × t).',
    'GLSL · smoothstep(0.0, 1.0, x)',
  ],
  [
    'clamp',
    'Keep a number within two limits.',
    'Typed minimum and maximum operations choose the nearest endpoint for out-of-range values.',
    'Rust · x.clamp(lo, hi)',
  ],
  [
    'popcnt',
    'Count the one bits in a 32-bit word.',
    'The compiler emits the Wasm i32.popcnt instruction.',
    'Rust · x.count_ones()',
  ],
  [
    'clz',
    'Count zeros before the highest set bit.',
    'The Wasm i32.clz instruction returns 32 for zero.',
    'Rust · x.leading_zeros()',
  ],
  [
    'ctz',
    'Count zeros after the lowest set bit.',
    'The Wasm i32.ctz instruction returns 32 for zero.',
    'Rust · x.trailing_zeros()',
  ],
  [
    'floatBits',
    'Read the bit pattern of a real as an int.',
    'Reinterpret all 32 bits without converting the numerical value.',
    'Rust · f32::to_bits',
  ],
  [
    'fromBits',
    'Read an integer bit pattern as a real.',
    'Reinterpret all 32 bits as a single-precision floating-point value.',
    'Rust · f32::from_bits',
  ],
  [
    'pi',
    'Use the ratio of a circle’s circumference to its diameter.',
    'A predefined single-precision constant is folded into its use.',
    'Rust · f32::consts::PI',
  ],
  [
    'tau',
    'Use the angle of a full turn in radians.',
    'A predefined single-precision constant holds 2 × π.',
    'Rust · f32::consts::TAU',
  ],
])
  add(key, meaning, lowering, example, 'numbers')
for (const [key, meaning] of Object.entries({
  sin: 'Sine of an angle in radians.',
  cos: 'Cosine of an angle in radians.',
  tan: 'Tangent of an angle in radians.',
  asin: 'Inverse sine, in radians.',
  acos: 'Inverse cosine, in radians.',
  atan: 'Inverse tangent, in radians.',
  atan2: 'Angle of the point (x, y). The arguments are y then x.',
  tanh: 'Hyperbolic tangent, also used as a neural activation.',
  exp: 'Raise Euler’s number to the supplied power.',
  log: 'Natural logarithm.',
  log2: 'Base-two logarithm.',
  log10: 'Base-ten logarithm.',
  pow: 'Raise the first argument to the power given by the second. For example, pow(2.0, 3.0) is 8.0.',
}))
  add(
    key,
    meaning,
    'WebAssembly calls a typed host math import. Native code uses the corresponding math library function.',
    'JavaScript · Math.' +
      key +
      (key === 'atan2' ? '(y, x)' : key === 'pow' ? '(base, exponent)' : '(x)'),
    'numbers',
  )
for (const [key, meaning, analog] of [
  ['floor', 'Round down toward negative infinity.', 'Math.floor(x)'],
  ['ceil', 'Round up toward positive infinity.', 'Math.ceil(x)'],
  ['trunc', 'Discard the fractional part toward zero.', 'Math.trunc(x)'],
  [
    'round',
    'Round to the nearest integer, breaking ties toward the even integer.',
    'Python · round(x)',
  ],
])
  add(
    key,
    meaning,
    'The result keeps its floating-point type. Use int(…) for a signed integer.',
    analog,
    'numbers',
  )

for (const [key, meaning, op, analog] of [
  [
    'count',
    'Count set flags in a mask.',
    'The generated loop counts the set bits in whole words.',
    'C++ · flags.count()',
  ],
  [
    'utf8len',
    'Measure a literal in UTF-8 bytes.',
    'The compiler encodes the literal once and replaces this call with an integer constant.',
    'JavaScript · new TextEncoder().encode(s).length',
  ],
  [
    'byteAt',
    'Get the number for a single-byte literal.',
    'The compiler rejects any literal whose UTF-8 encoding is not exactly one byte.',
    "Rust · b'A'",
  ],
  [
    'textAt',
    'Compare a literal with bytes at an offset.',
    'An initial bounds check precedes the byte comparisons. An out-of-range span returns false.',
    'JavaScript · bytes.every((v, i) => data[start+i] === v)',
  ],
  [
    'writeText',
    'Write a UTF-8 literal into a byte buffer.',
    'The generated function checks the span before writing. It returns the next byte offset or −1 on failure.',
    'JavaScript · TextEncoder.encodeInto',
  ],
])
  add(key, meaning, op, analog, 'storage')
for (const [key, what] of Object.entries({
  capacity: 'Current space in elements or encoded bytes. This can grow for empty brackets.',
  limit: 'Largest allowed number of elements or bytes.',
  reserve: 'Ensure room for at least n elements, returning false if unavailable.',
  empty: 'True when there are no live values.',
  full: 'True at the declared limit, including on a growing collection.',
  push: 'Append one value. A ring overwrites the oldest item at capacity. A full list reports V3005.',
  tryPush: 'Add one item only if there is space. Return false on a full list or ring.',
  pop: 'Remove and return the last live value.',
  shift: 'Remove and return the oldest ring value.',
  first: 'Read the first value without removing it.',
  last: 'Read the newest value without removing it.',
  clear: 'Reset the logical length. Previously used bytes are not erased.',
  get: 'Read a position or return the supplied fallback.',
  set: 'Replace the text contents.',
  trySet: 'Replace the contents only if the new UTF-8 text fits.',
  append: 'Append text after the existing bytes.',
  tryAppend: 'Append the full string or return false without changing the text.',
  appendInt: 'Write a signed integer in decimal.',
  tryAppendInt: 'Append all integer digits if they fit.',
  equals: 'Compare all encoded bytes.',
  startsWith: 'Compare a prefix of the encoded text.',
  endsWith: 'Compare a suffix of the encoded text.',
  codepoints: 'Count Unicode code points, which can differ from displayed characters.',
}))
  add(
    'seq.' + key,
    what,
    'A fixed collection has a single buffer. A growing list or text may request extra memory up to its limit. A ring tracks the oldest value.',
    'Similar storage · Rust ArrayVec, Python deque or a bounded UTF-8 byte array',
    'collections',
  )
add(
  'len',
  'Read the number of items, or the byte length of text.',
  'A buffer length is fixed. A collection reads its current length counter. A field uses its number of rows.',
  'Rust · values.len()',
  'storage',
)
add(
  'index',
  'Read the zero-based row position inside each.',
  'The compiler substitutes the loop counter. It does not store a separate index column.',
  'Python · enumerate(rows)',
  'storage',
)
add(
  'field.column',
  'Read or write one property of a row in a field.',
  'Each property occupies a separate typed array. The row number selects one element in that array.',
  'JavaScript · positions.x[row]',
  'storage',
)
add(
  'rows',
  'Read the first dimension of a matrix.',
  'The compiler replaces the property with the declared height.',
  'NumPy · matrix.shape[0]',
  'tensors',
)
add(
  'cols',
  'Read the second dimension of a matrix.',
  'The compiler replaces the property with the declared width.',
  'NumPy · matrix.shape[1]',
  'tensors',
)
// Both grids index X first, followed by Z and Y. Occupancy differs from density.
for (const kind of ['world', 'volume']) {
  const block = kind === 'world'
  const chapter = block ? 'voxels' : 'volume'
  const grid = (key, meaning, op, analog) => add(kind + '.' + key, meaning, op, analog, chapter)
  for (const [axis, key] of [
    ['X', 'width'],
    ['Y', 'height'],
    ['Z', 'depth'],
  ]) {
    grid(
      key,
      'Read the grid size along ' + axis + '.',
      'This constant comes from the declaration. Valid coordinates start at zero and end one below it.',
      'JavaScript · grid.' + key,
    )
    grid(
      'chunk' + axis,
      'Read the number of chunks along ' + axis + '.',
      'An incomplete chunk at the far edge still counts as one.',
      'JavaScript · Math.ceil(' + key + ' / side)',
    )
    grid(
      'hit' + axis,
      block
        ? 'Read the ' + axis + ' coordinate of the cell hit by pick.'
        : 'Read the ' + axis + ' coordinate of the last surface crossing.',
      block
        ? 'The hit position is an integer cell address. A miss sets each coordinate to −1.'
        : 'The ray method records a continuous position only on success. A miss leaves the previous coordinates in place.',
      'Graphics · ' + (block ? 'cell' : 'intersection') + '.' + axis.toLowerCase(),
    )
    if (block)
      grid(
        'n' + axis.toLowerCase(),
        'Read the ' + axis + ' component of the face normal after pick.',
        'The crossed axis has sign +1 or −1. All components are zero on a miss or when the ray starts inside a solid cell.',
        'Graphics · normal.' + axis.toLowerCase(),
      )
  }
  grid(
    'side',
    'Read the edge length of a chunk.',
    'The same power of two applies to every axis. The final chunk can be shorter.',
    'JavaScript · chunkSize',
  )
  grid(
    'chunks',
    'Read the total number of chunks.',
    'A chunk ID ranges from zero to one below this count.',
    'JavaScript · chunkX * chunkY * chunkZ',
  )
  grid(
    'inside',
    'Check integer coordinates before accessing the grid.',
    'All three coordinates must be nonnegative and below the size of their axis.',
    'Python · 0 <= x < width and 0 <= y < height and 0 <= z < depth',
  )
  grid(
    'index',
    'Find the flat array offset of valid coordinates.',
    'Check bounds with inside first. The formula assumes valid inputs.',
    'JavaScript · x + width * (z + depth * y)',
  )
  grid(
    'chunkId',
    'Find the chunk that contains a grid point.',
    'Outside the grid the result is −1. Within it, the three chunk coordinates are flattened in X, Z, Y order.',
    'JavaScript · cx + chunkX * (cz + chunkZ * cy)',
  )
  grid(
    'markAll',
    'Schedule every chunk for remeshing.',
    'Sets all chunk flags while preserving the grid data.',
    'C++ · dirty.set() on a bitset',
  )
  grid(
    'cells',
    'Read one material byte per grid point.',
    block
      ? 'Material 0 is air. After direct host writes use rebuild to restore the occupancy counts and dirty flags.'
      : 'Treat this array as read-only. Samples below density 0.5 carry material 0.',
    'JavaScript · new Uint8Array(width * depth * height)',
  )
  grid(
    'palette',
    'Name a material for this grid.',
    'The compiler assigns consecutive byte IDs in declaration order. The first entry, air, has ID 0.',
    'C++ · enum class Material : uint8_t { Air, Stone }',
  )
  grid(
    'filled',
    'Read the number of occupied points in each chunk.',
    block
      ? 'A nonzero material contributes one to its chunk counter.'
      : 'Samples with density at least 0.5 count as occupied.',
    'JavaScript · filled[chunkId]',
  )
  grid(
    'solid',
    'Read the total number of occupied points.',
    'Edits maintain this count alongside the per-chunk counters. Reading it avoids scanning the grid.',
    'Python · sum(filled)',
  )
  grid(
    'distance',
    'Read how far the ray travelled before a hit.',
    block
      ? 'A miss resets the distance to zero. Test the returned material ID to distinguish a miss from starting inside a block.'
      : 'The ray direction is normalised. The distance is measured in lattice spacings and a miss sets it to −1.',
    'Graphics · distance(origin, hit)',
  )
}
for (const [key, meaning, op, analog] of [
  [
    'fill',
    'Fill a box with one material.',
    'The lower corner is included. Each maximum coordinate is excluded. The return value counts changed cells.',
    'NumPy · cells[y0:y1, z0:z1, x0:x1] = material',
  ],
  [
    'line',
    'Draw a segment of blocks.',
    'The longest axis determines the step count. The other coordinates are rounded at each step.',
    'Graphics · digital differential analyser',
  ],
  [
    'ball',
    'Paint a solid sphere of blocks.',
    'The integer brush compares squared distances within a clipped box.',
    'JavaScript · dx*dx + dy*dy + dz*dz <= r*r',
  ],
  [
    'count',
    'Count cells with a specific material ID.',
    'The generated function visits material bytes in the grid.',
    'Python · cells.count(material) on a list',
  ],
  [
    'get',
    'Read a material at integer coordinates.',
    'A request outside the grid returns air, material 0.',
    'JavaScript · inside(x,y,z) ? cells[index(x,y,z)] : 0',
  ],
  [
    'set',
    'Change one cell and mark affected chunks.',
    'A successful edit updates the material and occupancy counts. A boundary change can invalidate a neighbouring surface.',
    'Graphics · a voxel edit with mesh invalidation',
  ],
  [
    'replace',
    'Replace one material within a box.',
    'A negative old ID matches every material. Upper coordinates are exclusive.',
    'NumPy · box[box == old] = replacement',
  ],
  [
    'rebuild',
    'Recount occupied cells after direct writes.',
    'Scans the block grid, repairs the counters and marks all chunks for remeshing.',
    'NumPy · np.count_nonzero(cells) plus mesh invalidation',
  ],
  [
    'neighbors',
    'Count occupied cells sharing a face.',
    'Checks the two neighbours on each axis. Corners and diagonals do not count.',
    'Graphics · a six-neighbour stencil',
  ],
  [
    'top',
    'Find the highest solid cell in a column.',
    'Searches down the Y axis. An empty column returns −1.',
    'Python · max(occupied_heights, default=-1)',
  ],
  [
    'overlaps',
    'Test a box for occupied cells.',
    'The box is clipped to the grid. Touching a face without entering the block does not count.',
    'Graphics · axis-aligned box overlap',
  ],
  [
    'pick',
    'Find the first solid cell along a ray.',
    'Walks cell boundaries for at most 8,192 iterations. Returns the hit material ID or zero on a miss.',
    'Graphics · voxel traversal',
  ],
  [
    'mesh',
    'Extract visible quads from one chunk.',
    'Coplanar faces with matching material and direction can share a rectangle. Returns a quad count.',
    'Graphics · greedy meshing',
  ],
  [
    'noise',
    'Sample deterministic terrain noise.',
    'The seed and integer X and Z coordinates pick corner values. Smooth interpolation blends them.',
    'Graphics · 2D value noise',
  ],
  [
    'dirty',
    'Visit chunk IDs awaiting a surface update.',
    'An edit sets affected bits. Meshing a chunk clears its flag.',
    'C++ · a bitset of pending chunks',
  ],
  [
    'faces',
    'Read packed quads from the last successful mesh call.',
    'Each face uses two 32-bit words. Copy the used portion before extracting another chunk.',
    'JavaScript · faces.subarray(0, 2 * quads)',
  ],
])
  add('world.' + key, meaning, op, analog, 'voxels')
for (const [key, meaning] of Object.entries({
  field:
    'Read the value accepted by the most recent successful unpack. Packing a record does not update this value.',
  size: 'Read the exact frame length including the header.',
  pack: 'Encode a complete record into the packet buffer.',
  unpack: 'Check the header and frame length, then commit all fields.',
  bytes: 'Access the reusable byte buffer for the next frame.',
}))
  add(
    'packet.' + key,
    meaning,
    'The generated codec assigns fixed offsets for each field. Multi-byte quantities use little-endian order.',
    'Python · struct.pack and struct.unpack',
    'network',
  )
add(
  'rng',
  'Declare an independent, reproducible random stream with an integer seed.',
  'A stream occupies one 32-bit global. WebAssembly and native code execute the same wrapping steps without a system call. Use a separate stream per game system.',
  'C++ · a seeded random engine, such as std::minstd_rand',
  'random',
)
add(
  'xorshift32',
  'Replay older simulations that use the xorshift32 sequence.',
  'The three shifts are 13 left, 17 right and 5 left. Zero is remapped to one to avoid a fixed point.',
  'JavaScript · x ^= x << 13, x ^= x >>> 17, x ^= x << 5',
  'random',
)
for (const [key, meaning, op, analog] of [
  [
    'state',
    'Read the current stream state without advancing it.',
    'The host can snapshot this global alongside the rest of the simulation.',
    'Python · Random.getstate()',
  ],
  [
    'seed',
    'Start or resume the sequence at this integer.',
    'The call writes a single global. A seed of zero is valid for the default stream.',
    'Python · Random.seed(n)',
  ],
  [
    'next',
    'Advance the stream by one word.',
    'The default engine updates a 32-bit state and permutes its bits. The returned int can be negative.',
    'Java · Random.nextInt()',
  ],
  [
    'real',
    'Draw a real number from zero up to, but excluding, one.',
    'Converts the upper 24 bits to a multiple of 2⁻²⁴.',
    'Java · Random.nextFloat()',
  ],
  [
    'signed',
    'Draw a real from -1 up to, but excluding, 1.',
    'One real draw is doubled and shifted down by one.',
    'Rust · rng.random_range(-1.0..1.0)',
  ],
  [
    'int',
    'Draw an integer in the half-open interval [lo, hi).',
    'The compiler emits a rejection loop to avoid the bias of a simple remainder. An empty interval stops before the stream advances.',
    'Python · rng.randrange(lo, hi)',
  ],
  [
    'roll',
    'Roll a die with a positive number of sides.',
    'Draws in [0, sides) and adds one.',
    'Python · rng.randint(1, sides)',
  ],
  [
    'chance',
    'Test a probability with one random draw.',
    'Compares a real in [0, 1) to p. Even 0 and 1 advance the stream once.',
    'JavaScript · Math.random() < p',
  ],
  [
    'shuffle',
    'Reorder a fixed buffer in place.',
    'Uses a Fisher–Yates shuffle. The swap uses a temporary scalar without allocating a second copy.',
    'Python · rng.shuffle(items)',
  ],
  [
    'pick',
    'Choose a single element without removing it.',
    'Draws a valid index into a non-empty fixed buffer and returns that element.',
    'Python · rng.choice(items)',
  ],
])
  add('rng.' + key, meaning, op, analog, 'random')

add(
  'curve',
  'Define a value at exact times. Sample it in any order, in seconds.',
  'The compiler orders time comparisons into a balanced tree. Each segment evaluates a polynomial. There is no cursor, array or heap allocation.',
  'Godot · Curve.sample or an Animation track',
  'motion',
)
for (const [key, meaning, op, analog] of [
  [
    'at',
    'Compute the value at this time.',
    'At a key, use its exact value. Between keys, use the easing on the destination.',
    'Unity · AnimationCurve.Evaluate(time)',
  ],
  [
    'velocity',
    'Return the change per second.',
    'Evaluate the derivative of the segment and negate it on a return trip. A held segment has zero speed.',
    'Calculus · first derivative',
  ],
  [
    'duration',
    'Read the time of the last key.',
    'The compiler inserts this real constant at the use site.',
    'Web Animations · one-way duration in seconds',
  ],
  [
    'keys',
    'Read the number of keys.',
    'An int constant. The first key at zero counts.',
    'JavaScript · keyframes.length',
  ],
  [
    'period',
    'Read the length of one full path.',
    'The period doubles for pingpong. It equals the duration for a single pass or loop.',
    'CSS · duration of a complete cycle',
  ],
  [
    'mode.once',
    'Play once and stay at the endpoint.',
    'Times outside the curve return the nearest endpoint and zero speed.',
    'CSS · animation-fill-mode: both',
  ],
  [
    'mode.loop',
    'Repeat from the first key.',
    'Take the fractional part of time divided by the duration. Negative times wrap too.',
    'CSS · animation-iteration-count: infinite',
  ],
  [
    'mode.pingpong',
    'Move forward, then retrace the same path.',
    'Reflect time in the second half of a cycle. Velocity changes sign on the way back.',
    'CSS · animation-direction: alternate',
  ],
  [
    'ease.hold',
    'Jump at the destination key.',
    'Keep the starting value throughout the open segment.',
    'CSS · steps(1, end)',
  ],
  [
    'ease.linear',
    'Move at a constant speed between two keys.',
    'Interpolate by the fraction of the interval already travelled.',
    'GLSL · mix(a, b, t)',
  ],
  [
    'ease.smooth',
    'Start and finish a segment at rest.',
    'Apply the cubic weight u²(3 − 2u) to the distance.',
    'GLSL · smoothstep(0, 1, u)',
  ],
  [
    'ease.smoother',
    'Start and finish with zero velocity and zero acceleration.',
    'Apply a quintic polynomial to normalised time.',
    'Interpolation · smootherstep',
  ],
  [
    'ease.easeIn',
    'Start at rest and accelerate.',
    'The position changes by the square of the time fraction.',
    'JavaScript · u * u',
  ],
  [
    'ease.easeOut',
    'Slow down to a stop.',
    'Multiply the time fraction by two minus itself.',
    'JavaScript · 1 - (1 - u) ** 2',
  ],
])
  add('curve.' + key, meaning, op, analog, 'motion')

add(
  'volume',
  'Declare a 3D grid of sampled densities with a material palette.',
  'Each sample uses one 32-bit float and one material byte. A shared vertex and index workspace handles one chunk at a time.',
  'Rust · a scalar grid and a Surface Nets extractor',
  'volume',
)
for (const [key, meaning, op, analog] of [
  [
    'material',
    'Read the palette ID at integer coordinates.',
    'Solid samples have a nonzero ID. Empty and out-of-bounds samples return zero.',
    'integer texture lookup',
  ],
  [
    'clear',
    'Empty the volume and schedule a complete mesh update.',
    'The operation visits every sample, zeros densities and materials and updates the occupancy counts.',
    'clearing a 3D texture',
  ],
  [
    'density',
    'Read the raw sample densities.',
    'Use values in [0, 1] for the shape. A value of 0.5 or greater counts as solid. Edit through the volume methods.',
    'a single-channel floating-point texture',
  ],
  [
    'spacing',
    'Read the sample step currently used for extraction.',
    'The default is one. The detail method accepts powers of two up to the chunk edge.',
    'a mesh sampling stride',
  ],
  [
    'vertices',
    'Read the vertex count from the last successful mesh call.',
    'Only the first three times this count of position and normal values are in use.',
    'a vertex count',
  ],
  [
    'triangles',
    'Read the triangle count from the last successful mesh call.',
    'Each triangle references three vertices in the current chunk.',
    'an index count divided by three',
  ],
  [
    'positions',
    'Read vertex positions from the current chunk mesh.',
    'Each vertex occupies three floats in X, Y, Z order. Copy the used portion before the next mesh call.',
    'a position attribute',
  ],
  [
    'normals',
    'Read the direction used to light each vertex.',
    'Three floats store each normal. A zero gradient falls back to the positive Y direction.',
    'a normal attribute',
  ],
  [
    'materials',
    'Read the material ID of each mesh vertex.',
    'There is one palette byte per vertex in the extracted chunk.',
    'a palette index attribute',
  ],
  [
    'indices',
    'Read the triangles of the current chunk.',
    'Each consecutive triple of integers names three vertices. The next mesh call reuses this buffer.',
    'an index buffer',
  ],
  [
    'get',
    'Read a density at integer coordinates.',
    'Out of bounds the value is zero. Inside, X is contiguous, then Z and Y.',
    'grid[x, y, z]',
  ],
  [
    'sample',
    'Read density between lattice points.',
    'Trilinear interpolation blends the eight surrounding densities.',
    'textureSample on a 3D texture',
  ],
  [
    'set',
    'Change a sample and optionally the material.',
    'A changed point invalidates chunks whose surface can depend on that point. The affected region extends by the current sample spacing.',
    'a grid write and a dirty-region update',
  ],
  [
    'ball',
    'Add a sphere of material.',
    'The brush clips its bounding box to the volume and writes a fractional shell.',
    'a union with a sphere',
  ],
  [
    'carve',
    'Remove a sphere of material.',
    'One brush updates both the field and the affected chunks.',
    'a sphere subtraction',
  ],
  [
    'stroke',
    'Sweep material between two points.',
    'Samples the distance to the nearest point of a line segment.',
    'a capsule union',
  ],
  [
    'tunnel',
    'Subtract a capsule between two points.',
    'A swept sphere cuts through an overhang and invalidates only the affected area.',
    'a capsule subtraction',
  ],
  [
    'paint',
    'Recolour solid samples inside a sphere.',
    'The brush preserves the density and edits material IDs.',
    'a 3D paint tool',
  ],
  [
    'mesh',
    'Extract indexed triangles for one chunk.',
    'One vertex is shared by faces incident to a cell. The next mesh call overwrites the output buffers.',
    'surface nets',
  ],
  [
    'ray',
    'Look for a crossing of the density threshold.',
    'Advances by 0.25 units, then uses ten bisections. A very thin grazing intersection can be missed.',
    'fixed-step ray marching',
  ],
  [
    'detail',
    'Set uniform sample spacing.',
    'A new power-of-two step invalidates all chunks. Each doubling can hide small details.',
    'a discrete level of detail',
  ],
  [
    'dirty',
    'Iterate over the chunks that may have changed.',
    'A compact bit set is cleared one chunk at a time by successful extraction.',
    'a dirty bit set',
  ],
  [
    'smooth',
    'Use interpolated edge crossings and smooth normals.',
    'Average the intersection points in each cell and use the local density gradient for its normal.',
    'smooth-shaded surface nets',
  ],
  [
    'faceted',
    'Snap vertices to a coarser pattern inside each cell.',
    'The renderer can compute a normal per triangle to keep the surface visibly faceted.',
    'flat shading',
  ],
  [
    'block',
    'Place each vertex at the centre of its cell.',
    'Adjacent coplanar faces remain separate in this mode. For greedy face merging, use world.',
    'a block mesh',
  ],
])
  add('volume.' + key, meaning, op, 'Graphics · ' + analog, 'volume')
add(
  'limit',
  'Set a hard ceiling on a growable list or string.',
  'Space is requested on demand, starting with up to eight slots. The compiler checks the worst case against the storage budget.',
  'Rust · Vec::try_reserve with an explicit size check',
  'collections',
)
add(
  'big',
  'Declare exact signed integer storage with a decimal digit budget.',
  'Groups of four decimal digits occupy 32-bit words. Each variable has two banks. A successful operation changes the active bank only after the new value is complete.',
  'Python · int or Rust · num_bigint::BigInt with an explicit digit ceiling',
  'big',
)
add(
  'n',
  'Keep a decimal integer exact from the first digit, including digits beyond the range of int.',
  'The compiler packs groups of four digits directly into program data. No floating point conversion is involved.',
  'JavaScript · 9007199254740993n',
  'big',
)
for (const [key, meaning] of Object.entries({
  digits: 'Read the number of decimal digits, without the sign. Zero has one digit.',
  negative: 'Read the sign of this number.',
  capacity: 'Read the maximum number of decimal digits.',
  digit: 'Read a digit starting at zero on the right, or return -1 if out of bounds.',
  writeTo:
    'Format the signed decimal digits in a text collection. Returns false if they do not fit.',
  compare: 'Return -1, 0 or 1 for less, equal or greater.',
  set: 'Copy an exact integer.',
  add: 'Add an integer.',
  sub: 'Subtract an integer.',
  mul: 'Multiply by an integer.',
  div: 'Divide and truncate towards zero.',
  rem: 'Take the signed remainder.',
  negate: 'Change the sign.',
})) {
  add(
    'big.' + key,
    meaning,
    'The implementation uses bounded decimal arrays in the generated program on both targets.',
    'JavaScript · BigInt arithmetic',
    'big',
  )
  if (['set', 'add', 'sub', 'mul', 'div', 'rem', 'negate'].includes(key))
    add(
      'big.try' + key[0].toUpperCase() + key.slice(1),
      meaning + ' Return false on failure.',
      'Overflow or division by zero leaves the previous value readable.',
      'Rust · checked arithmetic',
      'big',
    )
}
export const terms = Object.freeze(table)
const sequences = new Set(['text', 'list', 'ring'])
const shared = new Set(['capacity', 'limit', 'reserve', 'empty', 'full', 'clear'])
const values = new Set(['push', 'tryPush', 'pop', 'first', 'last', 'get'])
function memberKey(kind, name) {
  if (!sequences.has(kind)) return kind + '.' + name
  if (name === 'len') return 'len'
  if (!shared.has(name)) {
    if (name === 'shift') {
      if (kind !== 'ring') return
    } else if (values.has(name)) {
      if (kind === 'text') return
    } else if (kind !== 'text') return
  }
  return 'seq.' + name
}
export function describe(key) {
  if (typeof key !== 'string') return
  if (table[key]) return table[key]
  const [owner, name, ...extra] = key.split('.')
  if (extra.length || !name || !sequences.has(owner)) return
  const entry = table[memberKey(owner, name)]
  if (entry) return { ...entry, key }
}

// Look up names using the surrounding program, so a call to a user-defined
// step() never acquires the meaning of Net.step().
export function references(source, project = {}) {
  const decls = new Map(),
    definitions = new Map(),
    locals = project.locals ?? new Map(),
    frames = new Map(),
    out = new Map()
  const definition = name => definitions.get(name) ?? project.globals?.get(name)
  let tokens
  try {
    tokens = project.tokens ?? lex(source, '<listing>')
  } catch {
    return out
  }
  const tokensOnly = syntaxTokens(tokens)
  try {
    const defs = project.definitions ?? parseTokens(tokensOnly)
    for (const def of defs) {
      if (def.kind === 'fn')
        for (const local of def.body) {
          if (local.kind !== 'scratch') break
          frames.set(local.t.pos, {
            key: local.t.text === 'buffer' ? 'buffer.local' : 'scratch',
            context: local.id.text + ' · ' + (local.size?.value ?? 'fixed') + ' slots per call',
          })
        }
      if (def.test !== undefined) continue
      if (def.kind === 'view') {
        frames.set(def.t.pos, { key: 'view', context: def.title })
        frames.set(def.mode.pos, { key: 'view.' + def.mode.text, context: def.title })
        continue
      }
      if (def.kind === 'module' || def.kind === 'import') {
        frames.set(def.t.pos, { key: def.kind, context: def.id.text })
        continue
      }
      const name = def.id.text
      definitions.set(name, def)
      if (def.kind === 'struct' || def.kind === 'enum') {
        frames.set(def.t.pos, { key: def.kind, context: name })
        decls.set(name, name)
        continue
      }
      for (const field of def.fields ?? [])
        frames.set(field.id.pos, {
          key: def.kind === 'packet' ? 'packet.field' : 'field.column',
          context: name + '.' + field.id.text + ' · ' + field.ty,
        })
      for (const [index, color] of (def.palette ?? []).entries())
        frames.set(color.pos, {
          key: def.kind + '.palette',
          context: name + '.' + color.text + ' · ' + index,
        })
      for (const layer of def.layers ?? [])
        frames.set(layer.act.pos, { key: layer.act.text, context: name })
      let note = ''
      if (def.kind === 'curve') {
        const mode = def.mode?.text ?? 'once'
        note = name + ' · ' + def.keys.length + ' keys · ' + mode
        if (def.mode) frames.set(def.mode.pos, { key: 'curve.mode.' + mode, context: note })
        for (const p of def.keys)
          if (p.easing)
            frames.set(p.easing.pos, { key: 'curve.ease.' + p.easing.text, context: note })
      } else if (def.kind === 'packet')
        note = name + ' · ' + def.fields.length + (def.fields.length === 1 ? ' field' : ' fields')
      else if (def.kind === 'rng')
        note =
          name +
          ' · 4 bytes · ' +
          (def.x.name === 'xorshift32' ? 'xorshift32' : 'PCG RXS-M-XS 32/32')
      else if (def.kind === 'net') {
        const sizes = [def.dims[0], ...def.layers.map(v => v.width)]
        if (sizes.every(n => n?.kind === 'num')) {
          const dims = sizes.map(n => n.value)
          const weights = dims.slice(1).reduce((s, n, i) => s + (dims[i] + 1) * n, 0)
          note =
            name +
            ' · ' +
            dims.join(' → ') +
            ' · ' +
            weights.toLocaleString('en-US') +
            ' trainable parameters'
        }
      } else if (def.kind === 'big') {
        note = name + ' · ' + (def.size.value ?? 'bounded') + ' decimal digits'
      } else if (def.kind === 'fn') {
        note =
          name + '(' + def.params.map(p => p.id.text + ': ' + p.ty).join(', ') + ') → ' + def.ty
      } else if (def.kind === 'world' || def.kind === 'volume' || def.kind === 'tensor') {
        if (def.dims.every(d => d.kind === 'num'))
          note = name + ' · ' + def.dims.map(d => d.value).join(' × ')
      } else if (def.size?.kind === 'num')
        note =
          name +
          ' · ' +
          def.size.value.toLocaleString('en-US') +
          (def.kind === 'text' ? ' bytes' : ' slots')
      decls.set(name, note || name)
    }
    if (!project.locals) sourceScopes(defs, { references: locals, tests: true })
  } catch {
    /* Partial input in the editor still gets keyword help. */
  }
  const calls = [],
    indices = []
  let indexedOwner
  for (const [i, t] of tokensOnly.entries()) {
    if (t.kind === 'end' || t.kind === 'text') continue
    const word = t.text,
      prev = tokensOnly[i - 1]?.text,
      next = tokensOnly[i + 1]?.text
    if (word === '(')
      calls.push(
        tokensOnly[i - 2]?.text === '.' ? definition(tokensOnly[i - 3]?.text)?.kind : undefined,
      )
    if (word === ')') calls.pop()
    if (word === '[') indices.push(prev)
    if (word === ']') indexedOwner = indices.pop()
    // A parameter or loop variable named count, limit or index has its own
    // binding. A keyword card would describe an unrelated operation.
    if (locals.has(t.pos)) continue
    const token = prev === '.' ? tokensOnly[i - 2] : undefined
    const alias = token && locals.get(token.pos)
    const owner =
      alias?.kind === 'each' ? alias.ty : token?.text === ']' ? indexedOwner : token?.text
    const def = definition(owner)
    const kind = alias?.kind === 'scratch' ? 'buffer' : def?.kind
    let key = word,
      context
    if (frames.has(t.pos)) {
      const term = frames.get(t.pos)
      if (table[term.key]) out.set(t.pos, { ...term, token: word })
      continue
    }
    if (!token && word === 'view' && !definition(word)) continue
    if (['struct', 'enum', 'module', 'import'].includes(word)) continue
    if (word === 'mut' && prev !== ':') continue
    if (!token && word === 'curve' && definition(next)?.kind !== 'curve' && !definition(word))
      continue
    if (t.kind === 'num') {
      const suffix = word.match(/(?:ms|deg|f64|f32|s|n)$/)
      if (!suffix || /^0[xXbB]/.test(word)) continue
      key = suffix[0]
    } else if (token) {
      const field = def?.fields?.find(x => x.id.text === word)
      const member = memberKey(kind, word)
      const material = def?.palette?.findIndex(x => x.text === word) ?? -1
      if (field) {
        key = kind === 'packet' ? 'packet.field' : 'field.column'
        context = owner + '.' + word + ' · ' + field.ty
      } else if (material >= 0) {
        key = kind + '.palette'
        context = owner + '.' + word + ' · ' + material
      } else if (table[member]) key = member
      else if (!['index', 'len', 'rows', 'cols'].includes(word)) continue
      context ??= decls.get(owner) ?? owner
    } else if (next === ':' && (prev === '(' || prev === ',')) {
      if (calls.at(-1) !== 'net' || (word !== 'rate' && word !== 'momentum')) continue
      key = 'net.' + word
    } else if (definition(word)) {
      key = definition(word).kind
      context = decls.get(word) ?? word
    } else if (next && definition(next)?.kind === word) context = decls.get(next)
    else if (word === 'count' && next !== '(') continue
    else if (word === 'limit' && prev !== ']') continue
    else if (['index', 'len', 'rows', 'cols'].includes(word)) continue
    if ((key === 's' || key === 'n') && t.kind !== 'num') continue
    if (key === '_' && next !== '=>') continue
    if (!table[key]) continue
    out.set(t.pos, { key, context, token: word })
  }
  return out
}
