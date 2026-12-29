# Archived first run

This is the original run on the 0.2.0 candidate. [Calibration review](CALIBRATION.md) documents twenty short native batches. The [archive](reproduction.zip) contains all four original measurements, the original drivers, checkers, compiler Wasm, reference sources and input data. To verify the recorded times, extract into an empty folder and run `python3 -B bench/atlas/verify.py` there. The archive SHA-256 is `ac74a21b0b74b075be7554a9de7b9453d077666d62d79cdd6b005f81de5de910`. The current release uses the [second protocol](../../README.md#calibration-and-stopping-rules).

## What the 120 cases establish

Veyra took less time than Rust on the four-input geometric mean for **119 of 120 WebAssembly programs and 94 of 120 native programs** in this run. The same direction held on every input in 109 and 72 cases. Requiring the lower endpoint of every individual paired interval to exceed one reduces those counts to 94 and 61. All three summaries describe the same samples. They answer different questions.

| Execution target | Four-input mean above one | Above one on every input | All four lower bounds above one | Rust interval below one on all four |
|---|---:|---:|---:|---:|
| WebAssembly | 119 | 109 | 94 | 0 |
| Native | 94 | 72 | 61 | 1 |

A ratio divides Rust's median time by Veyra's median time for the same task and input. Each of the four distributions has equal weight in the geometric mean. The individual intervals resample paired rounds. They have no adjustment for multiple comparisons, and there is no interval for the four-input mean. A geometric mean above one also says nothing about whether C++, Go or TypeScript took less time.

## A mean can hide three losses

The clearest counterexample is the WebAssembly sand sweep. Its ratios were 0.885, 0.932, 0.946 and 2.086. Rust took less time on three inputs. On the last input, the first array is all zero and **no site topples**. That single case takes the geometric mean to 1.130. Union and find also favoured Rust on both random draws but favoured Veyra on the two structured distributions.

On native code, matrix-chain cost is the sole task with all four intervals below one. It merits a closer look at dynamic-range minimum reductions. The longest-common-subsequence task has a lower geometric mean, about 0.929, but all four intervals include parity. The WebAssembly gradient mean is 0.999537 with the same uncertainty. Both need new measurements before attributing a performance difference to a compiler pass.

## What was measured

A Python file defines each algorithm. A small generator emits Veyra, Rust, C++, Go and TypeScript from those definitions. All use the same supplied arrays, loop bounds and scalar questions. That helps compare implementations of these particular programs. It does not show how expert-written library calls, alternative algorithms or a complete game would compare.

The harness warms and calibrates each implementation separately. It rotates the first candidate and reverses the order within pairs of rounds. Twenty-one rounds leave one unpaired round. Native Go and CPython run separately. Compilation, process startup, cold caches and graphics are outside the measured operation.

The verifier recalculated the summaries of 120,960 timing **samples** and checked 480 published reference values. A sample can contain many calls. The target was 7 ms per batch. For 20 native implementation-and-task combinations the median batch took less than 1 ms. All occurred on the constant input. In the 32 by 32 matrix product, the C++ median batch took about 23 microseconds. The raw measurements remain intact. Those durations warrant separate confirmation before drawing a precise performance conclusion about this input.

## Does the compiler recognize the test?

The benchmark was visible during optimization. The author of this inspection also worked on compiler changes. This is a separate calculation and code inspection, with no claim of an independent laboratory or blind development.

The control removes the original comments, changes every function, buffer and generated local name, then reverses the function declarations. All 120 WebAssembly body digests matched after restoring order. Native C matched after undoing just the exported name changes in the renamed version. The static label sets matched on both targets. A separate buffer layout with 79 unused cells per column changed one WebAssembly label set, for interval coverage, without altering results. The source scan found no literal task numbers, suite name, two random seeds or the known morphological-gradient result in 118 compiler engine files.

Narrow recognition still matters. Of the 54 WebAssembly labels in the suite, 24 occurred on just one task. Native had 19 such labels out of 36. Of those single-use labels, four and six respectively also appeared in the inspected gallery, ordinary examples or new generated shapes. A metadata label does not prove that a runtime guard succeeded. Renaming is evidence against name dispatch. It cannot rule out fitting a structural pattern to one visible program.

A specific limitation is the input grid. Every published floating sample is a byte divided by 256. Some guarded summations can prove exactness for groups of such values. Arbitrary binary64 values can follow a different path. The earlier, separately versioned input control recorded three WebAssembly losses and 33 native losses on a mixture of byte, fractional, plateau and smooth inputs. Those timings belong to a different compiler and cannot be combined with this run.

## Stronger correctness checks

A stable partition can swap positions 0 and 32 while returning the correct checksum, because both positions have zero weight. The new negative test constructs that corruption. The state checker rejects it.

The second set of calculations covered all 120 tasks on four published and eight preselected new byte pairs. Integer answers agreed exactly. Different formulas changed low floating bits in 230 of the 1,440 comparisons, all inside the original finite tolerance. Another 156 checks supplied full-precision fractions, repeated nonzero runs, boundary values and smooth curves to the 39 floating-input programs.

Across 18 combinations of measured programs and untimed controls, 57,456 invocations produced no differing result bits or visible-array bytes on these inputs. The checker compared 459,648 arrays and 51,072 guard tails. The native Go executable passed 1,440 separate scalar checks. Its interface does not expose scratch storage or accept separate floating columns. A follow-up with another seed also passed. Fixed fixtures overlap, so the two checks are reported separately.

That result does not extend to every floating-point operation. A separate generated-program check found six native comparisons with 64 different NaN encodings. The dedicated numerical probes found no changed finite value, signed zero, infinity, copied value, trap or NaN class across 100 comparisons. The stricter all-bits probe failed. These differences remain visible in the [numerical report](numeric-strict.json).

The [companion inspection](../../../audit/ATLAS-INSPECTION.md) covers every task. The [complete cross-input CSV](cross-input.csv) contains both targets, every interval, per-input median gaps, paired-ratio sensitivity and all static labels. The [reproducibility guide](../../../audit/ATLAS-CHECKS.md) lists the exact checks and their scope.
