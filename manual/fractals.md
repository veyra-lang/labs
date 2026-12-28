# Interactive fractals

[Coral Atlas](https://veyra-lang.github.io/veyra/d/coral/) and [The Eighth Fold](https://veyra-lang.github.io/veyra/d/bulb/) use the same Veyra source for portable WebAssembly and WebGL 2 shading. Both work without WebGPU. The pages calculate their images on the device. Drag, zoom, change the formula parameters and export the rendered image or an editable preset.

## Coral Atlas

Pick a point on the Mandelbrot map. The inset shows the quadratic map with that complex number as its parameter. Select **Julia** or the inset heading to swap views. In the Julia view, drag the point on the small Mandelbrot map. The two views keep independent centres and scales. J swaps them, arrow keys pan, and the wheel or a pinch zooms around the pointer.

The target button opens precise coordinates. Enter the centre, the visible height in the complex plane, a step budget and the real and imaginary parts of the parameter. **Full set** shows the overall shape. **Deep water** moves to a region with height 0.0000000003. The displayed zoom divides the initial map height by the current height. A viewport may be as short as 0.000000000024 units. At that depth, nearby pixels remain distinguishable on the supported image sizes, but orbit roundoff can still change individual boundary pixels.

Both maps iterate `z = z² + c`. The Mandelbrot view fixes the start at zero and varies c. The other view fixes c and varies the starting z. The bounded starting points form the filled set. Its boundary is the [Julia set](https://mathworld.wolfram.com/JuliaSet.html). The implementation detects escape outside radius 16 and uses a continuous escape count for colour. Dark regions include points that have not escaped within the selected budget. A finite render cannot decide every boundary point.

[The Veyra source](https://github.com/veyra-lang/labs/blob/main/gallery/coral/sim.vey) has a 32-bit preview and a 64-bit coordinate and orbit path. Every settled main view uses the latter. A height below 0.00055 also selects 64-bit workers during movement. The overview tests the main cardioid and period-two bulb before iterating. The small companion image uses 196 steps for responsiveness.

## The Eighth Fold

In **Orbit**, drag to rotate around the object. Pinch or use the wheel to approach it. **Auto orbit** starts continuous rotation. Stop it to recover the full image. In **Fly**, drag to look around. W and S move forward and back, A and D strafe, Q and E change altitude. Shift accelerates. The on-screen controls also work with touch. Use H or the target button to return to the object.

Change the power between 4, 6, 8 and 10. **Twist** rotates the azimuth after each power operation. **Cut plane** dissects the object. The visible bands on the cut are shading based on its distance estimate. The three materials change colour and lighting.

[The Mandelbulb](https://mathworld.wolfram.com/Mandelbulb.html) extends the power operation to spherical coordinates. The [Veyra implementation](https://github.com/veyra-lang/labs/blob/main/gallery/bulb/sim.vey) multiplies the angles through double-angle identities, avoiding a trigonometric call at each inner step. For each ray, a local distance estimate determines the next step. Four nearby samples estimate the surface normal. The final image adds soft shadow probes and ambient occlusion. The moving image reduces both orbit and ray steps. Small details can change when movement stops. The flight boundary slows a camera near the surface and is approximate.

## Render paths and timing

The [shader package](https://github.com/veyra-lang/labs/blob/main/packages/shader/README.md) traverses the type-checked scalar functions reachable from `sample`. It emits a GLSL ES 3.00 function library. The host supplies a full-screen triangle and uniforms through [WebGL 2](https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext). The WebAssembly renderer accepts the same parameters for its 32-bit path. Its camera projection can process four rays at once. The branching ray march remains scalar.

**Auto** warms both paths on the same small reference image and checks the pixels. It prefers a comparable WebGL path when the trial takes at most 3 ms or at most 1.65 times the worker duration. This is a startup heuristic. Choose **Wasm** or **WebGL 2** for an explicit preference. The status shows the path used for the last completed frame, dimensions, and elapsed time or recent frame rate during continuous motion. The worker count follows Wasm. In Coral Atlas, the 64-bit requirement overrides a WebGL preview preference.

The CPU path shares one compiled module with up to six workers. Each has private memory. Workers receive one strip at a time and recycle the pixel transfer buffer. Only the newest pending frame is retained. The renderer cancels obsolete full-resolution work. If workers cannot start, time-sliced WebAssembly runs on the main thread. A lost WebGL context switches to WebAssembly.

During motion the pixel budget adapts to render time and recent cadence. At rest, the normal renderer targets 1.5–2 device samples per CSS pixel along each dimension, up to 4,194,304 pixels. The single-thread fallback targets 1–1.5 samples with a 1,572,864-pixel cap. These are quality and responsiveness limits. No frame rate is guaranteed.

**Compare** always uses a fixed 288 × 162 reference scene, identical 32-bit input coordinates and the same step limits. The timer includes GPU pixel readback and worker transfer. Five alternating trials follow warm-up. The page shows median times only when the mean absolute channel error stays within 3 of 255 and at most 3.5% of pixels differ by more than 32 in any colour channel. A 64-bit deep render is never timed against a 32-bit approximation in this comparison. The gallery’s separate benchmark compares optimized and scalar WebAssembly, with no browser drawing or GPU work.

## Save and reproduce

**PNG ↓** waits for a settled frame and saves the image without the controls. **Preset ↓** saves a small JSON document. **Load preset** validates its scene, numeric ranges and version before replacing the current view. An image generated from a preset can vary with display aspect ratio, device resolution and floating-point implementation.

```sh
node tools/fractal-compiler.mjs
node tools/fractal-compiler.mjs --check
node tools/gallery.mjs coral bulb
node --test tests/fractal.test.mjs
node tools/fractal-test.mjs
node tools/fractal-test.mjs --webkit
node tools/fractal-test.mjs --cpu
node tools/fractal-test.mjs --cpu --single
```

The browser tests decode exported PNG files and compare every channel with the original canvas. They also exercise preset round trips, deep zoom, linked maps, flight, simulated loss of WebGL where available, and responsive layouts. The last two commands deliberately remove WebGL and then workers. These are browser fixtures, not measurements on a physical phone.
