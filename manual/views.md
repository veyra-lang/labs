# Plot program output

In [the landing-zone example](https://veyra-lang.github.io/veyra/lab/#radar), press **Run**. A small network learns which points fall inside a ring. The first chart shows where the network would land. On wide screens, move across the map to inspect the predictions along a row and a column. Open the chart menu and select **Error after each lesson**. You can now see whether improving the average error also closed the gap in the middle of the ring.

Each chart reads data left by your program. You choose the values to keep and when to write them. The viewer can display the result without repeating training.

## Start with one buffer

Save this program as `pulse.vey`. It measures the height of a bobbing float as the water settles. Each step corresponds to one sample.

```veyra
buffer height: real[240]

view "Height above water" = plot(height)

pub fn main() -> real {
    for i in 0..height.len {
        let t = real(i) / 30.0
        height[i] = sin(4.0 * t) * exp(-0.45 * t)
    }
    return height[239]
}
```

Press **Run main()** here or use the command line.

```sh
npx veyra view pulse.vey -o pulse.html
npx veyra view pulse.vey --json
```

Open `pulse.html` in a browser. Move the pointer across the curve, tap it or move the slider with the arrow keys. **Play** moves a marker over the recorded samples. The program has already finished. **Save CSV** downloads every sample included in the chart. **Save PNG** keeps the current marker in the image.

A report contains a copy of the plotted data. Check it before sharing. It has no remote dependencies. The CLI writes `pulse.views.html` by default. With `--json` alone it prints the report instead.

## Choose a shape

| Declaration | What to provide | How to read it |
| --- | --- | --- |
| `view "Error" = plot(loss)` | One numeric buffer | Index along the horizontal axis and value on the vertical axis |
| `view "Bins" = bars(totals)` | One buffer | Columns above and below zero |
| `view "Route" = path(boat.x, boat.y)` | Two columns of equal length | A connected path with one scale for both axes |
| `view "Stars" = scatter(pos.x, pos.y)` | Two columns of equal length | A separate point for each coordinate pair |
| `view "Depth" = heatmap(z, W, H)` | One buffer with `W * H` values | Colour by value. Row zero is at the top. X varies first |

Use a fixed buffer, a tensor, a field column or a supported data channel. Networks expose `input`, `output`, `target`, `weights`, `bias` and `grad`. Use `bytes` on a packet, `cells` on a world or volume, and `density` on a volume. A 3D grid becomes a 2D chart when you choose how to arrange its slices. Only the complete buffer can be plotted directly. To view one slice, copy it into a smaller buffer in your program.

Give each chart a unique title on one line. A module can declare 32 views. An unknown buffer, mismatched coordinates or incorrect heatmap dimensions produce a compile error. An identifier called `view` inside a function still works.

## Inspect one movement two ways

Save this as `orbit.vey`. Both charts read the same storage. A change to the second frequency affects the shape of the path, while the horizontal position is unchanged.

```veyra
field point[361] { x: real, y: real }

view "Figure of eight" = path(point.x, point.y)
view "Horizontal position" = plot(point.x)

pub fn main(second: real = 2.0) -> int {
    for i in 0..361 {
        let t = real(i) * 1deg
        point[i].x = sin(t)
        point[i].y = sin(second * t)
    }
    return 361
}
```

```sh
npx veyra view orbit.vey main 3 -o triple.html
```

## Find the first change

Open [Spot a traffic burst](https://veyra-lang.github.io/veyra/lab/#traffic) and run it with the default arguments. Choose **Pin run** under the chart. Set **Arguments** to `150 731` and press **Run** again.

Two charts match. The input requests are identical, and the sum over each window is identical. In **Requests above the limit**, 38 of the 256 values changed. Choose **First change** to land on index 57. Choose **Largest change** to jump to index 61. This window contains 156 requests. The excess fell from 36 to 6.

Choose **Both runs** for separate traces on one scale. **Difference** subtracts the pinned value from the current value at each index. Choose **Previous** or **Next change** to skip equal samples. For paths and scatter plots, a change in either coordinate counts once. The largest change is the largest absolute difference in a single coordinate.

The browser keeps one pinned set of charts in memory. Edit code or arguments and run as often as you like. **Unpin**, switching examples or closing the tab releases the reference. **Save report** includes both sets of measurements and reopens the chart, display mode and index you selected. A comparison CSV contains the current values, pinned values and signed differences. An empty field marks a gap or a difference too large for a finite double.

## Did the decision change?

Return to [the landing-zone example](https://veyra-lang.github.io/veyra/lab/#radar). Run with seed `42`, pin it, then use `67`. Only the initial weights change. Both runs train on the same sequence of points.

All 6,400 predicted scores changed on the recorded run. The pilot treats a score of at least 0.5 as a landing site. Choose **Threshold crossings** and leave **Value at least** set to `0.5`. Now 583 points turn into landing sites and 191 stop being landing sites. The remaining 5,626 points keep their original decision. The chart says which decisions changed. To decide which model performed better, compare the number of correct predictions against the known labels.

Enter a different cutoff and choose **Apply**. The first, previous and next controls now visit only samples that switched sides. The CSV adds the threshold and a direction of `1` for up, `-1` for down or `0` for the same side. A missing value on either side leaves the direction blank. This mode works on a plot, bars or heatmap.

### Compare from a terminal

From a repository checkout, save the first measurement as JSON. The next command uses it to write an offline comparison. Add `--json` to that command to read the counts in `comparison.views`.

```sh
npx veyra view examples/radar.vey main 42 --json > before.json
npx veyra view examples/radar.vey main 67 --against before.json --threshold 0.5 -o landing.html
```

The viewer pairs charts by title. The chart type, channel names and order, source length, grid shape and original indices must match. A reordered chart still works. A changed grid is marked as incompatible. A new or missing title appears separately. The CLI accepts a regular JSON file up to 32 MiB.

A numeric comparison uses exact equality. Positive and negative zero compare equal. A new gap counts as a change. Two gaps give no evidence about the original values and are reported separately. The charts only compare recorded samples. Use the same `--points` limit in both runs and check the sample count before interpreting a match.

## Keep the cost out of a frame

The compiler resolves channel names and writes a description into the module metadata. Removing the declarations gives the same stripped executable code. A chart adds no WebAssembly memory pages. The buffers you explicitly allocate for history do count towards the program's memory. The float example stores 240 values of four bytes each.

Drawing, sampling, canvas memory and exports belong to the host. A snapshot holds at most 65,536 positions by default, divided evenly between the declared charts. Use `--points 4096` for a smaller report. The accepted range is 128 through 262,144. A large array is sampled at regular intervals, so an isolated spike can disappear. Inspect the displayed sample count before drawing conclusions. Non-finite values appear as gaps.

## Use the same viewer in an app

Here `source` is the text of the first program. Pass a dedicated element to the viewer. Call the returned cleanup function when removing it.

```js
import { load } from '@veyra-lang/veyra'
import { captureViews, mountViews, viewsHTML } from '@veyra-lang/veyra/views'

const vm = load(source)
vm.call('main')

const report = captureViews(vm, { maxPoints: 8192 })
const dispose = mountViews(document.querySelector('#plot'), report)
const offlinePage = await viewsHTML(report)
```

A snapshot never reads a live buffer again. Call `captureViews` after the next computation for a new snapshot. The `viewsHTML` helper uses the browser's Web Crypto API to bind the script to the document. Use HTTPS or localhost.

Use `readViews(JSON.parse(text))` on a saved JSON report to check its structure and keep only chart data. Use `compareViews(before, after, { threshold: 0.5 })` for a summary. For a live chart pass `{ baseline: before }` as the third argument to `mountViews`. The same option goes in the second argument to `viewsHTML`. All three functions are exported by `@veyra-lang/veyra/views`.

A view answers a question about the current buffers. To see the sequence of statements, variable changes, training steps and failures leading to those values, [record a timeline](trace.md).
