# Generated optimizer checks

Run from the Labs project directory.

```sh
node bench/audit/run.mjs --seed=914011 --out=report.json
```

The check uses the checked-in WebAssembly compiler and the local C compiler called `cc`.
It makes no network requests. Use `--quick` for two shapes, `--wasm-only` to omit the
native target, or omit `--out` for a terminal summary. The seed can be any unsigned
32-bit integer. Select a fresh seed before changing the compiler to check new inputs.
The report records compiler and generated-source digests, the machine architecture,
the C compiler and flags, input digests, per-function optimization labels and traps.

## Sources and inputs

The generator has no dependency on the Atlas tasks, fixtures or reference outputs.
It builds eighteen procedures in each module. They include meter calibration,
segment pricing, updates to charge balances, paired deposits, bit unpacking and
phase tracking, signal detection, short convolution windows and projections using
both 32-bit and 64-bit floats. Dimensions, offsets, pitches, masks, fee and window
width vary with the seed. Table lengths alternate between powers of two and other
sizes. Six geometry bands cover short and long loops, with both aligned and
incomplete groups.

Each procedure runs on ten inputs. These cover small integer categories,
irregular fractional readings, full-width signed integers, constant runs,
interrupted plateaus, cancellation and signed zero, and out-of-bounds indices
near either end of a loop, random categories sampled using the high bits of the
generator, and a mixture of NaNs, infinities and signed subnormal values.
The first category mode uses the low bits and can be periodic when the table
length is a power of two. The spread mode specifically avoids that correlation.
The early invalid key goes into the second source.
The late invalid key goes into the first. Whether a procedure reads that key
depends on its actual loop bounds. The judge restores all declared buffers
between calls, including the initial random destination balances.

## What a pass means

* WebAssembly compares a default build and a build with fresh exported names
  against an unoptimized build with SIMD disabled. It checks the integer result
  or a trap and compares every byte of linear memory, including the partial
  writes preceding a trap. The renamed build must also retain the same static
  optimization labels.
* Native checks compare two independently compiled libraries. For both, the
  system C compiler still receives the optimization flags shown in the report.
  The reference disables Veyra transformations and SIMD. The driver records the
  return status, integer result and every byte of every declared array after
  each call, including calls that failed.
* The default run covers 1,080 reference invocations on each target, 2,160
  WebAssembly comparisons and 1,080 native comparisons. The trap count in the
  summary counts reference WebAssembly invocations once per input and function.

The scalar reference uses the same language front end and runtime conventions.
A shared bug can survive this comparison. The check compares a target with its
own reference and does not establish equivalence between languages. A static
label shows that the compiler emitted a plan. At runtime a range or dependency
guard may still choose the scalar path. The default command does not measure
throughput, compilation time, memory use or the fraction of dynamic guard hits.

## Mixed NaN payload probe

```sh
node bench/audit/run.mjs --payloads
```

This adds two cases. One varies the payload bits of quiet NaNs. The other
replays the special input with only positive NaNs. The generator writes the
sign and payload bits through integer views to keep the inputs stable through
warmup. See [the original input discrepancy](../../results/atlas-review/input-history/README.md).
It applies the same byte comparison. A mismatch fails the command. A native C
compiler can commute the operands of a product or sum, even when both results
remain NaN. A successful ordinary run cannot establish payload stability across
such code generation changes. Retain any failing cases and identify the C
compiler and flags alongside the Veyra revision.

## Timing the generated programs

```sh
node bench/audit/measure.mjs --before=earlier.wasm --after=later.wasm --seed=115632457 --out=measurements.json
```

This command requires a Unix-like host with Node, a C compiler and dynamic
library loading. Both compiler arguments default to the local module. Omitting
both provides a repeated-build control. A third build switches off the Veyra
optimizer and SIMD on the later compiler. Native C compilation uses the Atlas
flags for all three builds. Direct entry versus a recovery wrapper can dominate
tiny calls. The scalar ratio includes this difference.

Six non-trapping input modes are timed. Every implementation receives identical
starting bytes and the same number of iterations per batch. A batch may modify
its own arrays. Inputs are restored before the next batch. After each measured
round the integer results, status codes and all arrays must agree. Iteration
counts target 1.4 ms with a bounded repeat count. The native driver calibrates
against the slower of the two optimized builds to avoid tiny timing windows
caused by recovery overhead in the scalar build. The WebAssembly driver uses
the slowest of the three. Both keep all samples from 13 rotating rounds.
The report stores the two median ratios `before / after` and `scalar / after`.
A ratio above one favors the later compiler. `--quick` is a smoke test with
one geometry, one input and three shorter rounds.

## Additional inputs for the existing Atlas programs

After a full Atlas build, run the following command using a new destination.

```sh
node bench/audit/holdout-v1.mjs --out=control-v1
node bench/audit/review-v1.mjs control-v1
```

To reconstruct the exact input file alone, run
`python3 -B bench/audit/inputs-v1.py inputs.json`. To supply the frozen
inputs directly, add `--inputs=inputs.json` to the timing command. The digest
includes all 480 reference answers. A host whose trigonometric library
produces different low bits must use the archived input file to reproduce v1.
Use `--prepare-only` for input validation and driver compilation without timing.

This comparison keeps the existing 120 programs, names and array capacities.
It changes the input distributions. Fifteen rounds target 2.4 ms per batch.
The report compares Rust and C++ with the local Veyra build and retains the
previous Veyra artifacts as a separate comparator. The median ratios, geometric
means and paired intervals are recomputed from all stored samples by the second
command. Repeating the test with new binaries is a separate measurement.

## Inspect the 120 Atlas cases without timing them

The [reproduction guide](ATLAS-CHECKS.md) covers the alternative calculations,
matching a local build to its reports, full-array checks and compiler identity
controls. The [case inspection](ATLAS-INSPECTION.md) describes the scope of each
answer and which different calculation checks it. Start with the short tests.

```sh
python3 -B bench/audit/test_atlas.py
python3 -B bench/audit/check_atlas.py --source-only
```
