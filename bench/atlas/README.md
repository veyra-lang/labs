# Rebuild the 120 cases

The stored Atlas series was recorded with [249e41e](https://github.com/veyra-lang/veyra/commit/249e41e90561cd60e378d6231c4fd875f5b8d3d7). Its compiler hash differs from the current checkout. A strict check against the current compiler requires rebuilding and rerunning the four reports. For current measurements see [the twelve tasks](../heldout/README.md), [sixteen additional programs](../independent/README.md) and [the complete starter game](../../validation/play/README.md).

Run these commands at the root of the source tree or the extracted benchmark archive. The atlas uses Node.js built-ins, the local Veyra sources and the Python standard library. The extra operation counters use WABT in an untimed pass.

```sh
python3 -B bench/atlas/verify.py
node bench/atlas/build.mjs
node bench/atlas/run.mjs
python3 -B bench/atlas/verify.py
```

The first command verifies the recorded data. The build regenerates the sources and fixtures, recompiles all implementations and writes executables to `.tmp/atlas`. The run command replaces all four `results/atlas*.json` timing reports together. The [0.2.0 archive](history/version-0.2.0/) and [accepted 0.2.1 archive](history/version-0.2.1/) preserve earlier measurements and verification tools. Run `python3 -B bench/audit/verify_history.py` to compare that pair in a temporary checkout. Use `node bench/atlas/run.mjs --quick` after building to exercise all drivers without replacing the public evidence.

Use a POSIX host with a little-endian CPU, Node.js 22.18 or later, Python 3.10 or later, a system C/C++ toolchain, Rust with `wasm32-unknown-unknown`, Go with WASI reactor support and Zig. The recorded versions and flags are in `results/atlas.json`. Override executable paths with `RUSTC`, `ZIG`, `GO`, `CC`, `CXX` and `PYTHON`. The Rust target can be installed with `rustup target add wasm32-unknown-unknown`.

[The first 0.2.1 series](history/version-0.2.1-first/README.md) failed the 1 ms batch floor. Its entire set of timings and the original verifier remain available. The next series used the same protocol and every implementation.

## Calibration and stopping rules

In `atlas/2` every driver uses the same fixed-count procedure. The first run exposed [20 short native batches](history/pilot-1/REVIEW.md). Its original reports remain available. No program, input, compiler flag, rotation order or winner rule changes as part of recalibration.

1. For each implementation, task and distribution, start with one repetition. Time three probes and keep all three durations in integer nanoseconds. The median sets the next count. Probe results pass the ordinary answer check.
2. Target 7 ms. Accept 85% through 135% of that time, or a terminal count that cannot move in the required direction. Otherwise multiply the count by the target divided by the median duration, round to the nearest integer with half rounded up, and limit growth to 64 times the last count. Treat a zero reading as 1 ns for this step. Counts are bounded to 1 through 500,000. Use at most eight attempts.
3. Keep the final count for all 21 measured rounds. Record the probes, the count, all 21 elapsed times and each per-call value rounded to the nearest 0.001 ns. Keep every observed round. Do not retry a slow call. The WebAssembly host uses performance.now, native code uses CLOCK_MONOTONIC, Go uses time.Since and Python uses perf_counter_ns.
4. A median batch below 1 ms blocks the entire four-report update. Keep the failed staged run for investigation. The smoke configuration uses five rounds, a 0.64 ms target and an 80 µs diagnostic floor. Smoke values only go to temporary storage.
5. The primary Rust ratio is the ratio of the two medians. The separate `pairedMedian` is the median of individual round ratios. Both are recomputed by the verifier. Disagreement in direction needs caution even if one estimate is above one.

The independent checker reconstructs each probe count and stopping decision. It also checks the toolchain flags, file hashes, full input rotation, recorded elapsed times and bootstrap estimates. [Read the per-case inspection](../audit/ATLAS-INSPECTION.md) and [run the independent checks](../audit/ATLAS-CHECKS.md) to test results and scratch columns on new inputs.

## Reading the result

- `cases.py` contains the Python references. `generate.py` translates a deliberately small common subset. Avoid assuming that the generated versions match expert hand-tuned libraries.
- All four inputs are checked. The last is timed. Inputs are common across implementations. Small integer data is held in 4,096-element arrays. Floating inputs are the corresponding values divided by 256.
- Each task has 21 measured batches, calibrated independently. For a task indexed by i and a round indexed by r, the first candidate is `(i + r) % count`. V8 has six candidates. The native harness has four. Both groups include the earlier Veyra preview in the rotation. Native Go and CPython are separate comparisons.
- Benchmark times are nanoseconds per call. A faster implementation has a lower time. Ratios divide comparison time by Veyra time. The median of ratios weights each algorithm equally.
- Rust intervals use 800 paired bootstrap samples of the measured rounds. Bounds describe variation within this run. They are uncorrected for multiple comparisons, do not measure other platforms, and do not estimate load time, memory, energy or complete application latency.
- `verify.py` independently checks the reference values, a separate neighbourhood calculation for the image gradient, order balance, reported timing quantiles, ratios and bootstrap intervals. It cannot certify the behaviour of a particular machine at the time of recording.

## Changes between compilers

The task source and the four input sets stay fixed. `history/before.zip` contains the source of the earlier development compiler. `history/measurements.json` preserves its original run. This snapshot predates the loop changes in 0.2.0. It has no separate npm version. `baseline.mjs` verifies both the archive and the WebAssembly it emits for the 120 tasks.

The main run compiles the same source with both compilers. Both native libraries use the same C compiler and flags. The [driver adapters](native-glue.mjs) expose matching zero-argument functions. The old adapter calls `vy_call_taskN(state, &x)` and checks its status. The current module returns `vx_taskN()` directly. Native differences include this change in call overhead. For each task, `previous` holds the earlier compiler's samples. Its ratio divides the earlier median by today's Veyra median. These samples contribute to the compiler comparison only. The language ranking has one entry for Veyra.

The following commands check which builds ran, reproduce both sets of confidence intervals and count the operations executed on each input. In the repository `npm ci` installs WABT. In the standalone download, install just the counter dependency first with `npm install --prefix bench/atlas --no-save --ignore-scripts wabt@1.0.39`.

```sh
node bench/atlas/changes.mjs --check
node bench/atlas/counts.mjs --check
```

Run `counts.mjs` without `--check` to record new counts after a rebuild. A local Rust or C++ toolchain may emit different instructions. `counts.mjs` converts a separate copy of each WebAssembly module to text, inserts counters and executes all four inputs. It compares each answer to the reference and checks all four Veyra scratch arrays byte for byte between the builds. The timed modules contain none of this instrumentation.

A load can fetch one scalar or an entire vector. A single memory copy can move thousands of bytes. Vector loads count in both the vector and load rows. The counters describe WebAssembly instructions executed by that module, before the runtime translates them to machine code. A time difference alone cannot identify one instruction as the cause.

## Additional correctness checks

The full Labs checkout includes an [untimed differential test](../audit/ATLAS-CHECKS.md)
and an [inspection of all 120 cases](../audit/ATLAS-INSPECTION.md). The source check
needs only Python. The binary check uses the exact local build that produced the four
reports. It checks additional inputs, compares visible arrays and retains negative
results. The timing report validator imports `report_contract.py` from this directory.
Keep both files in the standalone archive.
