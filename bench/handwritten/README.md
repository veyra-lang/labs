# One rule, three processors

A gust pushes 131,072 grains and a spring pulls them back. The [Veyra program](../../web/site/grains.vey) from the home page says this once, in a `kernel fn`. The other files say the same thing by hand.

| File | Target |
| :-- | :-- |
| [simd.c](simd.c) | WebAssembly SIMD, written with intrinsics |
| [threads.c](threads.c) | Four CPU threads with POSIX barriers |
| [gpu.mjs](gpu.mjs) | A compute shader with its WebGPU setup |
| [javascript.mjs](javascript.mjs) | One object per grain, and typed arrays |

```sh
node bench/handwritten/run.mjs --veyra=../veyra/build/veyra --out=results/handwritten.json
```

The runner needs Clang with a WebAssembly target. It times the browser versions in Node, checks that the Veyra program and the SIMD version end with the same bits, and requires one answer from all native versions. [The results](../../results/handwritten.json) name the processor and list every native run.

Loading a module in the browser takes a few lines of JavaScript in every version. The line counts leave them out. A GPU was not timed, because the machine that produced the results has none.
