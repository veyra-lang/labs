# Counting one bits

The atlas translates the same scalar algorithm into several languages. This follow-up compares the original against three other ways to write the same operation in Rust. It keeps all five results separate from the atlas totals.

[Run it in your browser](https://veyra-lang.github.io/veyra/benchmarks/bits.html)

## Reproduce the recording

From the repository root, install the Rust WebAssembly target once and run the benchmark with the project dependencies installed.

```sh
rustup target add wasm32-unknown-unknown
npm run bench:bits -- --trial
```

Remove `--trial` to replace `results/idioms.json` with a fresh recording. Run `node web/benchmarks/bits.mjs` after rebuilding the site to update just this page. With the local site running on port 42173, run `npm run test:bits` for the two browser engines. A different server URL can follow `--` and must end with a slash.

## What to compare

- `ones.vey` and Rust's `scan` clear the lowest set bit until each number reaches zero. The Veyra optimiser recognises the pattern and packs independent rows.
- `idiom` uses Rust's standard [count_ones](https://doc.rust-lang.org/stable/std/primitive.i32.html#method.count_ones) over an iterator.
- `packed` and `unrolled` use [WebAssembly SIMD](https://doc.rust-lang.org/core/arch/wasm32/fn.u8x16_popcnt.html) explicitly. Each group of 16 vectors contributes at most 128 ones per byte. Both versions widen before summing another group.

Every function reads the same 4,096 little-endian 32-bit words. Rust and Veyra own separate memory. Before timing, the driver checks the four atlas inputs, words with one bit set, words with all bits set and a mix of positive and negative values. Each timed batch returns the answer again. No result or input leaves the browser during a local run.

The driver warms each function, calibrates batch sizes to target seven milliseconds per batch, and rotates the starting position. Node records 35 rounds. Browsers run 20 rounds in a dedicated worker. Each sample is elapsed time divided by the number of calls. A call includes the JavaScript-to-WebAssembly transition. Compilation, validation, memory initialisation and array copies are outside the timed interval. Small differences can change sign with the browser, machine or CPU load.

The recorder stores the compiler version, flags, hashes, sample counts and raw samples. The page generator checks each recorded median, verifies the module hashes, then runs the full correctness check against the embedded Rust binary and a fresh Veyra build.
