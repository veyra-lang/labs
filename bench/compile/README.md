# Measuring compilation time

The [interactive report](https://veyra-lang.github.io/veyra/benchmarks/compile.html) reads [recorded samples](../../results/compilation.json). It measures the wait for a new file or a usable module. The [atlas](../atlas/README.md) measures program execution separately.

## Run the experiment

From the checkout, install development dependencies and the three browser engines used by Playwright. The local comparison needs the native C toolchain, Rust and its `wasm32-unknown-unknown` target.

```sh
npm ci
npx playwright-core install chromium webkit firefox
rustup target add wasm32-unknown-unknown
node bench/compile/run.mjs
node bench/compile/verify.mjs
```

`--quick` runs one round of each experiment and writes `.tmp/compile-smoke.json`. The regular report requires eight rounds for Wasm, ten rounds for native programs and eight rounds per browser. For separate permissions, first run `node bench/compile/run.mjs --local`, then `node bench/compile/run.mjs --resume-browser` on the same host. The second stage checks the saved input hashes before continuing.

## Check the impact of an edit

```sh
node bench/compile/impact.mjs
node bench/compile/impact.mjs --json --check
node bench/compile/impact.mjs compiler/driver.c src/live.mjs packages/engine/scene.mjs
```

The [impact checker](impact.mjs) compares recorded and current inputs for the compiler and web builder. It reads local reports, computes hashes and rebuilds the compiler Wasm in memory. It does not time builds, execute gallery programs or write reports. Optional paths are project-relative labels for planning a change. They never supply replacement source, hashes or results.

| Finding | What to do |
| --- | --- |
| `current` | Tracked inputs agree. This says nothing about untracked environments or new devices. |
| `rebuild` | Regenerate the packaged Wasm with `node compiler/build.mjs --write-wasm` and check again. |
| `refresh` | Only program checks need updating. Run `node bench/compile/refresh.mjs` if compiler timing inputs still match. |
| `historical` | Measurements describe an earlier package or web build input. Keep the explicit version notice or repeat the timing run for current figures. |
| `rerun` | A timed implementation, driver, source pair or tool version changed. A full compiler timing run also covers the independent program checks. |
| `invalid` | The report failed a structural check. Investigate before replacing it. |

Without `--check`, a successful inspection exits with zero even when it recommends a run. With `--check`, an out-of-date report exits with one. An unreadable input or a failed inspection exits with two. Run the normal verification commands after taking any action. The impact check is advisory and does not relax either verifier.

## What changes between builds?

| Project | Original program | Edit |
| --- | --- | --- |
| Price | Multiply an integer argument by 14, with the same 32-bit wrap in each language | Change the unit price in the other source file |
| Route | Find a minimum-cost path across a 32 by 32 grid | Change one coefficient in the file that computes cell cost |
| Atlas | Compile the existing 120 algorithms into one module or executable | Offset the sum returned by the first function |

The source factory is [cases.mjs](cases.mjs). Both small projects contain a main file and a second file. The atlas uses [the original Veyra file](../atlas/generated/suite.vey) and [the original Rust file](../atlas/generated/suite.rs). For the native run each language adds a main function that builds the input arrays, selects any task by number at run time, and prints its answer. The Rust Wasm versions of the two small projects use `no_std`. The larger Rust source retains the standard library for its native floating-point operations.

## Local clock

1. Build the compiler and require its native and Wasm versions to reproduce the same generated C and Wasm. Keep that setup outside the clock.
2. Take a snapshot of the package interface, its WebAssembly module, the browser adapter and its export map. Require the module embedded in the browser package to match that file exactly. Launch the same snapshot for each build.
3. Create a fresh directory per project, target, tool and round. Write the inputs before starting the timer.
4. Start the high-resolution wall clock immediately before launching the process. Stop after a successful exit. The output path is absent before each invocation. Native times include the system compiler and linker.
5. Check every artifact after timing. Carry the original inputs and compiler caches forward to a new process for the unchanged build. Next, rewrite exactly one file before launching the edit build. Each round uses a distinct revision.
6. Rotate the first compiler and balance the position of every implementation in the sequence. A fresh directory cannot clear an operating system's file cache, so the first-build label describes the project cache only.

The Rust driver uses the compiler inside the selected toolchain to avoid timing a toolchain manager. Every Rust command uses optimization level 3. We also run a separate series with `-Cincremental=cache`. The native Veyra output uses `cc -O3 -std=c11 -ffp-contract=off -fno-math-errno`. The optional Veyra cache compares a complete preprocessed translation unit, including target and compiler macros. It stores one object file. Even a cache hit incurs preprocessing and a fresh link. The runner requires a hit for an unchanged build and a miss for every edit.

## Browser clock

[The worker harness](browsers.mjs) bundles the compiler entry points for Chromium, Firefox and WebKit. It runs locally on a blank page. No benchmark request leaves the machine.

- A fresh worker receives the original project and returns its first module. The clock includes startup, compilation and delivery. The worker code and compiler assets are already in memory.
- Within that worker, timing surrounds a batch of builds. The price batch has 2,048 builds, the route batch has 512, and the atlas batch has six. Batching makes short builds measurable with coarse browser timers. A reported sample is the elapsed batch time divided by the number of builds.
- The edit batch supplies a different revision for every build. The worker transfers each output for verification after timing. Both host interfaces validate the Wasm they produce. A separate byte comparison checks every returned module across the two routes. The measured interval excludes instantiating the user module and calling it.
- Alternating host order balances startup position. The browsers compare a direct `createCompiler` call and the npm `compile` interface to the same Veyra module. The package also produces a program description when the caller requests stripped bytes. The local Wasm table measures `rustc`.

## Correctness and interpretation

Each price build receives four inputs, including a negative number. Each route build receives three seeds and is checked against an independent traversal in reverse. Each atlas Wasm build runs 120 functions on four recorded fixtures. Every native atlas executable runs 120 functions on the two deterministic fixtures it can reconstruct from a seed. Expected results come from the [Python source](../atlas/generate.py). Integers must match exactly. Floating-point atlas results allow an absolute error of `1e-8 * max(1, abs(expected))`.

Raw reports record the command, round, order, revision, elapsed milliseconds, artifact size and check count. Local records include a file digest. The chart takes the median of the recorded round times. Browser warm and edit points are batch means. No sample is silently dropped.

The direct executable runs the compiler as native code. The Node.js command loads it as WebAssembly. Both emit identical stripped Wasm with the default speed profile. Rust applies its own optimization pipeline. Results describe these tools on these inputs and this machine. A lower build time alone provides no evidence about the run time, startup cost or memory use of the resulting program.

## Recheck loop transformations

[The fixture generator](loop-cases.mjs) creates small functions with different loop lengths, offsets, clipping limits and branch conditions. [The runner](loop-audit.mjs) initializes the same arrays in each build. It compares return values or traps, four globals and every buffer byte against scalar WebAssembly with optimization off. It also checks the remaining instruction budget in a separate run. A failed operation must preserve earlier writes, including earlier updates to the same cell.

```sh
node bench/compile/loop-audit.mjs --quick --native
node bench/compile/loop-audit.mjs --native
node bench/compile/loop-audit.mjs --sanitize --cc=clang
```

The short run uses 64 functions and 16 inputs. The full run uses 3,075 functions and 40 inputs. Both compare four WebAssembly builds to the reference. The short native run checks optimized C. The full native run also checks unoptimized C, size optimization and a build without explicit vectors. Omit `--native` on machines without a C toolchain. The separate sanitizer mode requires Clang or a compatible C compiler. These are correctness checks and do not write timed reports.

For two static Linux executables and a Windows ARM64 console program, run `node bench/compile/loop-audit.mjs --quick --cross=zig`. Substitute an executable path for `zig` if needed. Copy the printed folder to the test host. The following commands illustrate a Linux ARM64 host with the optional QEMU and Wine programs installed.

```sh
sh run.sh ./check-arm64
sh run.sh qemu-x86_64 ./check-x64
sh run.sh wine ./check-arm64.exe
```

Each invocation sends `input.bin` to the target, compares all 4,022,272 output bytes with `expected.bin` and removes the temporary transcript. The expected output records 1,024 return values or traps, four globals per call and every element of four buffers. The folder includes `probes.vey`, `checks.c` and a `fixtures.json` record of the toolchain and hashes. The target needs no Veyra package.

## Check pairs, neighbours and displaced rows

Use `--filters` to select [another input set](filter-cases.mjs). It checks pairs of adjacent codes, neighbour counts, weighted differences, conditional running sums and repeated indices. The reference checks include coincident inputs and outputs, a previous row fewer than four cells away, repeated endpoints and failures in later lanes. Every activated optimization must stay off on the designated refusal cases. All expected failures in this set are bounds errors, so the C runner checks the actual status code.

```sh
node bench/compile/loop-audit.mjs --filters --quick --native
node bench/compile/loop-audit.mjs --filters --native --sanitize --cc=clang
node bench/compile/loop-audit.mjs --filters --quick --cross=zig
```

The quick set contains 91 functions with 16 inputs each. The 1,456 calls produce 5,719,168 bytes to compare on each target using the commands above. The full set has 2,024 functions and 40 inputs. These checks do not modify any timing report.

## Portable chart checks

The [Windows](windows.mjs) and [Linux](linux.mjs) chart suites use the same [fixtures](view-fixtures.mjs). One program declares all five chart types before its data. Each host must reproduce the checked metadata and the stripped bytes of the program without any charts. Eight damaged programs cover codes `V2401` through `V2408`. Every failed build must preserve the preceding file. The separate [driver tests](../../manual/compilation.md#experimental-windows-host) exercise the production host, native linking and debugger options. These checks are independent of timing.

## Metered C entry points

```sh
node --test tests/optimization-native-calls.test.mjs
node bench/compile/call-targets.mjs
node bench/compile/call-targets.mjs --sanitize --cc=clang
node bench/compile/call-targets.mjs --cross=zig
```

The [host fixtures](call-cases.mjs) cover an external scalar call, an internal call with a shared budget, a mask count, bounds and arithmetic traps, direct and indirect recursion, early returns, repeated sibling calls and reuse after a trap. The tests include a one-unit budget and verify the remaining balance. The larger fixture deliberately reaches the additional recursion limit. The sanitizer mode needs the same Clang support described below.

For separate target execution, copy the folder printed by the cross build. In each of `single/` and `recursive/` run `./check-arm64` on Linux ARM64, `qemu-x86_64 ./check-x64` under Linux user-mode emulation and `wine ./check-arm64.exe` under a compatible Windows ARM64 environment. The expected counts are 22 and 2,040 checks respectively. Every command must exit with status zero. The test does not write benchmark results.

## Native safety checks

Run `node bench/compile/sanitize.mjs` with a C compiler that supports AddressSanitizer, UndefinedBehaviorSanitizer and the floating-point cast check. The runner accepts the compiler path as its first argument. It builds the self-generated C module, passes 50,000 deterministic inputs through all four output modes (stripped Wasm, labeled Wasm, C application and C module), checks diagnostic offsets, and confirms that a valid source still builds afterward.

The recorded Apple Clang 17 compiler built the timed binaries. Its AddressSanitizer runtime stalled before the entry point even on a minimal local program. The separate safety run used Apple Clang 21 from Command Line Tools. If using the same installation layout, select it explicitly.

```sh
DEVELOPER_DIR=/Library/Developer/CommandLineTools \
SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX.sdk \
node bench/compile/sanitize.mjs /Library/Developer/CommandLineTools/usr/bin/clang
```
