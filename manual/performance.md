# Performance and memory

Open the [interactive results](https://veyra-lang.github.io/veyra/benchmarks/), select a target and choose an opponent. The right edge of each row names the faster implementation. Open a row to see the fastest language overall, the time for one call and what each implementation calculates. The raw report divides the other implementation's median by Veyra's median. A ratio below one favours the other implementation.

## Choose the target CPU

The recorded native comparison lists the processor, OS and compiler flags under **Method** on the results page. For a local experiment, compare the same inputs on the same machine and record the processor with the flags. These two commands produce a portable build and a build specialized for the current CPU.

```sh
veyra build game.vey --native -o portable
veyra build game.vey --native --cpu native -o local
```

The native CPU option also works for libraries. A binary built this way can use instructions missing on a different machine. Leave the option out for distribution. It does not affect WebAssembly.

## What the 120 tasks measure

Twelve groups contain ten independent algorithms each. The same source generator emits an implementation in five target languages from a restricted Python reference. This keeps loop bounds and representations close. It also excludes many optimisations an experienced author could introduce by changing the algorithm.

All four input sets are measured. Each run first checks every answer on all four sets. It then warms up the target, chooses a separate batch size for each candidate and measures 21 rounds. The starting implementation rotates. Native Go and CPython run separately. Compilation, loading, drawing and file access are outside the timer.

In the table, a win requires the entire paired 95% bootstrap interval for that task to lie on one side of equal speed. An interval crossing 1 leaves the outcome unclear. The last column is the median of 120 ratios of Rust time to Veyra time. A value of 1.2 means Rust took 20% longer on the middle comparison. It does not predict the speedup of an application.

| Input | Target | Veyra faster | Unclear | Rust faster | Median ratio |
| --- | --- | ---: | ---: | ---: | ---: |
| Random A | WebAssembly | 105 | 8 | 7 | 1.309× |
| Random A | Native | 75 | 41 | 4 | 1.139× |
| Random B | WebAssembly | 104 | 10 | 6 | 1.305× |
| Random B | Native | 73 | 45 | 2 | 1.147× |
| Ramps | WebAssembly | 94 | 23 | 3 | 1.321× |
| Ramps | Native | 67 | 52 | 1 | 1.159× |
| Constant | WebAssembly | 101 | 16 | 3 | 1.411× |
| Constant | Native | 76 | 41 | 3 | 1.163× |

## Why a task wins or loses

- [Counting set bits](https://veyra-lang.github.io/veyra/benchmarks/bits.html) has independent operations. Veyra recognises the bit-clearing loop and combines several vectors. Compare with the explicit Rust vector implementation as well as a scalar loop.
- [All-pairs shortest paths](https://veyra-lang.github.io/veyra/benchmarks/#web-floyd) updates a matrix. Several destinations can share a pivot. Inspect the instruction counts to see which loads and branches the compiler removed.
- [Collision impulses](https://veyra-lang.github.io/veyra/benchmarks/#web-impulses) update neighbouring velocities. The next comparison can depend on the result of the previous collision. Processing four pairs at once can change the answer. The scalar path preserves this order.
- [Sand redistribution](https://veyra-lang.github.io/veyra/benchmarks/#web-sand) has conditional writes to neighbouring cells. Unlike the independent bit counts, two updates can target the same address. Counting loads alone cannot identify the cause of the timing difference.

The native comparison with the previous compiler includes the [call adapter](https://github.com/veyra-lang/labs/blob/main/bench/atlas/native-glue.mjs). Both versions use the same C compiler and flags. The previous build checks a status and reads an output argument. The current build returns a scalar directly. This affects small calls in particular.

[Compare with the earlier build](https://veyra-lang.github.io/veyra/benchmarks/#retest) selects the twelve tasks where the previous compiler trailed Rust by the largest factor on WebAssembly. Both versions perform the same work in the new run. The instruction counter uses separate binaries. It checks the answers and scratch arrays. A count describes the generated program on one input. It cannot establish the exact cost of a CPU instruction.

## Profile an actual game

The [frame explorer](https://veyra-lang.github.io/veyra/benchmarks/frames.html) follows six complete games. Select **Rules per tick** to inspect the cost of the Veyra simulation. Select **Drawing** to see how much time the graphics code spent rendering one state. The duration of one render is not the duration of a complete display cycle.

Each game ran five times. Every run had to finish with the same observations as the original input recording. A separate export captured the matching frames. You can [bring a local recording](desktop.md) to the same chart. See the [recording driver](https://github.com/veyra-lang/labs/blob/main/tools/studio-profile.mjs) for the exact commands.

## Measure the cost of a call into native code

In the [Godot comparison](https://veyra-lang.github.io/veyra/benchmarks/godot.html), select **One call per hit**. The game makes 4,096 calls from GDScript to a Veyra function. Compare the next row with the loop moved into Veyra, then try the row that copies data from and to Godot arrays. These measure different integration costs. The fastest arithmetic can still make a slow frame when thousands of tiny calls cross the boundary.

The study checks the same four inputs with typed GDScript and two versions of the native extension. One imposes a work budget on each call. The other trusts the code and omits the counter. Only the last input is timed. Import, rendering and physics outside the timed function can still dominate frame time. See [how to reproduce the experiment](https://github.com/veyra-lang/labs/tree/main/bench/godot) and [how to build a Godot extension](godot.md).

## Where a large number comes from

[Count the same bits five ways](https://veyra-lang.github.io/veyra/benchmarks/bits.html) compares an ordinary Veyra loop to the same loop in Rust, the Rust standard operation and two hand-written vector implementations. Set every bit in every word. The answer must be 131,072. Run the measurement again with one bit per word. The new answer is 4,096. Only the data changed.

The Veyra optimiser recognises the step that clears one bit. It accumulates the count in groups of sixteen vectors before widening the byte lanes. Rust can make the same choice explicitly. Compare against both hand-written versions before attributing the difference to the language. This experiment measures one operation. It contributes no extra rows to the 120-task table.

To compare compilation itself, open [the compiler benchmark](https://veyra-lang.github.io/veyra/benchmarks/compile.html). For one of your own programs, use **Compare builds** in the [playground](https://veyra-lang.github.io/veyra/lab/#lift/build). Generating a module quickly and executing it quickly are separate goals.

## Compare representations before languages

In the separate packed-mask benchmark, a million flags occupy 128 KiB per column. A byte-per-flag column occupies 1 MiB. Veyra completed the packed operation in roughly 5.97 µs. Rust using bytes took about 46.28 µs. Rust with packed words took about 5.76 µs. The large ratio mostly describes storage and work per instruction. See [all layouts](https://veyra-lang.github.io/veyra/benchmarks/#layout).

The three layout experiments also test movement and routing. A movement batch starts from the same state and runs exactly seventeen steps. The driver checks the bytes after the batch. The grid calculation minimises cost when allowed moves are east and south.

## Reproduce the suite

Use a POSIX host with Node.js, Python 3, Rust including `wasm32-unknown-unknown`, Zig, Go, and C and C++ compilers. The recorded versions and flags are in the report. The build looks at `RUSTC`, `ZIG`, `GO`, `CC`, `CXX` and `PYTHON` when an executable is outside the ordinary search path.

```sh
npm ci
npm test
npm run bench:atlas
npm run bench:bits
python3 -B bench/atlas/verify.py
npm run bench
npm run bench:demos
npm run stress
```

The full atlas rebuilds all targets. The separate layout test reads checked-in reference binaries under `bench/prebuilt`. Rebuild them with `node bench/build.mjs` before changing their sources. NumPy results appear only when Python can import NumPy.

For each [demo](https://veyra-lang.github.io/veyra/#gallery), the measured operation compares default Veyra with the same code compiled with the optimiser and SIMD disabled. The driver checks the result, globals and final memory. Drawing and I/O are excluded. A small or negative difference is still reported. This comparison examines the compiler settings. It cannot establish a win against another language.

## User interface measurements

The [DOM comparison](https://veyra-lang.github.io/veyra/benchmarks/dom.html) measures attached lists with 120 or 1,200 keyed rows. It includes a direct TypeScript implementation with the same minimum-move algorithm as Veyra. Use `npm run bench:dom` with Playwright's Chromium and WebKit installed. The [list report](https://github.com/veyra-lang/labs/blob/main/results/dom-0.2.0.json) separates commit, forced layout, mutation counts and frame callbacks.

The 36 comparisons with layout combine two browsers, two list sizes and nine operations. The run checked 7,776 timed batches. A directional result needs a median gap of at least five percent and agreement in at least 27 of 36 rounds. Veyra JSX took less time than React DOM in 23 comparisons. In 13 the difference was unclear. Direct TypeScript was faster than JSX in four, with 32 unclear results. Veyra Rows took less time than direct TypeScript in six, with 30 unclear results. Rows requires a fixed text template and integer keys.

The [form experiment](https://github.com/veyra-lang/labs/blob/main/results/dom-editor-0.2.0.json) checked 55,296 edits to a control and its calculated output. In each batch of 96 edits, Veyra JSX 0.1.3 called the neighbouring chart 96 times. Veyra JSX 0.2.0 and React left the chart alone. In four comparisons across two browsers and two controls, Veyra JSX was faster than React in two. Direct TypeScript was faster than JSX in two. Each pair had two unclear results. The list and form timings exclude [server rendering and hydration](react.md#keep-a-name-typed-before-startup).

## Memory experiments

[Run the memory experiment](https://veyra-lang.github.io/veyra/benchmarks/memory.html). In this example a new WebAssembly instance has zero linear-memory pages. One reading and its short label require one 64 KiB page. A batch that fills the 100,000-item limit occupies seven pages, or 458,752 bytes. Clearing both collections returns their storage to those collections for reuse. A fresh instance starts with zero pages again.

The [stress report](https://github.com/veyra-lang/labs/blob/main/results/memory.json) contains thirteen workloads. After warm-up, the driver records process memory, runs a fixed batch, requests garbage collection and samples again. It checks buffer identity for fixed instances, enforces a history cap and releases temporary instances. One run included 720 fresh 1 MiB instances, 120,000 state-history operations and 300,000 subscription cycles.

In that run, the final `arrayBuffers` counter matched its starting value in all thirteen tests. Heap and resident size changed. Runtime caches, the allocator, browser rendering, the process stack and native libraries live outside the language's fixed buffers. A finite run cannot prove that every program is free from leaks.

On macOS, use `node tools/native-memory.mjs` to check a separate executable with the system leak detector. The [exit-time result](https://github.com/veyra-lang/labs/blob/main/results/native-memory.json) covers 1,000 sequential allocations, updates, resets and releases. During each cycle a list reaches its 16,384-element limit. The test checks that reset releases both dynamic buffers before growing them again. An exit-time check does not measure how high memory use rose while the program was running.

## Optimise a real application

1. Measure the action from input to a visible correct result. Record the device, browser, viewport and workload.
2. Keep the same data layout in both versions. Compare a typed-array implementation with a typed-array implementation.
3. Include data transfer. A Wasm kernel that finishes in a microsecond can still make a small task slower.
4. Use `inspect` to see whether a loop was widened. Compare with `--scalar`. Remove one change at a time.
5. Check correctness at sizes just below, equal to and just above a vector group or chunk boundary.
6. Measure again after a long session. Separate peak memory, retained memory and time spent collecting garbage.
