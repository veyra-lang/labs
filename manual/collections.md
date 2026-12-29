# Lists, rings and UTF-8 text

A buffer has a fixed length. A collection starts empty. Put a size between the brackets for fixed storage. Leave them empty to request memory as the program needs it.

Pick the behaviour you need when storage fills.

| Declaration | What it stores | Full behaviour |
| --- | --- | --- |
| `list hits: int[32]` | Up to 32 integers | `push` stops. `tryPush` returns false. |
| `ring history: real[120]` | The latest 120 readings | `push` replaces the oldest reading. `tryPush` refuses to overwrite. |
| `text caption[96]` | Up to 96 UTF-8 bytes | `append` stops. `tryAppend` returns false. |
| `list hits: int[] limit 4096` | Up to 4,096 integers | Starts with no data allocation. Grows when needed. |
| `text caption[]` | Up to 65,536 encoded bytes by default | A write may request more space. |

## Keep the last three scores

Try [the scoreboard](https://veyra-lang.github.io/veyra/lab/#collections) or save this version as `scores.vey`.

```veyra
ring recent: int[3]

list leaders: int[3]

text caption[48]

pub fn score(points: int) {
    recent.push(points)
    if points >= 50 {
        leaders.tryPush(points)
    }
}

pub fn main() -> int {
    recent.clear()
    leaders.clear()
    score(14)
    score(88)
    score(79)
    score(22)

    var sum = 0
    for value in recent {
        sum += value
    }
    caption.set("Top scores · ")
    for i, value in leaders {
        if i > 0 {
            caption.append(", ")
        }
        caption.appendInt(value)
    }
    return sum
}

test "oldest score leaves the window" {
    assert main() == 189
    assert recent.first() == 88
    assert recent.last() == 22
    assert caption.equals("Top scores · 88, 79")
}
```

```sh
npx veyra test scores.vey --both --coverage
npx veyra run scores.vey
npx veyra build scores.vey --native -o scores
./scores
```

Both runs print `189`. The scores use 24 payload bytes and the caption reserves 48. Alignment, scalar counters, WebAssembly pages and host memory are separate. See [memory accounting](storage.md).

## Indexing and changes

Lists and rings store one scalar type. Index zero is the first live item. A ring translates this position to the correct physical slot after wrapping. Negative indices and indices greater than or equal to `.len` fail. A list of capacity eight with one value has just one valid index.

| Operation | Behaviour |
| --- | --- |
| `.len`, `.capacity` | Live items and reserved slots. On a growable list, `.limit` gives the ceiling. |
| `.empty`, `.full` | Boolean tests |
| `.push(value)` | Append a value, following the full behaviour above |
| `.tryPush(value)` | Append only when there is space. Return a boolean. |
| `[i]`, `[i] = value` | Read or replace a live item |
| `.get(i, fallback)` | Read a live item or return the supplied default. Both arguments are evaluated. |
| `.first()`, `.last()` | Read an endpoint |
| `.pop()` | Remove and return the final item |
| `.shift()` | Remove and return the first item of a ring |
| `.clear()` | Forget all items. This does not erase the underlying bytes. |

Read or remove an endpoint only when the collection is nonempty. The iteration range uses the length at loop entry. The value in a loop binding is a copy. Use an indexed write to change the stored value. For predictable iteration, leave changes to length or ring order until after the loop.

```veyra
list pending: real[2]

pub fn main() -> real {
    pending.clear()
    pending.push(3.0)
    pending.push(7.5)
    for i, price in pending {
        pending[i] = price * 2.0
    }
    return pending.pop()
}

test "update live positions" {
    assert main() == 15.0
    assert pending.get(1, -1.0) == -1.0
    assert pending[0] == 6.0
}
```

## Fit complete sequences of bytes

A `text` collection counts bytes. `codepoints()` counts Unicode code points. A displayed symbol may consist of several code points. No locale conversion or normalisation takes place. Indexed reads and loop items are bytes. Direct assignment to a text byte is rejected.

```veyra
text city[6]
text suffix[2]

test "one complete name" {
    city.set("Café")
    suffix.set("é")
    assert city.len == 5
    assert city.codepoints() == 4
    assert city.startsWith("Ca")
    assert city.endsWith(suffix)
    assert !city.tryAppend(suffix)
    assert city.equals("Café")
    assert city.tryAppend("!")
    assert city.full
}
```

`set` replaces the contents. `append` adds a literal or another text collection. `appendInt` writes a signed integer in decimal, including the minimum 32-bit value. Use `trySet`, `tryAppend` or `tryAppendInt` to return false and leave the previous text intact on overflow. String literals for these operations can contain up to 4,096 encoded bytes. The collection itself can be larger.

## Read the result in JavaScript

Save as `read.mjs` beside `scores.vey`. Run `node read.mjs`.

```js
import { readFileSync } from 'node:fs'
import { collection, load } from '@veyra-lang/veyra'

const vm = load(readFileSync('scores.vey', 'utf8'))
const recent = collection(vm, 'recent')
const out = new Int32Array(recent.capacity)
vm.call('main')

console.log(recent.copyTo(out)) // 3
console.log([...out]) // [88, 79, 22]
console.log(collection(vm, 'caption').string()) // Top scores · 88, 79
```

`collection(vm, name)` creates a view of one instance. Its `length` follows subsequent edits. `at(-1)` reads the last item in the JavaScript API. Missing positions return `undefined`. Pass a separate typed array of the matching storage type to `copyTo`. It returns the number of items copied. A boolean uses `Int32Array`. A text copy uses `Uint8Array`.

A host may call `replace(string)` on a text view. Encoding or decoding on the JavaScript side can allocate memory. In a TypeScript project importing `scores.vey`, the same view is available as `scores.$collections.caption`. Do not edit the private backing arrays or counters. Changing a collection capacity requires creating a fresh instance rather than a live replacement.

## Diagnose an overflow

Change `text caption[48]` in the first example to `text caption[8]`. Run `npx veyra debug scores.vey main`. The diagnostic reports `V3005` at the first assignment to the label. An unstripped WebAssembly module exposes the location through `vm.call`. Calling the raw WebAssembly export directly gives the engine's own trap. In the native library, check status 6 and read `vy_error_line` and `vy_error_column`.

## Grow on demand

[Watch pages appear](https://veyra-lang.github.io/veyra/benchmarks/memory.html) as you add readings in a browser. Try a batch of 20,000, empty both collections and create a fresh instance.

Consider a sensor that may send ten readings or twenty thousand. Start with empty brackets and set a ceiling. The ceiling applies to items for a list and UTF-8 bytes for text.

```veyra
list readings: int[] limit 100_000

text report[] limit 256

pub fn main(n: int = 20_000) -> int {
    readings.clear()
    report.set("Samples ")
    for i in 0..n {
        if !readings.tryPush(i) {
            break
        }
    }
    report.appendInt(readings.len)
    return readings.get(readings.len - 1, -1)
}
```

[Run it](https://veyra-lang.github.io/veyra/lab/#grow) and compare **At startup**, **After this run** and **Page ceiling**. This program starts with zero WebAssembly memory pages. The state globals, code and host still occupy memory. The default call writes `Samples 20000` and returns 19,999. Try zero, then 120,000. The last call accepts 100,000 readings before `tryPush` returns false.

| Expression | Meaning |
| --- | --- |
| `readings.len` | Number of live elements |
| `readings.capacity` | Space already reserved for this collection |
| `readings.limit` | Highest allowed length |
| `readings.reserve(n)` | Request room for at least `n` items. Return false on failure. |
| `readings.full` | True at the limit. The current allocation may still grow before that point. |

Without an explicit limit the ceiling is 65,536 elements or bytes. The first successful growth reserves up to eight slots, or more for a larger request. Later growth doubles the capacity, respecting the request and ceiling. `clear` sets the length to zero and keeps the allocation for reuse. A ring always requires a fixed size.

If an operation can fail, test its result. The ordinary `push` and `append` operations stop with `V3005` on a failed allocation or exhausted limit. Their `try` forms return false. A failed request preserves existing values and the logical length. An interrupted operation can keep reserved space. Budget exhaustion still stops the call.

## Keep growth away from a frame

Reserve storage while loading a level. The following program does not allocate per frame after `prepare` succeeds.

```veyra
list events: int[] limit 4096

pub fn prepare() -> bool = events.reserve(256)

pub fn frame(n: int) -> int {
    events.clear()
    for i in 0..clamp(n, 0, 256) {
        events.push(i)
    }
    return events.len
}

test "no growth after setup" {
    assert prepare()
    let before = events.capacity
    assert frame(320) == 256
    assert events.capacity == before
}
```

The WebAssembly backend packs growing regions after fixed storage. Expanding one collection can move the following regions. The engine requests extra 64 KiB pages only if the existing pages are insufficient. During growth it can copy values in neighbouring collections. Growing an early collection repeatedly may therefore cost more than growing one near the end. Use `reserve` before a large import.

A native state uses a separate allocation per growing collection. `vy_reset` and `vy_free` release those allocations. A successful resize can invalidate a previously borrowed pointer. Call `vy_buffer` again after changing capacity. On the web, retrieve typed arrays from `vm.arrays` after any operation that can grow storage. The host adapters reacquire their internal views on demand.

The debugger, hot replacement and rewind can copy state. A timeline charges a growing frame for the live storage extent and the recorded globals. Inspect `history.width` for the current byte cost and `history.effectiveCapacity` for the number of such snapshots that fit. `history.bytes` totals the frames already saved, even when their sizes differ. A frame larger than its budget is rejected without evicting earlier frames. Rewinding restores contents and logical capacities. WebAssembly does not shrink the instance's page count on rewind. Recreate an instance to release retained pages.
