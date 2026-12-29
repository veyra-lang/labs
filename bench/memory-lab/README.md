# Particle pool memory study

This benchmark answers two questions separately. What does an identical particle representation request from its storage layer? How much memory does the complete process retain while the same game events run? It does not time the kernels or score programming languages.

Read the [measured study](../../manual/memory-study.md), [machine-readable results](../../results/memory-study.json) and [compressed CSV](../../results/memory-frames.csv.gz).

The [previous study](history/first-study.zip) retains the original inputs, report and measurements. Its SHA-256 is `6aed4de67d7caa402b2a8bc7900c778c4ff1acd906e735ad2f2ed2454c14ebb2`. To inspect it separately, extract the archive to a new folder and run `python3 -B bench/memory-lab/verify.py` from there.

## Reproduce

Use a fresh output directory under a Veyra Labs source checkout. Run from the checkout root. The observer supports macOS and Linux. Required locally are CPython 3.10 or later, Node 22.18 or later with native TypeScript stripping, Make, a C11 toolchain, a C++20 compiler, Rust and Go 1.21 or later. The full reference run also includes a local Rust `wasm32-unknown-unknown` target, Swift and Zig. The scripts do not install or download anything.

```sh
python3 bench/memory-lab/prepare.py --out .tmp/memory-run --rust-wasm --zig zig --swiftc swiftc
python3 bench/memory-lab/measure.py check --out .tmp/memory-run
python3 bench/memory-lab/measure.py record --out .tmp/memory-run --repeat 7
python3 bench/memory-lab/report.py --out .tmp/memory-run --destination .tmp/memory-public
```

Omit the Swift, Zig or Rust Wasm flags to run a smaller study. Pass `--cc`, `--cxx`, `--go`, `--rustc` or `--node` when using alternate executable names. Pass the same Node command to `measure.py`. If the measured source files, binary hashes or compiler change, prepare a new directory. Report generation reads the saved trials. It performs no measurements.

The last command generates `manual/memory-study.md`, `results/memory-study.json` and `results/memory-frames.csv.gz` under the destination. Review those files before updating a checked-in study. All toolchains, executable outputs, native wrappers and raw work files stay in the temporary directory.

## What the checks prove

- `prepare.py` bootstraps the compiler from the checkout in a private working copy. A second build must reproduce the C and Wasm compiler bytes. The wasm digest must also match `compiler/veyrac.wasm`.
- `scenario.py` generates the exact input events and computes expectations in a separate tuple model. The fixed and growing builds of `particles.vey` have the same gameplay. Only the list declaration and capacity check change.
- `measure.py check` runs a generated 143-command sequence on every target, exercises both original native archives and checks recovery from a forced failed native allocation.
- `measure.py record` starts each lane in a fresh child process in a deterministic shuffled order. The observer requests the next action only after reading the current OS counters. The recorder refuses to reuse an existing raw folder.
- `report.py` independently checks the reference tape, command order, sample completeness, agreed state, capacity, byte budgets and per-frame storage behaviour. It reports the median and range of repeated observations.

## Wire format

Commands are four whitespace-separated signed decimal integers. The first is the action. The remaining fields identify a storage policy at creation, a burst count, first ID and lifetime, or wind, gravity and frame number. Inputs are generated locally. The kernels expect the documented bounded test tape.

Each child returns the following integer fields in order.

1. Accepted flag, active object count, capacity in 32-bit words and checksum.
2. Successful new payload blocks, resize calls, retired payload blocks and bytes requested during this command.
3. Wasm linear memory in bytes.
4. Four runtime-specific values, described below. A missing measurement is encoded as −1.

| Host | Additional counters |
| --- | --- |
| Native C driver | Control structure bytes and allocator-reported usable bytes of the inspected block, where supported. The Veyra fixed block includes its control structure. |
| Go | HeapAlloc, HeapSys, TotalAlloc delta and Mallocs delta sampled around the action and checksum. |
| Node | heapUsed, heapTotal, arrayBuffers and external. These categories overlap. |
| Python | Size of the packed array including object overhead, and interpreter-wide allocated block count. Neither measures all temporary allocations. |

C++, Rust, Zig, Swift and Veyra native share the same C framing driver. Go has its own native entry point. Node executes the typed array and both Wasm targets. The observer runs outside every measured child.

Storage acquisitions are measured at different interfaces. C++ and Rust count calls through their allocator interfaces, Veyra and Zig count native allocation requests, Swift counts explicit pointer allocations, and Python, Go and TypeScript count new backing buffers. Wasm page changes are recorded independently of allocator calls. A growing Wasm reset replaces the instance. It cannot establish when V8 releases the old pages.

The CSV repeats each process’s lifetime peak on every checkpoint row so an individual row remains interpretable. Count each process once when aggregating that column. The JSON includes medians and ranges for checkpoints and the full reference state sequence.


## Verify checked-in numbers without running a benchmark

```sh
python3 -B bench/memory-lab/verify.py
```

This independently reads every raw CSV row, replays the reference model, recomputes all medians, checks the order, validates allocator and Wasm page counters and matches source hashes. To require the same compiler snapshot as the stored run, append `--compiler compiler/veyrac.wasm`. This option is intentionally stricter than checking a historical result.

For an independent repeat, copy `bin/`, `build.json`, `checks.json`, `main.json` and `random.json` from a prepared and checked run into a new private work directory. Use the same binary bytes, repeat count and tool versions. Run the recorder against that directory. The report accepts repeated `--control` arguments and an optional `--note` explaining known interference. Include the most recent complete run as `--out`. Never silently replace a run that had an interruption.

```sh
python3 bench/memory-lab/report.py --out .tmp/memory-confirmed --control .tmp/memory-run --destination .tmp/memory-public
```

The optional paired comparison records the largest absolute and relative change in the median whole-process peak for matching languages and policies. It also checks that all compared measurements describe the same program and state. No timing result is inferred from sampling memory.


## Check a newer compiler

```sh
python3 -B bench/memory-lab/compare-compiler.py --out .tmp/memory-compiler
```

This check only needs Make and a native C11 toolchain. It bootstraps the checkout compiler and compares the two generated C sources and the two Wasm modules with the reference run. It separately compares audited and uninstrumented native binaries. Linker metadata and local toolchain changes can affect native bytes. When all outputs match, pass `--compiler-check .tmp/memory-compiler/comparison.json` to the report command to attach the receipt. This does not reassign the measured numbers to a newer compiler. If a generated program changes, rerun the study.

