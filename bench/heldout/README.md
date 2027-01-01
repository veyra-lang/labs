# Twelve workloads after the compiler freeze

The compiler at `249e41e90561cd60e378d6231c4fd875f5b8d3d7` was fixed before these tasks were written. On [Node 22](frozen/heldout.json) and [Node 25](frozen/heldout-node25.json) Veyra took 2.0% longer than C++ by geometric mean. A second measurement with `f5c1148` gave [1.8%](frozen/f5c1148-22.json) and [1.7%](frozen/f5c1148-25.json). The two compilers produced exactly the same module for this test. The small difference between runs came from timing variation.

These tasks then guided changes to the compiler, including vectorizing repeated row operations and widening reductions. The following measurements on `11636ed` are regression results. Earlier measurements on `4d7a5ed` are available for [Node 22](frozen/4d7a5ed-22.json) and [Node 25](frozen/4d7a5ed-25.json). The [next sixteen tasks](../independent/README.md) have a separate protocol and history.

The frozen C++ and Rust modules replace local source paths in debug and panic strings. Their code sections and uncompressed lengths are unchanged. The timing reports retain the measured hashes and compressed lengths. [Verification](verify.mjs) checks the public copies separately. From a full Labs clone, run `python3 -B tools/check-benchmark-paths.py` to compare every changed byte with the original recording.

## Results on one Apple M3 Pro

For each task divide Veyra's median time by the other implementation's median. A value below one favors Veyra. The first two columns summarize the same twelve ratios. The third divides the sum of the twelve Veyra times by the sum of the twelve C++ times, giving more weight to longer tasks. Rust and JavaScript columns show geometric means.

| Runtime | C++ geometric | C++ arithmetic | C++ one pass | Rust | JavaScript |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Node 22.22.0](../../results/heldout.json) | 0.736 | 0.821 | 0.913 | 0.721 | 0.303 |
| [Node 25.9.0](../../results/heldout-node25.json) | 0.715 | 0.802 | 0.884 | 0.717 | 0.297 |

Look at individual tasks too. For example, on Node 25 the minimum-toll path took 2.65 µs in Veyra and 12.68 µs in C++. Sorting draw layers took 66.55 µs and 64.50 µs respectively.

## Workloads

See the [Veyra](suite.vey), [C++](suite.cpp), [Rust](suite.rs) and [JavaScript](suite.mjs) implementations. Each receives the same arrays. No language calls a host function in its timed loop.

| Task | Result checked |
| --- | --- |
| Stable layer sort | A histogram, prefix offsets and all 16,384 ordered IDs |
| Minimum toll | A dynamic program with three predecessor choices on a 128 by 128 map |
| Contacts | Overlapping pairs of 192 discs with packed positions |
| Camera smoothing | An exponential filter that depends on the preceding estimate |
| Compositing | Integer interpolation of three colour channels |
| Cooldown | 1,024 expiry times and the number of grants |
| Terrain shadows | A decreasing horizon along each row |
| Input streak | The longest non-decreasing run interrupted by zero |
| Camera projection | Per-point binary32 positions projected on an axis |
| Heat map | An integral image and the maximum sampled sum over 8 by 8 cells |
| Ranking | Sixteen highest strengths, including ties |
| Wallet | Sum of price times quantity with both halves of the 64-bit sum contributing |

Before timing, [the checker](fixtures.mjs) runs five inputs. They include zeros, maximum values, a ramp and two deterministic streams. For every task it compares the returned value, all 49,152 words of scratch storage and the four immutable input arrays. The wallet also gets an independent BigInt oracle. Prices below 2²⁴ and quantities up to 16 keep the sum below 2⁵³. JavaScript can represent it exactly. Floating-point operations in that implementation use explicit binary32 rounding.

The timed stream uses seed 1. Each implementation doubles its batch size until a probe exceeds 4 ms. Then eight warmup batches precede 60 recorded rounds. The first implementation rotates every round. All four start equally often. Medians use the average of both middle samples. Validation, I/O, compilation and module startup stay outside the timer. The two runs use the same computer and input stream. They cannot establish a result on a different device or browser.

## Reproduce

From the Labs checkout, use a native compiler built from the pinned Veyra sources, Rust with target `wasm32-unknown-unknown` and Clang with Wasm support. The recorded C++ build used the Clang driver in Zig 0.17.1. The CLI and the packaged Veyra compiler must produce identical modules. Use a fresh destination for another series.

```sh
node bench/heldout/run.mjs --veyra=../veyra/build/veyra --zig=zig --check
node bench/heldout/run.mjs --veyra=../veyra/build/veyra --zig=zig --seed=1 --rounds=60 --out=.tmp/trial.json
node bench/heldout/verify.mjs
```

The verifier checks source and compiler identities, rebuilds Veyra, repeats the JS and Wasm controls, checks sample counts and recomputes every median and aggregate. Running all four implementations again requires the first command. Compressed byte counts depend on the Node compression library and are checked using the recorded Node version.

Use `--set=first` or `--set=second` to replay the earlier sets. Their JavaScript implementations allow a relative tolerance of 0.001. The original [first report](../../results/heldout-first.json) and [second report](../../results/heldout-second.json) remain attached to those older builds. They use a different timing protocol. If a future optimizer is changed in response to a result, preserve the affected set and prepare fresh tasks before making another independent estimate.
