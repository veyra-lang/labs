# What changed in Veyra 0.4.0

[Run the example](../README.md#run-the-040-source-build) · [Game replays and timings](play/README.md) · [Raw measurements](play/results)

These 14 design decisions describe what changed, how to check it and where the limits are. You can run the examples directly from a Labs checkout.

## 1. Integer overflow

**How can a program catch an overflow in a healing action while allowing a hash to wrap?**

`run` and `test` check integer arithmetic in source programs. Use `+%`, `-%` and `*%` for intentional wrapping. For compiled modules, use `build --checked`. The Wasm backend can omit a check when it proves the result is in range after evaluating the operands.

The third healing call reports `V3009`. Across 112 generated programs, all 57,344 results agreed, including 16,286 traps. A further 41,148 calls exercised bounds, counters and overlapping writes.

When the range is uncertain, the check stays in place. One regression test covers an inner loop that can bring a counter to its limit just before the next increment in both C and Wasm.

[Checked arithmetic tests](https://github.com/veyra-lang/veyra/blob/11636ed125bb7983afefc65a0d78d0e632b2c74b/tests/host/checked.py)

## 2. Runtime diagnostics

**How can an error report an index when computing it changes state?**

The runtime keeps the values it has already evaluated. An out-of-bounds access reports the file, location, full field path, index and length. A slice reports both bounds. Overflow reports the operator and operands. An invalid variant tag reports its value and the number of valid variants.

Tests cover fields with the same name in two arrays, tensor axes, corrupt data, slices, fills, calls across files, Unicode, CRLF and a successful test immediately after a trap.

Reevaluating an expression to format an error could repeat its side effects. A module built without metadata has no source location table.

[Runtime diagnostic tests](https://github.com/veyra-lang/veyra/blob/11636ed125bb7983afefc65a0d78d0e632b2c74b/tests/host/quality.py)

## 3. Multiple diagnostics

**Where can parsing resume without generating misleading follow-up errors?**

The compiler resumes at the next independent body with known boundaries. It reports one error per body, up to 20 per request. The CLI, JSON output, browser compiler and language server share the same list.

Five diagnostics matched five separate compilations. A file with 25 invalid functions produced the first 20 errors. Tests also cover compiler reuse and scopes across linked files.

Parsing stops if the scanner or a malformed header leaves the next boundary uncertain. Specializing a function multiple times does not duplicate the same diagnostic.

[Diagnostic tests](../tests/checked-runtime.test.mjs)

## 4. Double precision

**When should a conversion affect the precision of a literal?**

An unsuffixed decimal in `double(0.1)` rounds directly to binary64. A value already stored as `real`, a literal with the `f32` suffix and an integer division keep their original precision.

`double(0.1)` now equals `0.1f64`. Writing `double(real(0.1))` explicitly reproduces the previous value of `0.10000000149011612`.

Older simulations using `double(0.1)` can produce different results. Use the explicit `real` conversion when replaying them at their original precision.

[Literal type checking](https://github.com/veyra-lang/veyra/blob/11636ed125bb7983afefc65a0d78d0e632b2c74b/compiler/engine/types.vey)

## 5. CPU targeting

**How can a developer avoid shipping a binary that requires local CPU features?**

`--cpu native` requires an explicit native executable or library target. The compiler selects an architecture-specific flag and keeps local and portable builds in separate cache entries.

Tests switch profiles, return to portable code, reuse objects, change headers and reject unknown or repeated flag values.

Run a CPU-specific build on a compatible processor. Speedups depend on the workload. Reusing a C object may save little time on a small example.

[Native object cache](https://github.com/veyra-lang/veyra/blob/11636ed125bb7983afefc65a0d78d0e632b2c74b/compiler/object-cache.h)

## 6. Records and variants

**How can a program avoid partial writes and distinguish fields with the same name?**

Records and variants can be nested and stored in `state`, `const` and buffers. An event can carry an item and its position. The compiler evaluates every field before the first write. Public records with scalar fields use named slots. Static libraries with this interface use ABI 2.

All 3,000 card game states matched after decoding gifts as `Gift`. The module with metadata shrank from 15,938 to 15,620 bytes. Navigation with `Corners` passed 1,600 routes and 640 snapshots, and its module shrank from 10,598 to 10,420 bytes.

A value cannot contain itself. Only the active variant in an event is checked. Saved games keep the three numeric gift IDs, and unknown IDs decode to `Invalid`. Variants and `int?` remain internal to the program.

[Card game example](../gallery/cards/extension.vey)

## 7. Vectors and Rover replays

**How can two 3D vectors be added without calling an operand function three times?**

The compiler evaluates each operand once, from left to right. Supported operations include addition, subtraction, scaling, division, `dot`, `length` and 3D `cross`. These operations replaced six helper functions in Rover Rally.

All 150 snapshots matched across five Rover 2.8.0 tracks with 1, 6, 31 and 201 cars, including recovery from tick 1,200. The 0.4.0 build is 92,191 bytes with metadata. The archived 2.8.0 build is 88,021 bytes.

Rover 2.8.0 used fingerprint `6352b3c7586aa724`. The coordinated 2.9.0 release moved both peers to the 0.4.0 build with fingerprint `10628840b8dd8352`. The fingerprint covers the host rules as well as the module. Vector fields must all have the same type, either `real` or `double`.

[Rover replay checks](rover.mjs)

## 8. Optional integers

**How can a lookup represent a missing result when every integer, including zero and −1, is valid?**

`int?` stores presence separately. A failed lookup returns `none`. A successful `guard let` extracts the value. The fallback after `else` runs only when the value is absent.

Zero, −1 and both integer limits remain valid results. Tests cover `none` in `if`, `?:` and `match`. A counter confirms that successful lookups skip the fallback. Engine navigation uses `int?` to find a neighboring cell.

The optional type currently supports integers. Variants can represent multiple outcomes or different payload types.

[Optional integer tests](https://github.com/veyra-lang/veyra/blob/11636ed125bb7983afefc65a0d78d0e632b2c74b/tests/option.vey)

## 9. Wide integers

**How can JavaScript receive an integer larger than 2⁵³ without losing precision?**

`u32`, `i64` and `u64` are available in literals, constants, locals, private functions and buffers. JavaScript uses `BigInt64Array` and `BigUint64Array` for 64-bit buffers. Godot can exchange exact pairs of words.

C, Wasm and Python agreed on 39,750 calls, including 1,668 traps. Wide sums passed 3,200 additional calls per mode and 1,552 shifted-window cases. All 64 bits of the FNV-1a result matched C.

Public numeric parameters, record fields, `state` and GPU interfaces still exclude 64-bit integers. Passing a wide value through JavaScript `Number` could silently lose bits.

[Wide integer tests](https://github.com/veyra-lang/veyra/blob/11636ed125bb7983afefc65a0d78d0e632b2c74b/tests/words.vey)

## 10. Exhaustive matches and record updates

**Can a guarded arm cover a case when its condition might be false?**

Patterns now support ranges such as `0..5` and `0..=5`, alternatives, guards and short names such as `.Case`. A record can be copied with selected fields replaced. A complete partition of `int`, `u32`, `i64`, `u64` or `bool` can omit `else`.

Both forms of `match` agreed with an independent Python search in 2,712 checks. The compiler detects a single missing value in a domain of 2⁶⁴ values. Tests cover signed boundaries, empty and overlapping intervals, guards and single evaluation of the original record.

A guarded arm leaves its case open. Alternatives that bind different names require separate arms.

[Pattern tests](https://github.com/veyra-lang/veyra/blob/11636ed125bb7983afefc65a0d78d0e632b2c74b/tests/patterns.vey)

## 11. Local modules

**Which files can a program load, and who owns their state?**

File-based commands resolve relative imports, order dependencies and load each shared file once. Each instance owns its state. Engine navigation and the 2D starter project use separate modules.

All 1,204 ticks of the 2D project matched, including events and memory. The final hash remained `27267b29`. The delivery example imports a depot with its own counter.

Imports reject URLs, absolute paths, parent traversal, symbolic links and cycles. In a browser, the host supplies source files. Language visibility rules cannot hide state from that host.

[Delivery example](https://github.com/veyra-lang/veyra/blob/11636ed125bb7983afefc65a0d78d0e632b2c74b/examples/dispatch/run.vey)

## 12. Shared numeric functions

**What does it take to share one sorting algorithm across three types?**

A private function can declare one type parameter `T` constrained to `number`. The `Numeric` library provides heapsort, lower bound and search for `int[]`, `real[]` and `double[]`.

Tests cover empty arrays, duplicates, matching element types and rejection of mixed arguments. After self-compilation, the regenerated C and Wasm matched the original build byte for byte.

Generating three specializations adds code even when a program uses only one type. This implementation leaves generic user types, interfaces and compile-time evaluation out of scope.

[Numeric library](https://github.com/veyra-lang/veyra/blob/11636ed125bb7983afefc65a0d78d0e632b2c74b/library/numeric.vey)

## 13. Runtime performance

**Which writes can be skipped, and where do the speedups hold?**

The compiler writes only changed columns, processes groups of values with SIMD and uses known index bounds. When a group could overflow, scalar execution preserves the original order of faults and writes.

All 20,736 results from 216 programs matched, including 3,645 traps. Updating one field produced the same 231 bytes as a manual update. Across three recorded game runs, the default build took 9.4% less time than C++ in Node 22, 14.9% less in Node 25 and 32.7% less on ARM64.

The workload and execution mode matter. In the same game, Wasm with checked integers took 28% and 17% longer than C++ in Node 22 and 25 respectively. Engine with a per-frame work budget took 39% and 26% longer. The C++ measurements did not impose an equivalent budget.

[Replay methodology and timings](play/README.md)

## 14. Model evaluation and test snapshots

**How can a test distinguish editing a program from copying an example, and avoid accepting an error as the expected result?**

Two experiments use 30 tasks each. One tests edits to existing projects. The other compares equivalent rules in Veyra, Zig and MoonBit. The `test --update` command previews changes. With `-o`, it rechecks the result before writing a new file and leaves the existing file intact.

The experiments made 2,294 calls to three local models. The best project-editing result with examples and feedback was 9 of 30. In the language comparison, each accepted expression was checked against all 16,641 input pairs.

One deterministic run with small models cannot establish a language ranking. Snapshot updates support single-evaluation `expect` assertions for `int` and `bool`. Use ordinary assertions for floating-point values and tolerances.

[Evaluation methods](../bench/exam/README.md)
