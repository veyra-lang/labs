# Programs the compiler was not tuned for

Tuning a compiler on a benchmark proves little about the next program. These two sets of twelve programs measure what is left on code that nobody optimised for.

- [suite.vey](suite.vey), [suite.rs](suite.rs), [suite.cpp](suite.cpp) and [suite.mjs](suite.mjs) are the current set. It was written while 0.4.0 was being finished and kept away from that work. One early round checked that all versions return the same results. Its times were read only after the last compiler change.
- [first](first/) holds the earlier set. Its slow results led to new optimizations, so it no longer answers the question. It stays here as a regression check.

Every version uses the same algorithm and must return the same number before the clock starts.

```sh
node bench/heldout/run.mjs --veyra=../veyra/build/veyra --rounds=30 --out=results/heldout.json
```

The runner needs `rustc` with the `wasm32-unknown-unknown` target and Clang with a WebAssembly target. Add `--set=first` for the earlier set. The results of [the current](../../results/heldout.json) and [the first](../../results/heldout-first.json) set hold every run, the compiler versions and the flags. If you change the compiler because of a program in this set, move the set to its own folder and write a new one.

## The result for 0.4.0

| Compared with | Current set | First set |
| ------------- | ----------- | --------- |
| Rust          | 0.93×       | 1.32×     |
| C++           | 0.87×       | 1.35×     |
| JavaScript    | 1.45×       | 2.62×     |

Below 1.00× Veyra is slower. The first set looks better because the compiler was tuned after it showed what was slow, so use the current set to guess how your own program will do. The largest gaps are a heap sort, triangle drawing and a cloth.
