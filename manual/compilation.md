# How fast can I build?

A compiler reads a program and produces a file. Build time is the wait between asking for that file and getting it. The [compilation experiment](https://veyra-lang.github.io/veyra/benchmarks/compile.html) lets you compare fresh builds and edits, then try the compiler in your browser. [Program speed](performance.md) measures the time a finished program takes to run.

## Choose a route

The [compiler written in Veyra](https://github.com/veyra-lang/veyra/tree/main/compiler/engine) runs as a native executable or as WebAssembly. Both forms check the same language and can generate WebAssembly, C11 and WebGPU shaders. The commands differ in their setup, default metadata and host features.

| Goal | Start here | What happens |
| --- | --- | --- |
| Work from a source checkout | `make verify` | Make and a C11 compiler build and verify `./build/veyra`. |
| Compile a file in an npm project | `npx veyra build invoice.vey -o invoice.wasm` | The package loads its copy of the compiler as WebAssembly. |
| Compile again on save | `npx veyra build --watch invoice.vey -o invoice.wasm` | One Node.js process keeps the compiler instance across edits. Stop with Ctrl+C. |
| Keep a standalone command after npm setup | `npx veyra-boot --prebuilt --out build-tools` | The packaged compiler and your local C toolchain build and verify `veyrac`. |
| Compile in a web app or editor | `createCompiler` from `@veyra-lang/veyra/compiler` | Supply the adapter and a local copy of `veyrac.wasm`. |

## Make your first standalone build

From a source checkout on macOS or Linux, install Make and a C11 toolchain with the system math library. Run `make verify` once from the repository root. This works offline without Node.js, npm or a WebAssembly runtime. Save the following program as `invoice.vey`.

```veyra
pub fn main(units: int = 4) -> int = units * 14
```

```sh
./build/veyra check invoice.vey
./build/veyra build invoice.vey --metadata -o invoice.wasm
./build/veyra build invoice.vey --native -o invoice
./invoice 4
```

The final command prints `56`. Copy `build/veyra` to a compatible machine to generate Wasm, C or JSON. Linking or running a native program still needs a C compiler. Combining several files is straightforward. Supply preceding units in order with `--with`. Use decimal bytes for the standalone storage limit, such as `--max-bytes 16777216`.

```sh
./build/veyra build main.vey --with prices.vey --metadata -o order.wasm
```

### Start from an installed package

Use the [installation page](https://veyra-lang.github.io/veyra/install/) for npm setup. `npx veyra build invoice.vey -o invoice.wasm` followed by `npx veyra run invoice.wasm main 4` also prints `56`. These two commands work without a C compiler. The [command reference](cli.md) covers watching for edits, debugging and reducing the output size.

To get an independent native command from that installation, use a C toolchain and run `npx veyra-boot --prebuilt --out build-tools`. Replace `./build/veyra` in the examples with `./build-tools/veyrac`. The setup helper checks that the packaged compiler reproduces itself, asks it to generate C and builds the native command. The new executable must then reproduce both outputs byte for byte.

The standalone command emits a stripped module by default. For example, `./build-tools/veyrac build invoice.vey -o bare.wasm` leaves out the default argument. Calling `npx veyra run bare.wasm` reports a missing argument. Use `npx veyra run bare.wasm main 4` to get `56`, or keep the metadata at build time. `--metadata` adds a description of arrays, functions, argument defaults, packets, networks and other runtime structures. It lets the [Veyra runtime](wasm.md) expose typed arrays and high-level helpers. Raw WebAssembly calls always supply all arguments explicitly. For a `bool` argument, global or array element, a program reads zero as `false` and any other 32-bit integer as `true`. Reading an externally supplied value leaves its original bits in storage. For example, after a host writes `42` to a boolean flag, `int(flag)` returns `1`.

## Experimental Windows host

Start in a project with the Veyra package installed. Save `invoice.vey` from the first example in UTF-8. Install a MinGW-w64 C toolchain. This PowerShell example uses its `gcc.exe`. If you use a MinGW-w64 build of Clang or Zig, select `clang.exe` or `zig.exe` instead.

```powershell
$compiler = (Get-Command gcc.exe).Source
npx.cmd veyra-boot --prebuilt --out build-tools --cc $compiler
.\build-tools\veyrac.exe check invoice.vey
.\build-tools\veyrac.exe build invoice.vey --metadata -o invoice.wasm
.\build-tools\veyrac.exe build invoice.vey --native --cc $compiler -o invoice.exe
.\invoice.exe 4
```

`veyra-boot` starts from the packaged WebAssembly module and asks the indicated C compiler to link the Win32 host. It checks that the resulting executable can reproduce the compiler's Wasm and generated C byte for byte. The expected invoice output is `56`. Once `veyrac.exe` exists, `check` and Wasm or C emission need neither Node nor a C compiler. For `--native` supply the path to the C compiler each time. `--cc` takes one executable path. The driver invokes Zig with its `cc` subcommand.

The Windows driver reads UTF-8 input with or without a byte order mark. It uses wide-character paths and stages output beside the destination. It supports multiple source files, storage and work limits, traces, tests, native threads and an incremental cache. Pass `--cc` for a native run or test. For a static library, give the path to the archiver as well.

```powershell
$archiver = (Get-Command llvm-ar.exe).Source
.\build-tools\veyrac.exe build invoice.vey --lib --cc $compiler --ar $archiver -o invoice.a
```

### Cross-build and check the Windows files

In a checkout, run `make verify` first. The following commands need Python 3 and Zig on the build machine. Each prints a separate test folder.

```sh
python3 -B compiler/check/windows.py --build-dir build --zig zig --cpu aarch64
python3 -B compiler/check/windows.py --build-dir build --zig zig --cpu x86_64
```

The builder checks the executable format, target processor and imported system libraries. To exercise the files, transfer the folder to a compatible Linux system with Wine and a UTF-8 locale. Enter the folder and run the first script. The second requires a Windows LLVM-MinGW toolchain. Substitute paths to your own tools.

```sh
sh verify.sh /path/to/wine
sh clang.sh /path/to/wine 'Z:\LLVM\bin\clang.exe' 'Z:\LLVM\bin\llvm-ar.exe'
```

The ARM64 run through Wine 12 passed 73 host and program checks. Another 18 checks used LLVM-MinGW Clang 23 and `llvm-ar` inside Wine. These covered native execution, the incremental cache, a threaded program, two independently prefixed libraries and recovery from a failed archive update. Unicode file names required a working UTF-8 locale in the Linux guest.

The x86-64 Windows files passed static checks only. Physical Windows hardware and npm installation on Windows remain unverified. Zig cross-compiled the files on the Mac. A separate attempt to run Zig itself inside Wine stopped with a manifest creation error.

## Prepare a Linux compiler on another machine

After `make verify`, use Python 3 with the `wasmtime` package and Zig. Choose a new folder for the files. The script tests debugger callbacks locally and cross-compiles static ARM64 and x86-64 Linux commands.

```sh
python3 -B compiler/check/debug.py --build-dir build --linux-kit .tmp/linux-kit --zig zig
```

Copy the folder to an ARM64 Linux machine and enter it. The first command checks the ARM64 executable. The second uses a [QEMU user-mode emulator](https://www.qemu.org/docs/master/user/main.html) to check the x86-64 executable in the same environment. On a matching x86-64 machine use `sh verify.sh ./veyra-x86_64` instead.

```sh
sh verify.sh ./veyra-aarch64
sh verify.sh qemu-x86_64 ./veyra-x86_64
```

Both builds reproduced the compiler's C and WebAssembly byte for byte and passed four debugger checks. They ran on Linux 7.3.9-0-virt ARM64 in a virtual machine on an Apple Silicon Mac, with QEMU 10.0.13 for the x86-64 run. The scripts need a shell and standard utilities. The guest needs neither a C toolchain nor Node.js for these checks.

To build an application there, install `cc` and copy `invoice.vey` from the first example. On ARM64, use the commands below.

```sh
./veyra-aarch64 build invoice.vey --native -o invoice
./invoice 4
```

## Reproduce the Linux checks

Use a source checkout, its development dependencies and Zig. The commands below produce separate folders. Each folder is self-contained and intended for the named Linux CPU.

```sh
npm run build:linux-checks -- aarch64
npm run build:linux-checks -- x86_64
```

Copy the printed `checks` directory to a matching Linux system. Enter that directory and run `sh run.sh`. You need a POSIX shell and common utilities including `cmp` and `mktemp`. You can supply an absolute path to a [QEMU user-mode emulator](https://www.qemu.org/docs/master/user/main.html) as the script's first argument to test another architecture.

The script first uses the standalone Veyra compiler to rebuild the compiler and the 120-task suite as WebAssembly. Both files must match the reference bytes. Separate Linux executables run the 480 native reference checks, three standalone language examples and eleven recorded games. Zig cross-compiles those executables from C11 on the build machine. The guest does not need a compiler toolchain or Node.js.

The [recorded run](https://github.com/veyra-lang/labs/blob/main/results/portability.json) used Apple's [Linux virtual machine support](https://developer.apple.com/documentation/virtualization/running-linux-in-a-virtual-machine) with an [Alpine](https://www.alpinelinux.org/downloads/) ARM64 kernel and a temporary initial filesystem. It ran the x86-64 binaries inside the same guest through QEMU. The recorded suites include chart labels, dimensions, stripped binaries and invalid edits that must preserve the previous output. This exercises the CPU and operating system interfaces. Measure performance on the physical machine where you intend to deploy.

For a separate check of [optimized loops and numeric conversions](compiler-loops.md), run `node bench/compile/loops.mjs` in the checkout. The command checks the examples locally and prints a directory. Run `loops-linux-arm64`, `loops-linux-x64` or `loops-arm64.exe` from that directory on the corresponding target. Each should print `ok 66778 checks` and exit with status zero. Both Linux hosts above and the ARM64 Wine environment produced that result.

For [metered native calls](native.md#recursion-and-the-work-budget), use `node bench/compile/call-targets.mjs --cross=zig`. The two subfolders each contain `check-arm64` and `check-x64` for Linux plus `check-arm64.exe` for Windows. Run the matching binary in each folder. The `single` fixture gives the entire call one unit of work. The `recursive` fixture exercises direct and mutual recursion, larger functions, ordinary arithmetic and memory errors, and reuse of a state after a failed call. Linux ARM64, emulated Linux x86-64 and Windows ARM64 through Wine each passed 22 checks in the first folder and 2,040 in the second. These are separate correctness checks. They do not measure host stack space or speed.

## Try the installed module without a native build

Save the following as `check.mjs` next to the installed package and run `node check.mjs`. This path loads the packaged Veyra compiler directly from disk.

```js
import { readFileSync } from 'node:fs'
import { createCompiler } from '@veyra-lang/veyra/compiler'

const path = new URL(import.meta.resolve('@veyra-lang/veyra/veyrac.wasm'))
const compiler = createCompiler(readFileSync(path))
const source = 'pub fn main(units: int) -> int = units * 14'
const { bytes, engine } = compiler.compile(source)
const { instance } = await WebAssembly.instantiate(bytes, { math: Math })
console.log(engine, instance.exports.main(4)) // veyrac 56
```

The `engine` field identifies which compiler produced the file. The adapter returns an owned byte array. A later edit cannot overwrite a module you kept.

## Compile inside a browser

Copy the installed module into the public assets of your application. This one-time Node.js example works in a project that serves files from `public/`.

```js
import { copyFileSync, mkdirSync } from 'node:fs'

mkdirSync('public', { recursive: true })
const source = new URL(import.meta.resolve('@veyra-lang/veyra/veyrac.wasm'))
copyFileSync(source, 'public/veyrac.wasm')
```

The browser example assumes a bundler that resolves the installed package. The first module is the compiler. Each call to `build` returns a new program. Keep one compiler instance for many edits.

```js
import { createCompiler } from '@veyra-lang/veyra/compiler'

const response = await fetch('./veyrac.wasm')
if (!response.ok) throw Error('Could not load the compiler')
const compiler = createCompiler(await response.arrayBuffer())

export function build(source) {
  return compiler.compile(source, {
    file: 'main.vey',
    metadata: true,
    maxBytes: 16 * 1024 * 1024,
  })
}
```

For an application already using the package runtime, the same result works with `instantiate`. The following program writes a value to an array using a default argument.

```js
import { instantiate } from '@veyra-lang/veyra'
import { build } from './build.mjs'

const artifact = build(`buffer prices: int[4]
pub fn set(n: int = 14) { prices[0] = n }`)
const vm = instantiate(artifact)
vm.call('set')
console.log(vm.arrays.prices[0]) // 14
```

`maxBytes` limits declared program storage, independently of the compiler workspace. The compiler reserves an arena for one mebibyte of UTF-8 input including any expanded library source, and eight mebibytes of output. Put editable programs in a worker and impose a time limit. See [running code safely](security.md).

## Keep charts in a standalone build

Save this program as `height.vey`. A [view](views.md) tells the host how to draw values that already live in the program.

```veyra
buffer height: real[6]

view "Height" = heatmap(height, 3, 2)

pub fn main() -> real {
    height[2] = 1.25
    return height[2]
}
```

```sh
./build/veyra build height.vey --metadata -o height.wasm
npx veyra inspect height.wasm --json
```

The `views` array names the `height` buffer and reports three columns, two rows and six samples. Run `main` before reading its samples. For example, save this as `height.mjs` next to the file and run `node height.mjs`.

```js
import { readFileSync } from 'node:fs'
import { instantiate } from '@veyra-lang/veyra'
import { captureViews } from '@veyra-lang/veyra/views'

const vm = instantiate(readFileSync('height.wasm'))
vm.call('main')
const chart = captureViews(vm).views[0]
console.log(chart.title, chart.grid.width, chart.grid.height) // Height 3 2
console.log(chart.values[0]) // [0, 0, 1.25, 0, 0, 0]
```

The direct compiler checks `plot`, `bars`, `path`, `scatter` and `heatmap` before generating Wasm or C. Two coordinates need the same length. Heatmap dimensions must be positive constants whose product equals the number of samples. You can put the declaration before the data and still use `view` as a local name.

Use `--metadata` with the standalone command or `{ metadata: true }` in its browser adapter. The npm command keeps metadata by default. Stripped Wasm omits chart descriptions. A [native library](native.md) includes the chart description in its manifest. Declaring a chart creates no drawing loop or additional program storage. Use `npx veyra view height.vey -o height.html` for a finished page.

## Know which compiler ran

The package reports `compiler: "veyrac"` in a successful `build --json` result. The direct browser adapter reports `engine: "veyrac"`. The compatibility option `--fast` uses the ordinary build path. A compiler error stops the build. The browser adapter throws `CompilerDiagnostic` with a file name, line, column and code. Correct that input before trying another build.

Try naming the sample buffer `heightΔ` throughout the program, including the view declaration. Unicode letters work in both hosts. Names are compared exactly as written. The compiler checks test bodies even on a release build, then omits them from the result. Run `./build/veyra test FILE` to execute them. The browser adapter accepts `tests: true` for test entries, `record: true` for debugger snapshots and `budget: 10000` for a work limit.

A `kernel fn` is checked for safe row access on every target. The CPU function remains available when the host has no GPU. Keep metadata to request the shader, read and write columns and row-range helpers. See [running kernels](gpu.md) and [native libraries](native.md). For precise source callbacks, a standalone `build --trace` emits Wasm with embedded locations and source excerpts. Keep those excerpts private if the source is confidential.

## Repeated native builds

Both native drivers can reuse a previous compilation of an unchanged C unit. The POSIX driver builds each executable in a private directory beside its destination. The source, intermediate object and linked program have fixed names inside the directory. This avoids embedding a random temporary filename in the final executable on the tested macOS toolchain. Different compilers, operating systems or build settings can still produce different bytes.

The driver replaces an existing program only after a successful link. Parallel builds use separate directories. If they target the same file, the last successful rename wins. Choose distinct locations for the program, source and cache. The first call can rebuild an older cached object after a driver upgrade.

```sh
./build/veyra build invoice.vey --native --incremental .invoice-cache -o invoice
```

Repeat that command without changing the source. Veyra checks the generated C after the preprocessor has expanded the headers and compiler definitions. If the bytes match the previous build, the linker can reuse the saved object file. The linker still makes a new executable. On a new or changed C source, the POSIX preprocessor and object compiler can run at the same time. This uses two compiler processes on a miss. A source fingerprint helps schedule the work. Matching that fingerprint alone never authorises reuse. On a tiny program the extra check can cost more than it saves. Keep a private cache directory per project.

## How can a language compile itself?

An earlier Veyra compiler is saved as [C source](https://github.com/veyra-lang/labs/blob/main/compiler/boot/seed.c). Make and a local C compiler turn it into the first executable. That executable reads the [current Veyra sources](https://github.com/veyra-lang/veyra/tree/main/compiler/engine) and writes C. The next stage builds the current compiler for native machines and WebAssembly. `make verify` then requires the compiler to rebuild its own C and WebAssembly byte for byte. The check compares generated files because platform linkers may add build identifiers to executables.

The C host handles files and starts local tools. The browser adapter passes strings and bytes to the compiled module. In an npm project `veyra-boot --prebuilt` starts with the packaged module. On POSIX, `veyra-boot --bootstrap` also checks an independent rebuild from the C seed.

## Reproduce the checks

```sh
make verify
node --test tests/compiler-engine.test.mjs tests/self-native.test.mjs tests/self-debug.test.mjs
node bench/compile/installed.mjs
node bench/compile/corpus.mjs --native
```

The offline installation test checks a temporary package copy. It builds Wasm, C and a native executable, then exercises the standalone driver with an empty executable search path for Wasm output.

The corpus check independently compiles each example, demo and library kernel. It compares chart descriptions, returned values, user globals and linear memory. The native library check records host calls and observed values, then replays them against compiled C. Integers must agree exactly. Library float checks use `1e-5` for `real` and `1e-9` for `double`, each times the larger of one and the magnitude of the reference. The report lists each input, the checked result and file digests. These checks run outside all speed measurements.

Run `node bench/compile/impact.mjs` to see which recorded inputs have changed. Add `--json` for tool output or `--check` to require both timing reports to match the current sources. The command inspects the reports and reproduces the compiler module in memory. It never writes a replacement report or starts a timing run.

If the impact check identifies only a changed demo or verification fixture, run `node bench/compile/refresh.mjs` to update the program checks in the report. Then run `node bench/compile/verify.mjs`. The refresh command checks that the original measurements still have the same digest, a fingerprint of their contents. It records a separate check date. For a change to the timed projects or to the direct compiler itself, collect new measurements with `node bench/compile/run.mjs`.

## Read the measurements

The standalone measurements start the native `veyrac` executable directly after setup. The npm comparison starts Node.js with the installed command. Neither launches npm through `npx`. The local Wasm comparison uses stripped binaries. To time a development workflow with package startup, metadata or a file watcher, see [startup and compilation time](cli.md#startup-and-compilation-time).

For local builds the clock starts at process launch. It stops after the compiler exits successfully with a new file. An empty build directory gives the first-build case. The next process keeps the cache. The third rebuilds after a single source file changes. The operating system may already have the compiler and libraries in memory.

The bars show the median, the middle of the sorted measurements. The dots show every round. A long pause in one round can raise the average above the median. Check the range and the average below the chart, especially when estimating how long a first build might take.

In the browser the first measurement starts a fresh worker with the compiler files already available. Later measurements time batches of compilations inside the same worker. Every output is checked after timing. Rust runs locally for the native and WebAssembly file comparisons. Use the input fingerprints on the report to distinguish a historical measurement from a new compiler build.

The direct compiler and Rust perform different optimizations. Use [the program performance study](performance.md) when deciding whether a finished program runs fast enough. To reproduce the compilation study, follow the [compiler build instructions](https://github.com/veyra-lang/labs/tree/main/compiler).
