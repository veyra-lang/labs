# Find a sensor delay

A rover crosses a rough road. One sensor records the front axle. A second sensor in the cabin sees a noisy copy of the same jolts a little later. Both sensors record 100 readings a second. Can you tell how much later the second sensor responds?

## Try to fool the detector

Start with the [sensor program](https://veyra-lang.github.io/veyra/lab/#offsets). The three arguments set the delay in ticks, the share of the original signal in percent, and the random seed. Each tick lasts 10 milliseconds. Keep the seed at 41 so only the delay and noise change.

| Arguments | Program returns | Interpretation |
| --- | ---: | --- |
| `0 100 41` | 0 | Both traces are identical. |
| `17 70 41` | 17 | The cabin is 170 ms behind. |
| `17 5 41` | 28 | The largest peak comes from the added noise. |
| `17 0 41` | 18 | No shared signal remains. A maximum still exists. |

The program only knows the two arrays when it searches. It multiplies each cabin reading by the axle reading a candidate number of ticks earlier, then adds the products. This unnormalised cross-correlation gives large positive scores when both traces move together. It favours delays with more overlapping observations. A constant bias or a repeated pattern can produce a misleading peak.

The model is deliberately simple. A physical suspension can change the shape of the signal. A successful match here says nothing about the delay on a real vehicle.

## Run the same code

The example generates two synthetic inputs to make each experiment repeatable. For your own data, fill `axle` and `cabin` with 1,024 readings each and call `align()` directly. The largest entry of `scores` wins. The strict comparison keeps the earlier delay in a tie.

```veyra
// offsets.vey
// Compare accelerometer readings before and after a telemetry delay.
rng terrain = 41
rng noise = 43

buffer axle: double[1024]
buffer cabin: double[1024]
buffer scores: double[64]

view "Match at each delay" = bars(scores)
view "Front axle" = plot(axle)
view "Cabin sensor" = plot(cabin)

pub fn align() -> int {
    for lag in 0..scores.len {
        var sum = 0.0f64
        for i in lag..cabin.len {
            sum += cabin[i] * axle[i - lag]
        }
        scores[lag] = sum
    }

    var best = 0
    for lag in 1..scores.len {
        if scores[lag] > scores[best] {
            best = lag
        }
    }
    return best
}

pub fn main(delay: int = 17, signal: int = 70, seed: int = 41) -> int {
    terrain.seed(seed)
    noise.seed(seed ^ 73581)
    let gap = clamp(delay, 0, scores.len - 1)
    let weight = double(clamp(signal, 0, 100)) / 100.0f64

    for i in 0..axle.len {
        axle[i] = double(terrain.signed())
        let delayed = i < gap ? 0.0f64 : axle[i - gap]
        cabin[i] = weight * delayed + (1.0f64 - weight) * double(noise.signed())
    }
    return align()
}

test "recover a delayed signal" {
    assert main() == 17
    assert main(0, 100) == 0
    assert main(63, 100) == 63
}

test "a tie chooses the earliest delay" {
    for i in 0..axle.len {
        axle[i] = 0.0f64
    }
    assert align() == 0
}
```

Save the source as `offsets.vey`. Run the tests, print the result for a weak signal, then build a native executable that takes the same arguments.

```sh
npx veyra test offsets.vey
npx veyra run offsets.vey main 17 5 41
npx veyra build offsets.vey --native -o rover
./rover 17 5 41
```

## Why group the delays?

Adding the products in a different order can change a floating-point result. Here Veyra groups independent delays. Each delay keeps its own sum and sees the products in the same order as the source.

For delays 0 and 1, the first sum starts with `cabin[0] * axle[0]`. The second sum is still zero. From tick 1 onward both sums use the same cabin reading.

| Tick | Delay 0 adds | Delay 1 adds |
| ---: | --- | --- |
| 0 | `cabin[0] * axle[0]` | No reading yet |
| 1 | `cabin[1] * axle[1]` | `cabin[1] * axle[0]` |
| 2 | `cabin[2] * axle[2]` | `cabin[2] * axle[1]` |

The default compiler recognises the fixed bounds and proves that neither input can change while those sums are in progress. For this example it handles eight delays in four pairs. Look for `f64x2-offsets` on `align` in `npx veyra inspect offsets.vey`. The same analysis works for a fixed [sliding template](https://veyra-lang.github.io/veyra/benchmarks/#web-matched). A [matrix times a vector](https://veyra-lang.github.io/veyra/benchmarks/#web-matvec) can keep separate sums for several non-adjacent rows instead.

Writing into either input, introducing a call with effects or leaving a loop early can make grouping unsafe. The compiler keeps the ordinary loop in these cases. Debugging and execution budgets also require individual steps. The playground uses a budget for edited code. The comparison embedded in this chapter runs two fixed release builds of the printed program.

## Read the timings

One measured call to `align` scans 64 delays. That is 63,520 products and 63 comparisons to choose the largest sum. The two versions use the same inputs. A worker checks the predicted delay and every byte of the three buffers before and after timing. It warms up each build, chooses one batch size for both, then alternates which one runs first over 16 batches per build. Each displayed time is the median per call.

The measurement excludes input generation, compilation, file loading and drawing. The browser's timer resolution, power mode and other running tabs can affect the measurements. The exported JSON includes the exact inputs, scores, build sizes and all timed batches. The [120-task comparison](https://veyra-lang.github.io/veyra/benchmarks/#web-autocorr) measures a different workload with 32 delays and one array as both inputs.
