# Reproduce the Atlas correctness review

These checks run outside the benchmark. The source-only path uses Python's standard library. The full path also needs the same Node.js and C toolchain as the Atlas build, a 64-bit little-endian host, and a trusted local build of all timed modules. Nothing is fetched by the checks.

## Before running a timed build

From the complete Labs checkout, verify the checking code and regenerate the explanatory answers in a temporary directory.

```sh
python3 -B bench/audit/test_atlas.py
python3 -B bench/audit/check_atlas.py --source-only --out source-check.json
```

The check regenerates the source listings and fixtures using the unmodified Atlas generator and compares their complete bytes. It runs all 120 Python routines with bounds-checked inputs. Every scratch index is unreadable until its first write in that invocation. Negative indices, writes to inputs and uninitialized reads are errors.

A second implementation of each problem uses the input domain in the source files. For example, it checks the spanning tree with sorted edges, uses repeated priority-queue searches for all-pairs distances, and computes the energy of the matrix product from two Gram matrices. It also checks fixed-step recurrences, where the stepping order is part of the task. The full list is in [the inspection](ATLAS-INSPECTION.md). Two implementations can still share an interpretation error.

## With the complete local build

The Atlas [build instructions](../atlas/README.md) describe how to create a matching build and timing reports. Use the same build that generated the reports. The correctness checker never replaces the measured programs or changes their flags. Executable files and libraries must come from a trusted checkout. Matching metadata alone does not establish trust.

```sh
python3 -B bench/atlas/verify.py
node bench/atlas/changes.mjs --check
python3 -B bench/audit/check_atlas.py --out checked.json
python3 -B bench/audit/atlas_readout.py --checked checked.json --out cross-input
node bench/audit/atlas_coverage.mjs --out coverage.json
```

The default build directory is `.tmp/atlas`. Use `--artifacts` and `--reports` to point the checker at a read-only copy and matching reports. The source checkout must still match. The readout also accepts `--reports`. Use `--cc` for the same C compiler used by the measured build. The native controls receive the corresponding Atlas C options. The coverage command needs the complete gallery and examples directories. The reporting script requires the four verified inputs and a completed binary check.

## Inputs and interpretation

The first eight groups use seed 2601287331 by default. They contain equal zeros, equal maximum bytes, two independent byte streams, identical random columns, runs on either side of common block lengths, a nonsymmetric grid, a text fragment with control boundaries and a nearly constant input with localized changes. These are eight pairs of arrays. The four published fixture pairs are checked independently as well. Floating columns in these twelve groups use the same bytes divided by 256. The independent alternative formulas apply to these twelve groups. Their integer answers must match exactly. For rederived real results the allowed absolute difference is 1e-8 times the larger of one and the magnitude of the reference. The report retains roundoff differences.

A separate stress check supplies four more pairs of floating columns. They include independent fractions, nonzero runs, values adjacent to activation boundaries and smooth curves. These remain in the interval from zero inclusive to one exclusive. Only floating-input programs run on the additional pairs. Their checked Python reference supplies the expected result and memory. No timing is reported.

## Binary checks

- The measured modern and earlier Veyra programs, Rust, C++ and Go WebAssembly are verified against their recorded digests. The generated TypeScript source is loaded directly. The four native shared libraries have recorded digests too.
- Additional Veyra builds disable optimization and SIMD, rename functions, buffers and locals, reverse the renamed declaration order, or reverse and enlarge buffer declarations by 79 cells. These are untimed controls. The name comparison checks whole WebAssembly function bodies, restores only exported ABI names in C, and compares static labels per function. Reordering is compared after reversing the function order. Different buffer capacities may legitimately change a proof. Those label differences are recorded separately.
- Each task begins with distinct nonzero patterns in every scratch column. The gate compares the result and all eight arrays after a first invocation and after immediate repetition without resetting scratch. Enlarged buffers keep a separate tail of guard bytes. Veyra comparisons require the exact result bits and all visible array bytes. Other implementations have the same finite tolerance on computed real outputs as the published scalar tests. Any bit differences are counted. The sign of zero, every integer and all untouched bytes remain exact.
- The measured native Go driver has no scratch pointer interface. It receives ordinary four-pair blocks, with zero requested timing rounds. Its existing validation runs on each 120-task block. This provides scalar evidence only, without an off-grid or scratch claim. The output contains no new timing samples.

A name and order check cannot rule out every compiler specialization. Atlas itself was visible during optimization. The additional application-shaped suite in [the audit guide](README.md) varies dimensions and program shapes. The static inventory uses complete gallery sources including extension rules in player order, independent generated shapes and the 120 cases. It counts labels, not dynamic executions. The recorded speed reports remain a separate measurement on the published distributions.
