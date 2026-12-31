# Can you still steer when the islands break apart?

[Play the scene](https://veyra-lang.github.io/veyra/games/skyloam/?blast) · [Simulation](../../gallery/islands/sim.vey) · [Launch and drawing checks](../../tools/blast-memory.mjs) · [Frame measurements](../../tools/blast-frames.mjs)

The world starts with 78,263 occupied cells on 27 islands. Empty cells also occupy space in its 160 × 80 × 160 grid. A successful replay must launch each block exactly once. Disabling part of the world to make a run faster would fail the check.

For a direct comparison of the two software renderers, see [drawing order and image quality](order.md). The study holds the image size fixed and then lets the game pick its own resolution.

## Reproduce the study

Run the following from the root of a Labs checkout. Install the Playwright browsers for the checked-in Playwright version first. Repeating the hardware paths requires a Mac with Metal. The software run selects the CPU renderer.

```sh
npm ci
node tools/gallery.mjs islands
node tools/serve.mjs 42173
```

In a second terminal, set a new destination. Keep the machine otherwise idle while measuring. The loop uses Bash.

```bash
out=$(mktemp -d)
base=http://127.0.0.1:42173/
for runner in chromium webkit software
do
  opts=()
  if [ "$runner" = webkit ]; then opts+=(--webkit); fi
  if [ "$runner" = software ]; then opts+=(--software); fi
  node tools/blast-memory.mjs "$base" "${opts[@]}" "--file=$out/$runner-memory.json"
  node tools/blast-frames.mjs "$base" "${opts[@]}" --wide --retina "--file=$out/$runner-close.json"
  node tools/blast-frames.mjs "$base" "${opts[@]}" --wide --retina --aerial "--file=$out/$runner-aerial.json"
done
```

Check the stored observations with `python3 -B bench/skyloam/verify.py`. Adding `--page` compares the game HTML against the recorded build. After reviewing a complete replacement, `python3 -B bench/skyloam/verify.py --record "$out" --page` writes the new summary and compressed raw files.

## Two different observations

The instrumented replay stops the simulation clock to inspect every block. It reads the live WebGL stream back, including stride, instance count and each uploaded range. The software renderer works in batches with a shared depth buffer. The test checks the original cell, material and island for each launch. It checks a full restoration, releases the renderer and reads the remaining resource counters. If the graphics driver offers context-loss testing, it checks the restored frame as well.

The timed run performs no framebuffer readback. Each round discards 12 warm-up callbacks, records 130 idle intervals and starts a complete world launch from a real button. Each frame captures the number of submitted instances, remaining cells, in-flight blocks and retired blocks. Every run must reach an empty world. We report all intervals and separately the portion with more than three quarters of the world in motion.

A browser callback is a scheduling observation. It can arrive before a GPU presents the frame. Rates divide the total count by elapsed time. The 95th and 99th percentiles and the longest interval help find stutter that the mean hides. Simulated phone viewports change the drawing size and input layout. CPU throttling in Chromium does not reproduce a phone's memory bandwidth, graphics hardware or thermal limits.

The memory columns distinguish the compiled game, its embedded arrays, an undo copy, scene transforms, WebGL buffer stores and the separate software renderer. Array capacity is already included in the containing WebAssembly memory. The study does not estimate total GPU memory, browser memory, audio, driver caches or the operating system's resident pages.
