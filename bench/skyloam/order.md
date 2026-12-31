# Drawing a collapsing world on the CPU

[Play Skyloam](https://veyra-lang.github.io/veyra/games/skyloam/?blast) · [Paired records](history/ordered.zip) · [Earlier study](history/first.zip) · [Computed table](../../results/skyloam-order.json)

When the camera looks down on the islands, many flying blocks pass behind others. The software renderer now visits groups of nearby blocks first. A block completely behind the nearest opaque surface does not need a detailed intersection test. The simulation still moves it. Every one of the 78,263 original blocks must launch, including the ones buried at the start.

In a close view, the nearest layers fill less of the screen and grouping can cost more than it saves. The [rasterizer](../../gallery/islands/raster.vey) uses the previous frame to decide when to group a large batch. The next frame always tests against its own depth image. Equal-depth surfaces keep the original input order. A [regression test](../../tests/island-depth-order.test.mjs) swaps those inputs and checks both images.

## Same pixels and work budget

The table shows two runs in opposite orders at each setting, including every frame from the button press until the last block retires. Dense periods have more than three quarters of the world in motion. Rates are browser callbacks per second. The 99th percentile is the time exceeded by about one in a hundred dense intervals. Lower is better for that column.

| Fixed image | Camera | Dense rate, earlier → ordered | Dense 99th percentile in ms | Rate for the full launch | Intervals over 50 ms, full launch |
| ----------- | ------ | ----------------------------: | --------------------------: | -----------------------: | --------------------------------: |
| 915 × 572   | Aerial |                   60.7 → 71.0 |                 26.5 → 18.2 |            106.8 → 108.5 |                             0 → 0 |
| 915 × 572   | Close  |                 109.3 → 110.7 |                 18.1 → 16.9 |            117.0 → 117.8 |                             0 → 0 |
| 715 × 447   | Aerial |                   77.6 → 92.7 |                 18.6 → 18.1 |            110.5 → 112.1 |                             0 → 3 |
| 715 × 447   | Close  |                 118.8 → 117.4 |                 16.7 → 16.5 |            119.7 → 119.1 |                             0 → 0 |

The fixed controls give the clearest improvement in the aerial view. The close results differ little and one is slower. All three long intervals at the lower fixed size occurred while the fuse was running, before any blocks launched. The recordings locate the delay but do not identify its cause.

## Automatic quality

| Viewport   | Camera | Dense rate, earlier → ordered | Mean pixels in the dense period | Dense 99th percentile in ms | Intervals over 50 ms, full launch |
| ---------- | ------ | ----------------------------: | ------------------------------: | --------------------------: | --------------------------------: |
| 1440 × 900 | Aerial |                   72.8 → 67.7 |               355,894 → 523,380 |                 25.1 → 22.4 |                             1 → 0 |
| 1440 × 900 | Close  |                 107.5 → 110.6 |               523,380 → 523,380 |                 17.6 → 17.0 |                             0 → 0 |
| 360 × 690  | Aerial |                 103.1 → 118.5 |               248,400 → 248,400 |                 17.5 → 16.7 |                             0 → 0 |
| 360 × 690  | Close  |                 121.0 → 120.7 |               248,400 → 248,400 |                 10.3 → 10.2 |                             0 → 1 |

On the large aerial view the earlier renderer reduced resolution. The new one kept the larger image and drew 47% more pixels on average, with a lower callback rate. That pair compares the complete automatic experience. Use the fixed controls to isolate the renderer.

The software module reserves 7,864,320 bytes, up from 6,356,992. The extra 1,507,328 bytes hold ordering links and depth ownership. The game module stayed at 7,602,176 bytes. The WebGL path does not load this software module unless it falls back. These figures exclude the browser, canvas and driver allocations.

## Scope and verification

All 32 measurements ran in local Chromium with SwiftShader on one Apple M3 Pro. A small viewport does not reproduce a phone's processor, thermal limits or graphics driver. Browser callbacks can precede display presentation. Two paired runs expose reversals but cannot establish a typical rate on another device.

The [verification program](order.py) recalculates both the original 48-run study and all paired intervals. It checks the complete launch and restoration counters, order, page hashes and actual sizes. The two fixed controls change only the work and pixel ceilings of the software profiles and update the inline script digest. The [image check](compare.mjs) compiles both archived rasterizers. It compares all 13,892,040 pixels and the corresponding depth words across 36 snapshots. The timing runs perform no image readback.

From the Labs root, run the following after installing the locked dependencies.

```sh
python3 -B bench/skyloam/order.py --prepare
node bench/skyloam/compare.mjs
node --test tests/island-depth-order.test.mjs
```

To collect new traces, install the matching Playwright Chromium and choose a new directory for each command. These runs keep the checked-in records intact.

```sh
node bench/skyloam/paired.mjs auto .tmp/automatic-run
node bench/skyloam/paired.mjs high .tmp/large-run
node bench/skyloam/paired.mjs low .tmp/small-run
```
