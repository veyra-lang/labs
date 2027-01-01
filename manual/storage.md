# Storage, records and masks

Module-level buffers have a positive capacity known at compile time. They start at zero unless you give initial values. Their data survives across function calls on that instance. A local buffer is initialized again on every call. Indices start at zero.

## Buffers

Write the values once. The declaration below sets up 16 columns of terrain. The second buffer has the same length and starts at zero.

```veyra
buffer height = [1, 5, 1, 2, 0, 3, 7, 6, 2, 4, 0, 2, 5, 1, 2, 0]
buffer level: int[height.len]
buffer lights = [true; 32]
buffer opacity: byte[] = [255; 1024]

pub fn main() -> int {
    level[0] = height[0] + height[6]
    return level[0]
}

test "initial values belong to the instance" {
    assert height.len == 16 && level.len == 16
    assert opacity[1023] == 255 && lights[31]
    assert main() == 8
    height[0] = 4
    assert main() == 11
}
```

[Use the same heights to catch rain](https://veyra-lang.github.io/veyra/lab/#basin). A list of constants infers a fixed length. An explicit length must agree with the list. A semicolon separates a repeated value from its positive count. An empty initializer is an error.

Unsuffixed whole numbers infer `int`. Decimal literals select `real`. Choose `double` for more precision or `byte` to store the low eight bits. A Boolean cannot share a buffer with a number. The initial values are in place before the first call. They survive repeated calls. A fresh instance, a native library reset or a new test starts from the original values.

### Filling a buffer at run time

Pass one value to replace everything, or supply a start and an exclusive end. The call below lights three consecutive seats without a temporary array.

```veyra
buffer seats = [false; 8]

pub fn main(first: int = 2) -> int {
    seats.fill(false)
    seats.fill(true, first, first + 3)
    return int(seats[4])
}

test "three seats, one reservation" {
    assert main() == 1
    assert !seats[1] && seats[2] && seats[3] && seats[4] && !seats[5]
    assert main(5) == 0
}
```

`seats.fill(false, 5)` resets every seat from 5 to the end. Use `0 <= start <= end <= seats.len`. Equal endpoints write nothing. Arguments run once in order, even for an empty range. An invalid constant range fails to compile. A dynamic range and any execution budget are checked before the first write. The budget costs one unit per element. A failing fill does not roll back side effects inside its arguments.

### Writing individual cells

```veyra
buffer samples: double[8]
buffer pixels: byte[64]

pub fn main() -> int {
    samples[3] = 45.875
    pixels[0] = 257 & 255
    return int(samples[3]) + pixels[0]
}

test "an explicit mask keeps the low eight bits" {
    assert main() == 46
}
```

A checked byte store rejects a value outside 0 through 255. The mask in the example deliberately keeps the low eight bits. A release store also keeps the low eight bits when the mask is absent.

A constant invalid index is a compile-time error. A dynamic invalid index traps unless the compiler proves the access is within the same allocation. Both negative indices and indices equal to `buffer.len` are outside the buffer. A Wasm bounds check alone would miss a write into the next column, so the language checks the logical allocation too.

## Local arrays and persistent arrays

[Play two rounds and step through the compiled code](https://veyra-lang.github.io/veyra/scratch/).

Use `buffer` for either array. **Where you declare it controls how long its values last.**

- Outside a function, the values belong to the program instance and survive the next call.
- Inside a function, the array is local. Each call starts from the given values, or from zero if no values were supplied.

Suppose a game gives you one point for each different target you hit in a round. You hit target 2 three times. It earns one point.

```veyra
// Score each target once.
buffer shots = [2, 0, 2, 1, 2, 0]

pub fn main() -> int {
    buffer hit: bool[4]
    var score = 0
    for i in 0..shots.len {
        let target = shots[i]
        if !hit[target] {
            hit[target] = true
            score += 1
        }
    }
    return score
}
```

Read `hit[2]` as “Have I already hit target 2 in this round?” A check mark means yes.

| Shot | Target 0 | Target 1 | Target 2 | Target 3 | Score |
| --- | :---: | :---: | :---: | :---: | ---: |
| Start | · | · | · | · | 0 |
| 2 | · | · | ✓ | · | 1 |
| 0 | ✓ | · | ✓ | · | 2 |
| 2 again | ✓ | · | ✓ | · | 2 |
| 1 | ✓ | ✓ | ✓ | · | 3 |
| 2 again | ✓ | ✓ | ✓ | · | 3 |
| 0 again | ✓ | ✓ | ✓ | · | 3 |

The function returns **3**. Run it again with the same shots and you get **3** again. Move the line `buffer hit: bool[4]` above `main` and leave the marks in place. The second round now scores **0**.

| What the game needs | What to use |
| --- | --- |
| The list of shots, available after the function returns | `buffer shots` |
| One number that changes as you score | `var score` |
| A private checklist for just this round | `buffer hit` inside `main` |

Try [the full example](../examples/targets.vey). Change the last `0` to `3`. All four targets now score. Restore the original list before running the tests.

```sh
veyra run examples/targets.vey
veyra test examples/targets.vey
```

### When does this save memory?

Two functions that run one after the other can share temporary storage. If one calls the other while still using its own array, both arrays need separate space. The compiler calculates the reservation before the program runs. There is no heap allocation on entry. Clearing the elements still takes time. Keep a large map in a regular buffer if you only change a few tiles per frame.

The [larger arena example](../examples/scratch.vey) has two tasks. First count the occupied cells in a wave. Then count repeated projectile hits. Each task uses 4,096 integers. A third array in the calling function keeps the results.

| Array | Time in use | Bytes for elements |
| --- | --- | ---: |
| `heat` | First task only | 16,384 |
| `hits` | Second task only | 16,384 |
| `frame` | Across both tasks | 64 |

The first two arrays share a slot. The temporary reservation is **16,384 + 64 = 16,448 bytes**. Giving each array its own permanent space would take 32,832 bytes before any alignment. The four public display counters use another 16 bytes either way.

```sh
veyra inspect examples/scratch.vey
veyra run examples/scratch.vey main 17
veyra test examples/scratch.vey
```

The run counts 906 occupied cells and 11 repeated hits. It combines the two counts as `906 * 1000 + 11`, returning `906011`. Inspection gives `footprint.payload = 16` bytes and `footprint.scratch = 16448` bytes. The report calls this reusable space `scratch`. It omits the field if a build uses no temporary arrays. Alignment and unused page tails are counted separately.

### Lifetime rules

- Declare local arrays at the start of a function or test, before executable statements. Give each a positive constant length. A call always starts with the declared initial state, even after an earlier call returned early or trapped.
- A temporary name belongs only to its function or test. Read and write indexed elements, use `.len`, or fill a range. You can return one element. You cannot return the buffer or borrow it from another function.
- `byte`, `int`, `bool`, `real` and `double` are supported. For example, `buffer hit = [false; 4]` works in either position. Lists of literal values, explicit element types and repeated constants follow the same rules in both scopes. Runtime lengths are rejected. Use a list for growable data or a module-level buffer for persistent values.
- The compiler builds a conservative call graph, including helpers and pipelines. A direct or indirect cycle that can re-enter an owner is rejected. Recursion without an owned temporary is permitted. A helper called through that recursion still reserves its own space alongside its active callers.
- The compiler keeps distinct storage for byte, integer/Boolean, real and double elements. For each family it reserves the longest simultaneously active chain, including the owner’s local buffers. The temporary figure sums these family peaks. It can exceed the largest sum along one mixed-type path. This preserves typed native access without unsafe pointer casts.
- Each slab begins at a 16-byte boundary. Alignment, permanent storage, scratch and the declared upper bounds of growing data must fit `--max-bytes`. The program performs no heap allocation to enter a scratch scope.
- With metering enabled, entry still costs one unit. Initializing a temporary costs one extra unit per element. An insufficient budget stops the call before that array is written. Prior user writes elsewhere are not rolled back.
- Ordinary test builds validate scratch scopes and initialize them per generated sample. Unpublished test bodies add no storage to a release module. Kernel and flow bodies cannot declare local arrays. Give parallel workers disjoint rows of a fixed column.
- The same compiled Wasm module may be instantiated multiple times. Give each concurrent native caller its own library state. Serialize access to any one instance, including host callbacks. The standalone C module has a single state.

A local name can shadow an ordinary module buffer. The original module value is still visible outside the function. Duplicate declarations in the same scope are rejected. Local slots do not appear in the public buffer list. A host with raw access to Wasm linear memory can still inspect or corrupt the bytes. A local buffer guarantees initialization for language-level use. It does not cryptographically erase memory on exit or provide a security boundary against a hostile host.

### Diagnostics

| Code | What to change |
| --- | --- |
| `V2610` | Move the declaration before the function’s first executable statement. |
| `V2611` | Move the temporary owner outside the recursive cycle. |
| `V2612` | Use fixed, disjoint rows for a kernel, or own the temporary in an ordinary serial function. |
| `V2613` | Supply a positive compile-time count that fits the supported address range. |
| `V2614` | Use a named call whose lifetime the compiler can establish. |
| `V2616` | Replace the older `scratch` spelling with `buffer` to use an initializer. |
| `V8013` | Reduce the simultaneous footprint or increase the declared storage budget. |

## Fields

```veyra
field mote[10003] { x: real, speed: real, age: real }

pub fn step(dt: real) {
    each p in mote {
        p.age += dt
        p.x += p.speed * dt
    }
}

pub fn main() -> real {
    mote[10002].speed = 25.0
    step(40ms)
    return mote[10002].x
}
```

The three columns each contain 10,003 floats. Their combined payload is 120,036 bytes. Use `mote[i].x` for random access, `p.x` inside `each` and `p.index` for its row number. In JavaScript the typed view is `vm.arrays['mote.x']`.

An eligible `each` updates four real values at a time in WebAssembly SIMD. The last three rows above use the scalar path. An earlier row can influence a later row in a general loop. When row independence cannot be established, the compiler leaves the loop scalar. Inspect the decision with `veyra inspect` and compare against `--scalar`.

## Masks

```veyra
mask active[65]
mask hidden[65]
mask visible[65]

pub fn main() -> int {
    active[0] = true
    active[41] = true
    active[64] = true
    hidden[41] = true
    visible = active & !hidden
    var sum = 0
    for i in visible {
        sum += i
    }
    return sum
}

test "last bit" {
    assert main() == 64
    assert count(visible) == 2
}
```

`&` intersects, `|` unions, `^` computes symmetric difference and `!` complements. Whole-mask assignments require equal lengths. `for i in visible` enumerates set indices in increasing order. Avoid changing the iterated mask during traversal. A traversal reads one word at a time.

The first flag is bit zero of word zero. JavaScript sees a `Uint32Array`. A 65-bit set needs nine payload bytes and three visible words. The compiler can reserve more bytes for SIMD alignment. Padding bits do not belong to the set.

## UTF-8 bytes

```veyra
buffer label: byte[32]

pub fn main() -> int {
    let end = writeText(label, 0, "Café")
    assert end == 5
    assert textAt(label, 0, "Café")
    assert label[0] == byteAt("C")
    return utf8len("Café")
}
```

`writeText` returns the offset just past the written bytes or −1 on failure. An out-of-range write leaves the destination unchanged. `textAt` returns a boolean. `byteAt` accepts a literal encoding to exactly one byte. String literals use double quotes and JSON escapes. `writeText` and `textAt` accept up to 4,096 encoded bytes per literal. `utf8len` computes the encoded length at compile time, including for longer strings.

For a variable-length label, declare a bounded [text collection](collections.md). For raw input, the host can use `TextEncoder.encodeInto` to populate a byte buffer and pass the byte count to Veyra. The compiler for the [TypeScript subset](typescript.md) uses this approach.

## What the footprint means

Run `veyra inspect example.vey --json` and find `footprint`.

| Key | Unit and interpretation |
| --- | --- |
| `payload` | Bytes required by array data before alignment and mask padding |
| `alignment` | Padding within the reserved array layout |
| `pages` | Initial number of 65,536-byte WebAssembly pages |
| `unused` | Bytes left at the end of the last page |
| `globals` | Logical byte widths of the scalar globals, separate from linear memory |

For a [growing collection](collections.md#grow-on-demand), `footprint` describes the initial layout. `growth.maximum` includes the maximum array payload and internal alignment. `growth.maximumPages` rounds it up for WebAssembly. Read `vm.exports.memory.buffer.byteLength` after a call to measure pages currently available to the instance. Those pages are different from the resident memory of the browser process.

A function using only scalar values can emit no linear memory. One byte of declared buffer storage still needs a Wasm page. Host objects, compiled machine code, stacks, snapshots and renderer allocations are additional costs.
