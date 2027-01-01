# Command reference

This reference covers the `@veyra-lang/veyra` developer tools. With a local npm installation, prefix commands with `npx`. In a [Labs checkout](https://github.com/veyra-lang/labs) use `node src/cli.mjs` in place of `veyra`. Project commands such as `new`, `review`, `task` and `upgrade` use these developer tools.

The [standalone compiler](https://github.com/veyra-lang/veyra/releases) also uses the command name `veyra`. It can check, test and build Veyra files without Node.js. Run `veyra --help` to see the commands in your installation.

## Check your first file

Save this program as `lesson.vey`. The function adds the squares from 1 to the number you supply.

```veyra
pub fn main(n: int = 10) -> int {
    var sum = 0
    for i in 1..=n {
        sum += sqr(i)
    }
    return sum
}

test "three squares" {
    assert main(3) == 14
}
```

```sh
npx veyra check lesson.vey --max-bytes 16MiB
npx veyra inspect lesson.vey
npx veyra test lesson.vey --budget 1000
npx veyra run lesson.vey main 8 --budget 1000 --max-bytes 16MiB
```

`check` validates the source and `inspect` shows the public functions and storage layout. Neither command calls your program. The third command runs the test. The last command prints `204`. The word after the file name is the function to call. Write `main 8` to supply eight as the argument. With just `npx veyra run lesson.vey`, the default input is ten and the result is `385`.

If a call stops, rerun it with `debug` in place of `run`. Try `npx veyra debug lesson.vey main 8 --budget 3`. The short budget stops the loop and the diagnostic includes its line number. For a tool, add `--json`. A failed run can include `entry`, a suggested fix in `hint` and the number of work units left in `remainingBudget`. A zero balance alone cannot identify the cause. Another check can fail on the last allowed operation.

Review unfamiliar source before running it. The local tools assume a trusted project. `--budget` limits calls and loop iterations, and `--max-bytes` limits declared program storage. Neither limits the time or memory used by the compiler itself. The second pass of `test --both` runs without a budget. A prebuilt binary has its own settings. For visitor-edited programs, follow the [isolation and timeout guidance](security.md).

## Commands at a glance

| Command | Result |
| --- | --- |
| `veyra --version` | Compiler version |
| `veyra new --list` | List 34 local project templates |
| `veyra new courier --template game` | Create a game, its local server and a task for an assistant |
| `veyra task main.vey --goal "Check the last ring"` | Prepare a task with the existing interface and test outcomes |
| `veyra review reference.vey main.vey` | [Check a proposed replacement](first-project.md) with the original tests |
| `veyra review reference.vey main.vey -o checked.vey` | Restore omitted tests and write a separate file after all checks pass |
| `veyra review broken.vey fix.vey --repair` | Check a repair with all retrievable tests and explain any unavailable comparisons |
| `veyra guide` | Compact language primer and independent examples |
| `veyra guide arrays --json` | One topic for an editor or coding assistant |
| `veyra fmt main.vey` | Print a formatted version without overwriting the original |
| `veyra fmt main.vey --check` | Exit with code 1 if the file needs formatting |
| `veyra fmt main.vey -o clean.vey` | Write a separate formatted file |
| `veyra check main.vey` | Parse, type check declarations and tests, then validate the Wasm module |
| `veyra test main.vey` | Run each embedded test in a fresh debug instance |
| `veyra test main.vey --no-shrink` | Skip the search for a smaller failing sampled input |
| `veyra test main.vey --coverage` | Count reached user statements across tests |
| `veyra test main.vey --both` | Repeat each passing test with release optimisations and no budget |
| `veyra build main.vey --fast -o main.wasm` | Compatibility spelling for a normal build |
| `veyra build main.vey --watch -o main.wasm` | Keep that compiler alive and replace the output after each successful save |
| `veyra inspect main.vey` | Show the manifest and optimisation choices |
| `veyra run main.vey score 5 true` | Call the exported function with numeric or boolean arguments |
| `veyra view main.vey -o plots.html` | [Draw the views](views.md) declared by this program. Use `--json` to print the data and `--points` to limit the number of samples |
| `veyra trace main.vey main -o run.html` | [Record a local timeline](trace.md) of statements, values and data structures |
| `veyra upgrade` | Preview a [coordinated dependency update](upgrading.md) |
| `veyra debug main.vey main --step 4` | Replay up to a source statement and show current values |
| `veyra build main.vey -o app.wasm` | Emit a WebAssembly binary |
| `veyra build main.vey --size -o small.wasm` | Prefer compact code while retaining the module description |
| `veyra build main.vey --native -o app` | Compile an executable via a system C compiler |
| `veyra build main.vey --lib -o app.a` | Produce a static archive and `app.h` |
| `veyra build main.vey --lib --prefix ship -o ship.a` | Give an [independent C library](native.md#link-independent-libraries) its own `ship_*` names |
| `veyra build main.vey --c -o app.c` | Emit C11 source |
| `veyra-lsp` | Start the language server on standard input and output |

## Shared options

`--with earlier.vey` adds declarations before the main file. Repeat it in dependency order for files without paths in the source. A local import such as `import Market from "market.vey" { cost }` loads that dependency automatically from the importing file's directory. Use relative .vey paths without parent segments, symbolic links or network locations. The file commands resolve dependencies once and reject cycles. In a browser, pass the ordered source texts explicitly.

`run` on source and `test` enable integer checks. Use `+%`, `-%` and `*%` for wrapping arithmetic. A normal build wraps by default. Add `--checked` to include checks in a build. Running an existing Wasm file uses the arithmetic mode chosen when it was compiled.

`test --update` previews changes to literal expectations. Add `-o NEW.vey` to write a separate verified copy. [Review snapshots](debugging.md#review-test-snapshots).

`--cpu native` requests instructions for this CPU when used with `build --native` or `build --lib`. Omit it to make a binary for distribution.

`--json` prints machine-readable results. A failed check exits with status 1 and writes a diagnostic to standard error. A failed embedded test includes its name and location in the test report. Use `-` for source on standard input. A build from standard input needs an explicit output file.

`--scalar` disables Veyra vectorisation. The native executable builder also disables the C compiler's loop and SLP vectorisation where supported.

`--size` and `-Os` request the same size optimisation. Use either with `build`, `check`, `inspect`, `run` on source, or the release pass of `test --both`.

`--max-bytes N` rejects a declared array layout larger than N. Use plain bytes, `512KiB` or `16MiB`. A value of zero permits scalar-only programs. The ceiling applies to logical storage and inter-array alignment. It excludes unused space in the last Wasm page, compiler memory, stacks and the host process. The default is 256 MiB.

`--budget N` meters calls and loops. N is a positive signed 32-bit integer. The budget counts abstract work, not wall-clock milliseconds. An unmetered program can run forever. The browser playground uses a separate timeout.

`--strip` removes name and Veyra metadata sections from a Wasm build. The host then needs its own layout information. A stripped binary cannot supply defaults to the generic runtime.

`--entry name` chooses the public function used by a native executable. `run` accepts the entry after the file path. `run` and `inspect` accept prebuilt trusted `.wasm` files too.

## Argument checking

With source or a Wasm manifest, `run` accepts decimal integers in the signed 32-bit range for `int` and `bool` parameters. The spellings `true` and `false` map to 1 and 0. Decimal fractions and scientific notation are available for `real` and `double`. Overflow and non-finite inputs are rejected. A stripped binary still exposes the number of parameters. It has lost the names, types and defaults. If the argument count differs, the CLI stops before calling the function. Its JSON diagnostic includes `expectedArguments` and `receivedArguments`. Supply every input explicitly, for example `npx veyra run invoice.wasm main 4`. To keep defaults, use `veyra build` without `--strip`, or use `veyrac build` with `--metadata`. Conversion of supplied numbers in stripped binaries follows WebAssembly rules. Raw JavaScript calls to Wasm exports do not go through the CLI check.

## Compare program output

For a program with a [view declaration](views.md), use `veyra view` to plot the output. These commands use the traffic example from a source checkout. A limit of 120 changes to 150 while the input seed stays at 731.

```sh
npx veyra view examples/traffic.vey main 120 731 --json > before.json
npx veyra view examples/traffic.vey main 150 731 --against before.json -o traffic.html
```

Open the file and choose **Largest change**. The first maximum is at index 61. To isolate the windows that stopped exceeding the limit, use `--against before.json --threshold 1`. The output counts crossings of the condition `value >= 1`. Use `--json` to read the same comparison from a script.

## Multiple source files

```veyra
// rates.vey
const TAX = 7
```

```veyra with=rates
// invoice.vey
pub fn main(amount: int = 300) -> int = amount + amount * TAX / 100
```

```sh
npx veyra run invoice.vey --with rates.vey
npx veyra build invoice.vey --with rates.vey --native -o invoice
./invoice 600
```

The first command prints `321` and the last prints `642`.

The same file order works with `task` and `review`. For example, `npx veyra task invoice.vey --with rates.vey` includes the complete text of both files. Use `npx veyra review invoice.vey proposal.vey --with rates.vey` to check a proposed invoice against the same rates. Each earlier source and its tests are present in both versions. See [reviewing one file in a larger program](first-project.md#review-one-file-in-a-larger-program) and [linking open documents in VS Code](assistants.md#work-with-several-files).

A module can own private state. Save these examples in the same directory and run `veyra test shop.vey`. Each test and each program instance starts with its own sales total.

```veyra
// market.vey
module Market {

    state sold = 0
    pub fn sell(n: int) -> int {
        sold += n
        return sold
    }
}
```

```veyra with=market
// shop.vey
import Market from "market.vey" { sell }

test "two orders" {
    expect sell(2) == 2
    expect sell(3) == 5
}

test "a fresh instance" {
    expect sell(1) == 1
}
```

## Choose a compiler

Use `veyra build` for an optimised release. `--fast` remains available for earlier scripts and uses the same compiler and settings. Choose `--watch` to rebuild after each save. The watcher polls the source files about every 90 milliseconds, groups edits briefly and reuses a single compiler instance. Stop with Ctrl+C.

```sh
npx veyra build invoice.vey --with rates.vey --watch -o invoice.wasm
npx veyra build flight.vey --fast --native -o flight
```

The first command watches both source files and reports errors in the file you edited. The second emits C11 and runs the system C compiler. The resulting executable runs without Veyra, Node.js or WebAssembly installed.

The package, the browser and the [standalone command](compilation.md) use the same compiler written in Veyra. It checks Unicode identifiers, function signatures, tests and WebGPU restrictions on every build. The host chooses how to supply input and what to do with the result. If the compiler rejects a program or reaches a workspace limit, the command reports the error and keeps the previous file.

### Startup and compilation time

The command you launch affects how long you wait. After installing the package, try these three paths from the project directory on macOS or Linux. Use a single standalone source such as `lesson.vey` from the first example.

```sh
npx veyra build lesson.vey --fast -o lesson.wasm
./node_modules/.bin/veyra build lesson.vey --fast -o lesson.wasm
npx veyra-boot --prebuilt --out build-tools
./build-tools/veyrac build lesson.vey --metadata -o lesson.wasm
```

The first command launches npm and Node.js. The second runs the installed Node.js command directly. Both load the packaged WebAssembly compiler. The third line is a separate one-time setup that needs a local C compiler. Each subsequent `./build-tools/veyrac` call starts a native executable with no Node.js startup. Its `--metadata` option preserves names and defaults. For Windows, see [the experimental host](compilation.md#experimental-windows-host).

Use `--json` with `veyra build` or `--watch` for an editor. A successful build reports `compiler: "veyrac"`. The `compileMs` timer includes loading and initialising the compiler on the first build. It ends when the compiler emits the Wasm module or C source. The `totalMs` timer includes writing the result and any native linking. Neither includes starting npm or Node, loading the command itself, reading inputs or waiting for the watcher to notice a save. To measure the complete wait for a single build, time the command from process launch until it exits. Use the same input, target and metadata settings for every comparison.

The compiler's `workspaceBytes` describes its own linear memory. It is separate from the memory of the program you built.

Watch mode overwrites the requested output on the first successful build. Following builds replace it atomically. A failed edit leaves the previous output available. If another tool changes that file, the watcher refuses the replacement. Stop the watcher and choose another name. Standard input and a two-file static library have no watch mode.

## Reduce the download size

A compiler can copy a loop body several times to do more work between loop tests. That can help a program run faster. It also takes more space in the downloaded file. The default release build favours speed. Try both settings on your own program.

```sh
npx veyra build main.vey -o regular.wasm
npx veyra build main.vey --size -o compact.wasm
npx veyra build main.vey -Os --strip -o compact-raw.wasm
npx veyra build main.vey --size --native -o compact
```

The commands print the output sizes in bytes. The compact profile requests scalar WebAssembly, which can reduce the size of vector loops and their handling of leftover elements. It retains bounds checks, integer overflow rules and floating-point evaluation order. The size of an individual file can stay the same or even grow. Check the actual download and run time before shipping.

The second file still includes the function descriptions, buffer layout and default arguments. The third command removes that metadata separately. Use `--scalar` to request scalar WebAssembly explicitly. A native executable or library uses the system C compiler's `-Os` option. With `--c`, Veyra leaves the final choice of C compiler flags to you.

Use `--size` with `--watch` to check the compact build after every save. The standalone command accepts `--size` too.

In JavaScript or TypeScript, pass `optimize: 'size'` to `compile`, `load` or `compileC`. The usual `true` setting and an omitted option both prefer speed. Setting `false` skips the optimisation pass entirely. Keep the metadata setting identical when comparing the two release profiles.

```js
import { compile, instantiate } from '@veyra-lang/veyra'

const source = `buffer data: int[512]
pub fn main() -> int {
    var total = 0
    for i in 0..512 { total += popcnt(data[i] + i) }
    return total
}`

for (const optimize of [true, 'size']) {
  const artifact = compile(source, { optimize })
  console.log(artifact.bytes.length, instantiate(artifact).call('main'))
}
```

Both calls return `2304`. In a checkout, run `node bench/compile/sizes.mjs` for a comparison across the example programs. Add `--json` for individual files. The script runs the release and compact versions of each Wasm program and checks the result and stored data against a build without optional optimisations. The C row counts generated library source bytes only. The C compiler can apply a different size policy even when the source bytes are identical.

### Optimize budgeted calls

For a metered Wasm game, pass `{ fuel: 300000, simd: false, optimize: 'speed' }` to `compile` or `load`. A `LiveModule` takes `budget` and the same `optimize` option. Engine and Studio use this scalar profile for game steps. The compiler can copy a helper into its caller, specialize a short loop or reuse a value held in a local. Every entered iteration and call still pays the original charge. A failed step has the same source location and preceding writes.

The default `true` keeps the original metered stream for applications that compare module bytes. Test and trace builds use their reference paths. An optimized game can be larger and its fingerprint may change. Keep client and server on the same verified binary during a network rollout.

## Compare the output directly

Open [the lift example](https://veyra-lang.github.io/veyra/lab/#lift/build). The two columns show generation time, file size and how much linear memory the compiled program starts with. Open **What is in this file?** to see byte offsets and section sizes. A custom section contains the Veyra module description.

Choose **Run both** to compare the same call in two independent instances. A match covers the return value, globals and typed array contents for that input. Hidden compiler diagnostics can differ. The measurements download excludes source and binary contents. The individual Wasm files can be downloaded separately. When the program has an executable entry point, the page also offers the generated C11 file.

## Package commands

The [installation page](https://veyra-lang.github.io/veyra/install/) lists exact package dependencies. The [TypeScript integration](typescript.md) provides `tsv` and `veyra-tsc`. Use `veyra-net` for [local sockets](network.md), `veyra-relay` for [RPC and rooms](relay.md), `veyra-build` for the [web builder](builder.md) and `veyra-studio` for the [game editor](studio.md).

## Special numeric results

JSON has no number syntax for non-finite results. `run --json` returns the strings `"NaN"`, `"Infinity"` and `"-Infinity"` for them and `"-0"` for negative zero. A function without a return value produces `null`. Finite values other than negative zero remain numbers. The same encoding applies to numeric defaults in the module's JSON metadata. `readManifest` and `instantiate` decode the defaults before a call.
