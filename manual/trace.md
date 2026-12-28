# Trace a running program

Open [the broken walk](https://veyra-lang.github.io/veyra/lab/#debug/trace). Eight squares hold distances 1 through 8. The program tried to write a ninth value. The final snapshot shows `i = 8`, `step = 9` and `total = 36`. The failed write changed neither the buffer nor the sum.

Select **Previous**, then use the event filter to show only visits to the line `distance[i] = step`. Select a square to plot its value. **Compare** pins the current snapshot. Move the slider to see which cells changed since that moment. Return to the editor, change **Arguments** to `8` and press **Trace**. The call now returns 36. To support longer walks, change the storage or decide how the function should handle input beyond its range.

## Record from a terminal

Save this program as `walk.vey`.

```veyra
buffer distance: int[8]

state total = 0

pub fn walk(count: int = 5) -> int {
    for i in 0..count {
        let step = i + 1
        distance[i] = step
        total += step
    }
    return total
}

test "three steps" {
    assert walk(3) == 6
    assert distance[2] == 3
}
```

```sh
npx veyra trace walk.vey walk 9 -o failed.html
npx veyra trace walk.vey walk 8 -o fixed.html
npx veyra trace walk.vey --test "three steps" --json > test.json
```

The first command exits with status 1 and still writes the report. Open either HTML file in a browser. The report works offline and contains the recorded values. Playing it back does not execute the program. **Save JSON** extracts those same snapshots. A compiler error stops recording before it can produce a timeline.

## See a model learn

[Record the XOR example](https://veyra-lang.github.io/veyra/lab/#xor/trace). The first two circles represent the two inputs. The last circle represents the prediction. The middle layer has eight units. An orange connection has a negative weight, a green one a positive weight. A selected connection appears in cream.

1. Choose **Training steps**. **Loss** shows the error on each sampled example. The example changes on every update. The vertical scale switches to logarithmic when all losses are positive and their ratio exceeds 200.
2. Select a connection or choose a layer and two units from the list. The plot follows that weight. A larger line width indicates a larger magnitude.
3. Choose **Compare** on an early update, then move toward the end. Read the selected weight, its previous value and the gradient.
4. Switch to **All events** to inspect what happened after training. The return value is the largest error across the four inputs after packing. It differs from the training loss.

A training snapshot records the output, loss and gradient of the forward and backward passes. The weights and biases already include the resulting update. The diagram shows up to eight layers after the input and eight units per layer. Gradient and weight arrays are ordered by output unit.

## Follow other kinds of data

| Example | What to look for |
| --- | --- |
| [Read a packet](https://veyra-lang.github.io/veyra/lab/#packet/trace) | Packing writes bytes. Decoding validates the size and header before committing fields. The first six bytes belong to the header. |
| [Carve an arch](https://veyra-lang.github.io/veyra/lab/#arch/trace) | The diagram samples a vertical slice through the centre of the field. The solid count covers the whole volume. A mesh step extracts one chunk. |
| [Grow a list](https://veyra-lang.github.io/veyra/lab/#grow/trace) | Watch length, reserved capacity and total linear memory. The memory plot changes in pages of 65,536 bytes. |
| [Compute a factorial](https://veyra-lang.github.io/veyra/lab/#factorial/trace) | Plot the digit count. Long integers show their first and last 64 characters. Use `veyra run factorial.vey --show product` for every digit. |
| [Inspect attention](https://veyra-lang.github.io/veyra/lab/#attention/trace) | Select `out`. The last query can read all three inputs. Change the inputs and compare the last two rows. |

## Add a recording to your own tools

```js
import { recordTrace, mountTrace, traceHTML } from '@veyra-lang/veyra/trace'

const report = recordTrace(source, {
  entry: 'walk',
  args: [9],
  frames: 180,
  traceBytes: 2 * 1024 * 1024,
})

const dispose = mountTrace(document.querySelector('article'), report, {
  onSelect: frame => console.log(frame.where?.line, frame.locals),
  save: traceHTML,
})

// When the view is removed
dispose()
```

`recordTrace` is synchronous. Run it in a worker for source supplied by a visitor. The playground terminates a job after five seconds. `traceHTML` needs Web Crypto for its inline script integrity policy. The generated viewer needs no outside resources.

## Limits and meaning

A **Before** snapshot shows the state just before its highlighted statement. A store becomes visible in the following snapshot. The final snapshot shows the return or the fault. The horizontal position in the plot is an event number, independent of wall time. Points in a filtered view can be separated by thousands of events. Each slider position corresponds to one stored snapshot.

The recorder executes a scalar debug build twice in fresh WebAssembly instances. The first run counts events. The second keeps the start and end of the run and samples the intervening intervals. It sets aside space for library operations such as training and packing. The recorder checks event counts, completion and return value or fault for agreement. Internal arithmetic in generated helpers is not counted as a user statement. Use an ordinary build for performance measurements. Ordinary builds omit the recording calls.

| Option | Default | Scope |
| --- | --- | --- |
| `--frames` | 360 | 3 to 2,048 snapshots, including the final result |
| `--line` | All | Visit one source line repeatedly. The final result is still included. |
| `--focus` | Declaration order | Put a named panel or state variable in the sample |
| `--trace-bytes` | 4 MiB | JSON byte limit, 65,536 through 33,554,432. Enter a byte count. |
| `--max-bytes` | 64 MiB | Program storage in the CLI recorder. The playground sets 16 MiB. |
| `--budget` | 28,000,000 | Calls and loop iterations in each run |

The recorder can retain fewer snapshots to fit the byte limit. It samples up to 32 locals per normal event, 48 state variables, ten panels, 256 leading values per ordinary buffer and a 28 by 24 slice through a world. A panel can be omitted to bound snapshot size. A change outside a sample can go unseen. Use `--line`, `--focus` or a smaller input to narrow the question. For an exact stop at a statement, use [the debugger](debugging.md).

A recording can contain private text, source excerpts, file paths and model parameters. **Prepare a question for a coding agent** shows the selected state, fault and comparison in a text box. Review it before copying. The viewer never sends a question or a trace to another service.
