# Native engineering comparison

This package is a manual experiment for Veyra Labs. It installs nothing, accepts no agreements and makes no network requests when run directly. It never writes to the input checkout. It writes compiler copies and executable intermediates under a fresh work directory. The explicit output directory contains measurements and reproduction information.

## Setup

For a local preflight, point `--source` at the original 0.2.1 source tree at commit `a95a6a63c4b948f8551ff684a6666b68faf1f44c`. The package uses Python 3.10+, Make, the standard Unix patch tool, a C11 compiler and Rust with the local standard library. The Linux timing path requires a little-endian x86-64 machine. On other supported hosts, omit `--measure` to check compilation, data and answers only.

```sh
python3 -B bench/native-review/run.py \
  --source ../veyra-0.2.1 --work ../audit-work --out ../audit-check \
  --cc clang --rust rustc
```

On an idle native Linux x86-64 host, use different empty paths for a timed run.

```sh
python3 -B bench/native-review/run.py \
  --source ../veyra-0.2.1 --work ../audit-work-2 --out ../audit-results \
  --cc clang-18 --rust rustc --measure
```

Run the [manual workflow](../../.github/workflows/native-review.yml) from the Actions tab of Veyra Labs. It checks out the original Veyra revision separately and pins the same [generated Atlas inputs](../atlas/generated/) as the local run.

[GitHub’s runner reference](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) identifies `ubuntu-24.04` as x64. The [runner software list](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md) changes over time. The workflow prefers Clang 18, then Clang, then the default C compiler, and retains the actual compiler and Rust versions. It uses pinned [checkout](https://github.com/actions/checkout/commit/3d3c42e5aac5ba805825da76410c181273ba90b1) and [upload-artifact](https://github.com/actions/upload-artifact/commit/cf430e030ddbb5b0abf93d22962f4752f3646cd9) actions. There is no processor-brand guarantee. Record CPU model, ISA, tool versions and host context before comparing any claims.

## What is compared

The base and candidate use the same checked-in bootstrap seed and a copy of the core Makefile’s verify rules. `inputs.json` pins each compiler and library input plus both generated C and WebAssembly identities. The compiler-only patch contains the previously reviewed boundary extrema and guarded cell reuse passes together with the new literal-bound comparison. On the five original targets, only the floating bound changes the emitted native function. The full compilation unit retains the other 115 source definitions. That means the output layout can still change. No test or compiler edits are written to the source repository.

The native suites are the complete local 0.2.1 Atlas generated Veyra and Rust programs. They are compiled as separate shared libraries. A second pair of modules uses each same loop at adjacent sizes. The capacity values are 255, 256, 257 for knapsack, lengths 4095, 4096, 4097 for hamming and hardsigmoid, lengths 1023, 1024, 1025 for shellsort, and matrix sides 63, 64, 65 for prim. The extra columns needed at larger sizes wrap the original input bytes. Inputs are never specialized into a compiler. Full and adjacent units have different layouts, so compare implementations within one size first. The separate `holdout.vey` is used only by the two-compiler local study, never the Rust comparison.

The driver first checks the five original or ten neighbouring results against mathematical oracles, then compares every byte of each of the eight public arrays and the return bits across all implementations. It repeats independently initialized calls and a continuous sequence over four distributions. Results cover these finite fixture values. The native optimizer’s NaN, signed-zero, fault and mutable-memory checks are separate.

## Measurements

Calibration retains three probes per count, targets 7 ms, and uses the same eight-attempt and bounded growth rules as Atlas. Two reciprocal implementation orders each run 21 measured batches per input. The first implementation rotates, and every second round reverses the order. The selected subsets, separate libraries and extra correctness checks make this an independent engineering experiment. It does not replace a project performance ledger or recover an unknown external audit protocol.

Read `cases.csv` first. A ratio above one means the implementation in `tested` took less time. `comparisons.csv` contains one record per source, distribution, order and comparison, including the ratio of medians, median of paired ratios, disagreement flag, p95 and paired-index bootstrap interval. `raw.json` and TSVs preserve every probe and batch. A sub-millisecond median batch rejects the timing result set and retains the failed observations. A disagreement or an interval spanning one deserves caution. Hosted virtual machines can have noisy neighbours, unknown placement and frequency changes. No single result proves a general language ranking.
