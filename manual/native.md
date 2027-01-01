# Native executables and libraries

The Veyra compiler checks a source program and writes C11. A local C compiler turns that file into an executable or a library. The finished program has no dependency on a WebAssembly engine, Node.js or a running Veyra compiler. It can still depend on the platform C and math libraries.

## A command with arguments

From a checkout, use `make verify` to build `./build/veyra` with Make and a C11 toolchain. All standalone examples in this chapter work without Node.js. Save the following file as `total.vey`.

```veyra
pub fn total(price: double, units: int = 3) -> double =
    price * double(units)

pub fn main() -> double = total(7.5)
```

```sh
./build/veyra build total.vey --native --entry total -o invoice
./invoice 7.5
./invoice 7.5 4
./build/veyra build total.vey --c -o total.c
```

The executable prints `22.5` and `30`. Inputs are positional. Pass a number, `true` or `false` according to the entry signature. A void function has no printed return value. Invalid arguments produce an error.

## Choose a host toolchain

Install Clang or a compatible GCC toolchain. On macOS and Linux the [standalone compiler](compilation.md) looks for `cc` when linking a program. Static libraries also require `ar`. Use `--c` to generate C without invoking either tool. For a quick local check, `./build/veyra run total.vey total 7.5 4` builds a temporary executable and prints `30`.

The [experimental Windows host](compilation.md#experimental-windows-host) takes `--cc` with the path to a MinGW-w64 compiler and `--ar` with the path to its archiver. Windows ARM64 compiler and program checks ran through Wine 12 with LLVM-MinGW Clang 23. Running on physical Windows hardware remains unverified. Build for the operating system and processor where you will run the program.

If your project already uses npm, replace `./build/veyra build` with `npx veyra build` in the native examples. The package uses the same Veyra compiler in WebAssembly and accepts `CC` and `AR` as tool paths. For a portable program without local native tools, install the package and try the following commands.

```sh
npx veyra build total.vey -o invoice.wasm
npx veyra run invoice.wasm total 7.5 4
```

These two commands require the installed Veyra package and Node.js. They print the output file size and then `30`. The WebAssembly file is useful across operating systems. It keeps the parameter types and defaults unless you pass `--strip`.

## Embed the library

```sh
./build/veyra build total.vey --lib -o prices.a
```

The result contains `prices.a` and `prices.h`. Save the following host as `invoice.c`.

```c
#include "prices.h"
#include <stdio.h>

int main(void) {
    vy_state *state = vy_new();
    if (!state) return 1;
    double amount = 0;
    int status = vy_call_total(state, 7.5, 4, &amount);
    if (status == 0) printf("%.2f\n", amount);
    vy_free(state);
    return status;
}
```

```sh
cc -std=c11 invoice.c prices.a -lm -o client
./client
```

The host prints `30.00`. Every public function takes a state pointer first. The caller passes all arguments, including any with a Veyra default. A scalar result takes a final output pointer. A record result takes one output pointer per scalar leaf in declaration order. These pointers must all be valid before the call. Failure leaves output slots untouched. Earlier writes to program state remain visible. The wrapper returns a status code. The C header is also usable from C++.

| Status | Meaning |
| --- | --- |
| 0 | Completed |
| 1 | Invalid index or row range |
| 2 | Integer arithmetic trap |
| 3 | Budget exhausted |
| 4 | Invalid arguments or unexpected fallthrough |
| 5 | Assertion failed |
| 6 | Collection capacity, empty access or out-of-range position. Call `vy_error_line(state)` and `vy_error_column(state)` for the location. |
| 7 | Empty random range, including a die with fewer than one side |
| 8 | Decimal integer capacity exceeded or a zero divisor |
| 9 | Recursive call limit reached in a build with a work budget (`V3008`) |

Statuses 7, 8 and 9 also carry the source line and column. Read them before the next exported call, which clears the saved location. A zero means the location is unavailable. With several files these coordinates refer to the combined source. There are two line breaks and a semicolon between units.

A metered native library starts every public `vy_call_*` with its original budget. Internal calls share that budget. A metered Wasm instance keeps the remaining balance across calls. Set `vm.exports.$fuel.value` before the next operation to replenish it. Neither interface automatically reverses the effects of earlier statements when a trap occurs.

## Recursion and the work budget

A recursive function calls itself, directly or through other functions. A recursive walk through nested rooms can still need thousands of unfinished calls even when the work budget allows every one of them.

A positive `--budget` also limits recursive calls in native executables and libraries. Save this example as `rooms.vey`.

```veyra
pub fn main(rooms: int = 12) -> int {
    if rooms <= 0 {
        return 0
    }
    return 1 + main(rooms - 1)
}
```

```sh
./build/veyra build rooms.vey --native --budget 10000 -o rooms
./rooms 12
./rooms 256
```

The first run prints `12`. The second would need 257 active calls, including the final call with zero rooms. It stops with `V3008` at the function name. A library returns status 9 and leaves the output argument untouched. The state can accept another call. Changes made before the error remain visible. Use a loop and a separate list of pending rooms for deeper walks.

Only functions in a cycle spend the shared recursion allowance. It holds up to 256 simultaneous activations. Large bodies can reach the limit earlier. The compiler counts local variables, parameters, generated temporaries and inline data. Returning normally releases each charge, so more than 256 total calls can succeed. An aborted call releases the outstanding charges. The ordinary work budget pays for a call first, so an exhausted balance still returns status 3.

This is a limit on active calls. The actual byte size of a stack frame depends on the platform and C compiler. A long nonrecursive chain, unusually large functions or a thread with little stack space can still exhaust the host stack. Both the standalone command and the package add this guard to metered native code. Unmetered native code has no recursion guard. WebAssembly relies on its runtime for stack limits. See [running untrusted programs](security.md).

The native library compiler also recognizes simple public functions like `pub fn cost(gain: int, armour: int) -> int = max(0, gain - armour)`. When it can prove that the body has no further charges or traps, it skips the external recovery point. This appears as `native-scalar-entry` in the native optimization list. Every call still pays its entry charge. Calling this same function from another function can exhaust their shared budget.

## Storage ownership

`vy_new` allocates a separate state block. `vy_reset` restores the initial state. `vy_free` releases the block and invalidates pointers into it.

`vy_buffer(state, "point.x", &bytes)` returns the start of a named column and reports its byte count. `vy_global(state, "elapsed")` returns a scalar address. Missing names return a null pointer. Match the declared type and extent. The C caller is responsible for pointer lifetime, bounds and synchronisation.

A growable collection can start with a null buffer and zero capacity. Its allocation offset and capacity counters are private. A reserve, push or append can move the allocation. Reacquire its pointer and byte count after each operation that can grow storage. `vy_reset` releases these allocations as well.

Use separate instances for concurrent simulations. Do not call into a single state concurrently.

A library that exposes records reports `library.abi` equal to 2. Scalar-only libraries use version 1. Read the parameter names and ordered `results` in the manifest to map nested members.

`vy_manifest()` returns an immutable JSON description. `library.functions` lists the original Veyra names and exact public C symbols. Use that table to look up Unicode names. `compute[i].range.cName` identifies a kernel wrapper for a consecutive range of rows. Its arguments begin with the state, the first row and the exclusive end row, followed by any kernel arguments. An invalid range returns status 1 before the first write.

Use `--threads 4` on an unmetered native executable to let four CPU threads share eligible kernels. For a standalone C source build on POSIX, pass `-pthread` when linking threaded code. A host embedding `--lib` controls when to call its own instances.

## Link independent libraries

Suppose a game has two separately compiled systems that both export `tick`. By default the archives would both define `vy_call_tick`, `vy_new` and the other public names. Give each library a distinct prefix to use both from one host. To try it with the module above, build two independent versions of the same price calculator.

```sh
./build/veyra build total.vey --lib --prefix shop -o shop.a
./build/veyra build total.vey --lib --prefix market -o market.a
```

Save this as `stores.c`.

```c
#include "shop.h"
#include "market.h"
#include <stdio.h>

int main(void) {
    shop_state *a = shop_new();
    market_state *b = market_new();
    double x = 0, y = 0;
    int failed = !a || !b ||
        shop_call_total(a, 7.5, 4, &x) ||
        market_call_total(b, 5.0, 3, &y);
    if (!failed) printf("%.2f + %.2f\n", x, y);
    shop_free(a);
    market_free(b);
    return failed;
}
```

Build with `cc -std=c11 stores.c shop.a market.a -lm -o stores`. Running `./stores` prints `30.00 + 15.00`. Each header has its own include guard and state type. A borrowed buffer is now accessed with `shop_buffer` or `market_buffer`. The string passed as the buffer name stays the same as in Veyra.

The prefix begins with an ASCII letter and has a maximum length of 128 characters. Use letters and digits, with optional single underscores between words. Omit the trailing underscore. Choose short names that keep all generated symbols distinct from one another and from the rest of the host. The equivalent JavaScript option is `compileC(source, {library: true, prefix: 'shop'})`. Without it the library retains the existing `vy_*` names. The option applies only to libraries. Use `--with` when several source files should share one state.

Choose a dedicated output pair. The driver stages the header and the archive before replacing either file. If the second replacement fails, it attempts to restore the previous header. A crash or a second filesystem error can interrupt this recovery. The two file names cannot be updated in one atomic operation.

## Link two portable C files

A server that needs separate state or recoverable errors can follow the [Rust example](https://github.com/veyra-lang/veyra/blob/main/examples/host/link/pair.rs). Both Veyra files export `step`. The host calls `gain_call_step` and `spend_call_step` independently through the generated libraries.

When an existing host takes direct C snapshots, each `--module-c` output defines four storage helpers even for a program with no arrays. The [C wrappers](https://github.com/veyra-lang/veyra/tree/main/examples/host/link) rename `vy_column`, `vy_columns`, `vy_global` and `vy_globals` separately in each translation unit. Rename any overlapping `vx_` functions and named buffer accessors as well. Veyra 0.2.1 reserves `--prefix` for `--lib`. Direct modules still share static state within a module and can terminate the process on a trap.

## Floating-point policy

To specialize an executable for the build computer, run `./build/veyra build total.vey --native --cpu native -o total`. The C driver selects `-mcpu=native` on Arm and `-march=native` on x86. A cached object from this mode cannot be reused in the default mode.

Native builds use `-O3 -ffp-contract=off -fno-math-errno` by default. With [`--size`](cli.md) the toolchain uses `-Os` while keeping the same floating-point flags. The standalone command also has `--balanced` for `-O2` and `--debug` for `-O0 -g`. Integer wrapping uses unsigned operations where necessary. Clang or GCC may vectorise eligible loops. Check numerical tolerances for platform transcendental functions. Identical low bits across every math library are not guaranteed.

The JavaScript API `compileC(source, {library: true})` from `@veyra-lang/veyra/native` returns `code`, `header` and `manifest` for an external build system. The `header` string is empty for an executable. The API works in a browser or Node.js. It generates source and leaves file writing and linking to your build system. Only build trusted source outside an isolated worker.
