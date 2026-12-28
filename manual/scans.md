# Spot a traffic burst

A gateway counts requests over the last 16 ticks. How often does the count exceed 120? A per-tick chart shows spikes but cannot tell us how long the gateway stays over capacity.

Open [the traffic example](https://veyra-lang.github.io/veyra/lab/#traffic) and choose **Run**. With the default inputs, the result is **38 ticks**. The first chart shows the rolling count. Select **Arrivals each tick** to see two bursts in the input. **Requests above the limit** shows how far each window goes over the limit. These windows overlap. Summing that last graph would count some requests more than once.

## Change one thing

Run these pairs in **Arguments**. The second number fixes the traffic pattern. The busiest window contains 194 requests.

| Arguments | Ticks above the limit |
| --- | ---: |
| `120 731` | 38 |
| `150 731` | 23 |
| `192 731` | 4 |
| `224 731` | 0 |

Pin the default run before changing the limit to `150`. In **Requests above the limit**, choose **Threshold crossings**. Set **Value at least** to `1` and choose **Apply**. Fifteen windows used to exceed the limit and now fit. Raising the limit changed the excess in another 23 windows, which still exceed it. See [how to compare runs](views.md).

## Keep one total

Each tick contributes a new count. Starting at tick 16, one old count leaves. The example saves each answer in a buffer so you can inspect the graph. The following smaller program returns only the number of overloaded ticks.

```veyra
buffer hits: int[256]

pub fn overloaded(limit: int) -> int {
    var count = 0
    var over = 0
    for i in 0..hits.len {
        count += hits[i]
        if i >= 16 {
            count -= hits[i - 16]
        }
        over += int(count > limit)
    }
    return over
}

test "three busy windows" {
    for i in 0..hits.len {
        hits[i] = 3
    }
    hits[0] = 10
    assert overloaded(48) == 3
}
```

At tick 12 the count is 46. The next three counts are 49, 52 and 55. At tick 16 the first ten requests drop out, leaving 48. A count equal to the limit is allowed.

## How four ticks fit together

Suppose the previous count is 46. The next four changes are +3, +3, +3 and −7. Add each change to everything to its left. Those partial sums are 3, 6, 9 and 2. Add 46 to each one. The four results are 49, 52, 55 and 48. The next group starts from 48.

The WebAssembly compiler looks for this pattern in integer loops. It can calculate the four partial sums with two shifts and additions of a vector. It keeps the first 16 ticks separate so that the subtraction never reads a negative index. Each group uses the same wrapping integer arithmetic as the original program.

Download [traffic.vey](https://github.com/veyra-lang/labs/blob/main/examples/traffic.vey) and run these commands from a project with Veyra installed.

```sh
npx veyra test traffic.vey
npx veyra run traffic.vey main 120 731
npx veyra inspect traffic.vey
```

Look for `i32x4-prefix` on `measure`. This optimisation requires a fixed range split into whole groups of four, proven memory accesses and supported integer operations. A debug build, a program with an execution budget or a loop that writes to a neighbouring input keeps the ordered scalar implementation. A floating-point sum also stays in its original order, since regrouping the additions could change the result.

The [moving average benchmark](https://veyra-lang.github.io/veyra/benchmarks/#web-window) uses the same technique. Its timing covers a different program with 4,096 inputs and a 32-sample window. It excludes drawing the chart.
