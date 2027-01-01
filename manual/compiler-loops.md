# Write loops the compiler can speed up

Start with the order your program needs. Make the range and the buffers clear. The full Veyra compiler checks whether it can do less work without changing a result or hiding a failure. You can try each example below as a separate file.

Save the first listing as `red.vey`. The first command checks the examples in the file. The second calls `redTotal` with two arguments.

```sh
npx veyra test red.vey
npx veyra run red.vey redTotal 1 6
```

You should see `30`. The [same compiler](compilation.md) emits WebAssembly and C11. The two targets have different optimisations. Compare their reports with `veyra inspect`.

## Add one channel from several pixels

An RGB image stores red, green and blue values together. The red values occupy slots 0, 3, 6 and so on. There is no need to copy them into another buffer.

```veyra
buffer rgb: int[48]

pub fn redTotal(begin: int, end: int) -> int {
    for pixel in 0..16 {
        rgb[pixel * 3] = 2 * pixel
    }
    let first = clamp(begin, 0, 16)
    let stop = clamp(end, 0, 16)
    var total = 0
    for pixel in first..stop {
        total += rgb[pixel * 3]
    }
    return total
}

test "five red samples" {
    assert redTotal(1, 6) == 30
}

test "an empty range" {
    assert redTotal(6, 1) == 0
}
```

The upper end is excluded. From pixel 1 through pixel 5 the sum is 2 + 4 + 6 + 8 + 10. The compiler can gather the first four values into one vector and handle the last value separately. It first proves the positions fit in the buffer. With a fixed range the native compiler can also choose the processor's own instructions for interleaved data.

A minimum can use a different finish. To find the minimum of five samples, a native build can compare the first four and the last four. Seeing the middle three twice leaves the minimum unchanged. A sum must count each value exactly once.

## Keep neighbours in order

Each cell below passes one unit of energy to each neighbour when it has more than three units. Try changing the first active cell from five to three.

```veyra
buffer energy: int[18]

pub fn carry(start: int) -> int {
    for i in 0..18 {
        energy[i] = 3
    }
    energy[1] = start
    for i in 1..17 {
        if energy[i] > 3 {
            energy[i] -= 2
            energy[i - 1] += 1
            energy[i + 1] += 1
        }
    }
    return energy[17]
}

test "a transfer reaches the last cell" {
    assert carry(5) == 4
}

test "nothing moves" {
    assert carry(3) == 3
}
```

The first transfer raises cell 2 to four. It now has enough energy to pass a unit to cell 3. Updating all cells from a copy of the starting state would lose that chain.

A WebAssembly build can calculate the first addresses once, then advance them together. It can group two steps under one loop test while still doing all the reads and writes in order. A fixed address alone does not make the **value** constant. The compiler reuses a stored value across steps only when it can rule out a change.

## Add independent columns

Four meters report power every half hour. A reading of 4 for half an hour contributes 2 units of energy. Twelve readings contribute 24 units.

```veyra
buffer watts: double[48]
buffer hours: double[12]
buffer totals: double[4]

pub fn meter(column: int) -> int {
    for i in 0..48 {
        watts[i] = double(i % 4 + 1)
    }
    for i in 0..12 {
        hours[i] = 0.5f64
    }
    for i in 0..4 {
        totals[i] = 0.0f64
    }
    for row in 0..12 {
        for k in 0..4 {
            totals[k] += watts[row * 4 + k] * hours[row]
        }
    }
    return int(totals[clamp(column, 0, 3)])
}

test "first meter" {
    assert meter(0) == 6
}

test "last meter" {
    assert meter(3) == 24
}
```

WebAssembly can keep two `double` totals or four `real` totals in one vector. Each meter still receives its readings in order. The multiplication and addition keep their separate rounding steps. Changing that order could change the last digits.

This works for small groups of independent columns. A read of another column's running total, a function call, a possible failure or an incomplete vector can require a different loop.

## Compare adjacent readings

Readings 0 and 1 form the first pair. Readings 1 and 2 form the second. When the data stays unchanged, a WebAssembly build can remember the second reading for the next pair.

```veyra
buffer track: real[33]

pub fn smoothPairs(third: int) -> int {
    track[2] = real(third)
    var hits = 0
    for i in 0..32 {
        let change = track[i + 1] - track[i]
        if change > -2.0 && change < 2.0 {
            hits += 1
        }
    }
    return hits
}

test "all pairs pass" {
    assert smoothPairs(1) == 32
}

test "the boundary is excluded" {
    assert smoothPairs(2) == 30
}
```

The two limits are equally far from zero. The test can use `abs(change) < 2.0`. Mixing a strict limit on one side with an inclusive limit on the other would change the answer at a boundary. A missing or invalid read must still fail at the same point.

## Keep a counter above a floor

A token machine adds two tokens on event 0 and spends one on event 1. Spending from an empty machine leaves it empty. Event 2 does nothing.

```veyra
buffer events: int[16]

pub fn tokens(offset: int) -> int {
    for i in 0..16 {
        events[i] = (i + clamp(offset, 0, 2)) % 3
    }
    var available = 0
    for i in 0..16 {
        let event = events[i]
        if event == 0 {
            available += 2
        } else if event == 1 {
            available = max(0, available - 1)
        }
    }
    return available
}

test "five complete cycles and one deposit" {
    assert tokens(0) == 7
}

test "the first spend finds no tokens" {
    assert tokens(1) == 5
}
```

The full native compiler can choose a change of +2, −1 or 0, add it once and apply the floor. Even sixteen deposits fit in an `int`. The same shortcut would be wrong if the counter could wrap from a large positive value to a negative one. A call or an unsafe read in the second condition also prevents this change. Skipping a condition can be part of the program's meaning.

## Read a running total inside its loop

[Spot a traffic burst](scans.md) adds four changes together while preserving the value of the count at each tick. The exercise includes a graph and a test at the exact tick where the first reading leaves the window.

## Sum a regular sequence

A game awards 3 points for the first lap, 5 for the next and 7 for the third. The reward rises by 2 each time.

```veyra
pub fn lapScore(laps: int) -> int {
    var award = 3
    var score = 0
    for i in 0..laps {
        score += award
        award += 2
    }
    return score
}

test "three laps" {
    assert lapScore(3) == 15
}

test "no laps" {
    assert lapScore(-1) == 0
}
```

For this two-statement pattern, WebAssembly can compute the sum and the final award directly. It still uses wrapping 32-bit integers. Reversing the statements makes the first award 5. Recording each lap in a buffer requires keeping those writes.

## Convert a measurement to an integer

```veyra
pub fn pixels(distance: double) -> int {
    if distance != distance {
        return 0
    }
    return int(clamp(distance, -2147483648.0f64, 2147483647.0f64))
}

test "discard the fractional part" {
    assert pixels(-2.75f64) == -2
}

test "keep the upper limit" {
    assert pixels(2147483648.0f64) == 2147483647
}
```

Integer conversion truncates toward zero. A checked conversion stops with V3009 for NaN, infinity or an out-of-range result. This function chooses explicit bounds before conversion and maps NaN to zero. A plain release build already uses saturating conversion, including zero for NaN.

## Keep the state after a partial update

Suppose an image has 256 brightness bins and you add one to a bin for every pixel. Two pixels with the same brightness must both contribute. When the input contains an invalid bin, the earlier pixels must still count. A native build can check several indices together. It updates them in order only when the check succeeds. Otherwise it starts the original checked loop at the beginning of that group. The first bad index stops the update at exactly the same point.

A loop that writes 260 consecutive cells into a buffer of 256 writes the first 256 and then reports an error. The built-in `fill` checks its complete range before any store. When a loop only fills consecutive cells with one integer, the compiler can calculate that boundary once.

For a [rolling request count](scans.md), a native build can add four changes at once and still expose the individual totals in order. It treats the start of the window separately, before any old sample is available to subtract. An overlapping write to a neighboring input, a call with side effects or an unproved address keeps the ordinary loop. The [loop audit](https://github.com/veyra-lang/labs/blob/main/bench/compile/README.md#recheck-loop-transformations) checks these cases across compilation modes.

## Count complete and unfinished runs

The text `AA|BBB` contains one complete field and one unfinished field. A parser looking for the longest **complete** field should report two characters. A live editor measuring the widest field should report three.

The native compiler can compare 32 integer or byte samples at a time and mark each separator with one bit. It carries the unfinished length into the next group. If your program records a maximum only on separators, it waits until a separator arrives to count that last field. If it records a maximum after each new character, the open field contributes immediately. A separate form counts runs that split at an upper limit, as happens when a file format stores the length in one byte.

## Combine pairs and count neighbours

Some text files mark a new line with two character codes, 13 followed by 10. Others use only 10. Suppose a loop maps 13 to 10, skips a following 10 and adds the resulting codes. The sequence `65, 13, 10, 66` contributes `65 + 10 + 66 = 141`. A 13 at the end of one group can still match a 10 at the start of the next. The native compiler carries the previous match forward and leaves a short tail for the ordinary loop. The two input codes must differ, so a skipped code cannot also start the next pair.

A voxel editor can count the exposed sides of each solid block by checking its neighbours. Inside a chunk, every neighbour is available. The compiler can test four blocks together and add the counts of the active blocks. At the edges a missing neighbour may lie outside storage. The compiler keeps the original conditions and reads there, including any error the original loop would report.

Image filters often subtract equally weighted readings. For wrapping integers, `3 * right - 3 * left` gives the same bits as `3 * (right - left)`. A balanced filter can multiply each difference once. Floating-point multiplication has separate rounding rules, so this rewrite only applies to integer rows.

## Keep the right running total

Imagine two rows of sensor readings. The previous row already has running totals of `10, 20, 30`. The current row contains `2, 5, 1`. Its own running totals are `2, 7, 8`. Adding the row above gives `12, 27, 38` for the output. The next group must start with 8. Starting with 38 would add older readings twice.

The native compiler checks the complete span before grouping consecutive reads and writes. A previous row must be at least four cells behind the current one. If the span does not fit, the compiler runs the original checked loop from the beginning, preserving the writes before any failure.

A job queue may instead increase a clock only when a job still needs work. The native compiler can ask Clang to prepare several groups of decisions together. Each clock update still uses the previous total.

For a calendar, a booking adds one at its start and subtracts one at its end. If four bookings end in the same slot, the compiler can subtract four in a single update. It verifies all eight positions before combining anything. If a check fails it replays the group in the original order, stopping at the first invalid position.

## Check what happened

In a JavaScript project with the Veyra package installed, save this as `inspect.mjs`. Run `node inspect.mjs red.vey`.

```js
import { readFileSync } from 'node:fs'
import { compile } from '@veyra-lang/veyra'
import { compileC } from '@veyra-lang/veyra/native'

const source = readFileSync(process.argv[2], 'utf8')
const result = compile(source)
console.table(result.manifest.optimizations)
console.table(compileC(source, { library: true }).manifest.optimizations)
```

Look for `i32x4-reduction` in the first example. It means four integer values can contribute to one result. With a starting position selected at run time, `i32x4-inputs` can also appear. The compiler calculates fixed factors and starting addresses before the first full group. `address-streams` means the loop advances previously calculated addresses. `f64x2-accumulate` and `f32x4-accumulate` indicate independent columns. `clipped-counter` describes the token example in the native build. `integer-series` describes the lap example in WebAssembly. The list depends on the program, compiler version, target and options.

In a native build, these additional entries have the following meanings.

| Entry | What the compiler established |
| --- | --- |
| `i32x4-prefix` | Four consecutive totals can be computed without losing their order. |
| `i32x4-prefix-unroll` | Clang can prepare several groups of conditional updates while the clock advances in order. |
| `i32x4-displaced-prefix` | A checked row can carry its own running sum and optionally add a previous row to the output. |
| `i32x4-pair-sum` | A pair of different input codes can contribute a single replacement, including across groups. |
| `i32x4-guard-counts` | Several conditions can contribute to one count where all neighbouring reads fit. |
| `i32x4-differences` | A balanced integer filter can multiply an input difference once. |
| `paired-indices` | Repeated positions in two streams of additions and subtractions can share an update after all checks pass. |
| `i32x4-clipped-prefix` | A counter has a floor or ceiling. The optimized loop checks for possible overflow before grouping changes. |
| `i32x4-streak` | The loop measures either complete or continuing runs of matching samples. |
| `i32x4-capped-runs` | A change of sample or a maximum length starts a new group. |
| `checked-prefix-fill` | The loop fills the valid part of a buffer before reporting any excess. |
| `grouped-indices` | A group of indirect updates shares one check. A failure resumes at the first update in that group. |
| `argmin-index`, `argmax-index` | A strict comparison keeps the current index on a tie. |
| `index-set` | A fully initialized table stores only valid indices and copies of them. |

Measure the complete operation on your target device. Debugging and execution budgets preserve individual steps. The [size option](cli.md) limits code expansion. A shorter build, a smaller file and a faster running program are separate measurements.
