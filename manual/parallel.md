# Coordinate a frame

A line of 65,539 lamps moves, then changes brightness. The lamps can move independently. Each lamp must use its updated position when it lights up. This is the difference between distributing rows and ordering passes.

The following [complete file](https://github.com/veyra-lang/labs/blob/main/examples/flow.vey) includes a test of the last lamp. Save it as `flow.vey`.

```veyra
field lamp[65_539] { position: real, speed: real, brightness: real }

kernel fn slide(dt: real, drag: real = 0.98) {
    each p in lamp {
        p.speed *= drag
        p.position += p.speed * dt
    }
}

kernel fn light(gain: real) {
    each p in lamp {
        p.brightness = sat(p.position * gain)
    }
}

flow frame(dt: real = 16ms, gain: real = 2.0) {
    slide(dt)
    light(gain)
}

pub fn main() -> real {
    lamp[65_538].speed = 4.0
    frame()
    return lamp[65_538].brightness
}

test "pass two reads the new position of the final lamp" {
    assert abs(main() - 0.12544) < 0.00001
    frame(dt: 0.0, gain: 4.0)
    assert abs(lamp[65_538].brightness - 0.25088) < 0.00001
}
```

The declaration stores three columns of 32-bit numbers. The final index is 65,538. A four-wide loop has three lamps left over at the end. Checking one of them catches a missing tail.

## Run on a desktop

```sh
veyra test flow.vey
veyra build flow.vey --native --threads 4 -o lamps
./lamps
```

Use a native compiler with thread support. The flag selects CPU execution for eligible independent loops. A tiny loop may take longer once launch and synchronisation costs are included. Keep a single-threaded build for comparison.

## Run in a browser worker team

Use the script above as `source` in a project that resolves the Veyra package. Prepare the runner when the scene loads. One dispatch performs both passes.

```js
import { load, prepareFlow } from '@veyra-lang/veyra'

const vm = load(source)
vm.arrays['lamp.speed'][65538] = 4
const frame = await prepareFlow(vm, 'frame', {
  backend: 'workers',
  workers: 3,
})
try {
  const report = await frame.run()
  const last = vm.arrays['lamp.brightness'][65538]
  if (Math.abs(last - 0.12544) >= 0.00001) throw Error('Wrong final lamp')
  console.log(report.backend, report.workers, report.passes, last)
} finally {
  frame.dispose()
}
```

The worker team divides the lamps into disjoint ranges. Each worker has private module memory. The host packs the columns it needs and transfers the slices. The second pass reads the local result of the first pass. The host commits outputs after the workers finish. This mode works without shared browser memory. Copying, waiting and the extra instances all cost time or space.

## Choose a backend

| Option | Execution | Useful check |
| --- | --- | --- |
| `wasm` | Current WebAssembly instance | Start here for small updates and as a comparison |
| `workers` | Persistent workers on equal row ranges | Compare one worker with several and inspect the last row |
| `webgpu` | Compute passes on an available WebGPU device | Compare output tolerances and include transfers in timing |
| `auto` | Pick an eligible backend and allow a fallback | Inspect `frame.backend` and `frame.reason` on the target device |

Passing an explicit backend makes setup errors visible. In automatic mode small row updates, tracing and metering favour the local instance. For a large eligible loop, explicitly requesting more than one worker puts the worker team ahead of the GPU. Without that request, the automatic path tries the GPU before local WebAssembly. A failure during an automatic worker or GPU pass can be rerun on the CPU because no partial output has been committed.

## Inspect transfers and memory

Call `await frame.repeat(12)` to run the two stages twelve times with the same arguments before returning the final result. This runs 24 passes. Use it for catch-up work when the host only needs the final state. A simulation that needs new input each tick should supply it before the next dispatch.

The report includes `milliseconds`, `inputBytes`, `outputBytes` and `extraBytes`. The last field accounts for the runner’s tracked storage. It excludes the parent, browser internals and graphics driver overhead. Set `maxWorkerBytes` to a budget when a duplicate instance would be expensive. Await the previous dispatch on the same instance and keep the input columns unchanged until it finishes.

The worker backend needs a compiler manifest, compatible row layouts and the same row count across stages. For a pipeline that changes shape, split it at that boundary. See [WebGPU kernels](gpu.md) for GPU eligibility and [the transfer checks](https://github.com/veyra-lang/labs/blob/main/tools/flow-check.mjs) for the browser comparisons.

## Check the result with an agent

> Move the lamps with three workers and again on one CPU. Check all three columns after twelve steps, including the last three rows. Show the selected backend, elapsed time, memory and bytes transferred. Run WebGPU separately when available.
