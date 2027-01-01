# How the compiler changed across four inputs

Veyra 0.4.0 and Rust were timed on 120 algorithms for each of four inputs. Across the 480 WebAssembly comparisons Veyra had a clear advantage in 420 and Rust in 31. In native code those counts were 300 and 23. Intervals crossing one remain unresolved.

[All 960 comparisons](cells.csv) · [Task definitions](../../bench/audit/ATLAS-INSPECTION.md) · [All cases favouring Rust](../atlas-review/RUST-LOSSES.md) · [Independent checks](../atlas-review/README.md)

## The full experiment

Each ratio divides the Rust median by the Veyra median. Above one favours Veyra. A lead requires the full paired 95% bootstrap interval to lie on the corresponding side of one. Intervals are individual and have no correction for multiple comparisons. The web measurements ran on V8 in Node. Native measurements include the public call adapter.

| Input | Target | Veyra faster | Unclear | Rust faster | Median ratio |
| --- | --- | ---: | ---: | ---: | ---: |
| [A](../atlas.json) | WebAssembly | 105 | 8 | 7 | 1.302× |
| [B](../atlas-repeat.json) | WebAssembly | 103 | 9 | 8 | 1.308× |
| [Ramps](../atlas-ramp.json) | WebAssembly | 106 | 5 | 9 | 1.317× |
| [Constant](../atlas-flat.json) | WebAssembly | 106 | 7 | 7 | 1.402× |
| [A](../atlas.json) | Native | 76 | 40 | 4 | 1.133× |
| [B](../atlas-repeat.json) | Native | 76 | 39 | 5 | 1.136× |
| [Ramps](../atlas-ramp.json) | Native | 76 | 35 | 9 | 1.132× |
| [Constant](../atlas-flat.json) | Native | 72 | 43 | 5 | 1.139× |

The direction of the median of paired ratios differs from the ratio of medians in 6 web and 53 native cells. The [raw table](cells.csv) flags these cases individually.

## Where the earlier compiler lost the most

Select the twelve lowest WebAssembly ratios from the [frozen preview](../../bench/atlas/history/measurements.json). On Random A in the current run, 10 of these favour Veyra, 2 favour Rust and 0 are unresolved. The same-run comparison against the preview gives 12 clear gains.

Each time pair is Veyra / Rust in microseconds on Random A. Preview gain compares the old and current Veyra modules in the same timing run. A number above one means the current module was faster. The interval letters read in input order A, B, Ramps, Constant. V indicates Veyra, R indicates Rust and ? is unresolved.

| Task and source | Archived µs | Current µs | Rust / Veyra and interval | Preview gain | Wasm | Native |
| --- | ---: | ---: | ---: | ---: | :---: | :---: |
| One-dimensional collision impulses <br>[Veyra 1245–1257](../../bench/atlas/generated/suite.vey#L1245-L1257) · [Rust 1429–1444](../../bench/atlas/generated/suite.rs#L1429-L1444) | 4.664 / 2.373 | 2.072 / 2.313 | 1.116× [1.106, 1.132] | 2.19× | VVVV | VVRV |
| All-pairs shortest paths <br>[Veyra 864–887](../../bench/atlas/generated/suite.vey#L864-L887) · [Rust 994–1020](../../bench/atlas/generated/suite.rs#L994-L1020) | 19.844 / 13.169 | 3.467 / 12.893 | 3.719× [3.678, 3.771] | 5.54× | VVVV | VVVV |
| Counting sort with rank checksum <br>[Veyra 339–358](../../bench/atlas/generated/suite.vey#L339-L358) · [Rust 393–415](../../bench/atlas/generated/suite.rs#L393-L415) | 2.554 / 1.700 | 1.367 / 1.701 | 1.245× [1.227, 1.251] | 1.83× | VVVV | VVVV |
| Conway-style sandpile redistribution <br>[Veyra 2141–2163](../../bench/atlas/generated/suite.vey#L2141-L2163) · [Rust 2461–2486](../../bench/atlas/generated/suite.rs#L2461-L2486) | 5.237 / 3.604 | 3.956 / 3.506 | 0.886× [0.870, 0.899] | 1.29× | RRRV | ???? |
| Tournament selection <br>[Veyra 524–546](../../bench/atlas/generated/suite.vey#L524-L546) · [Rust 606–632](../../bench/atlas/generated/suite.rs#L606-L632) | 6.379 / 4.482 | 3.644 / 4.372 | 1.200× [1.193, 1.204] | 1.72× | VVVV | ???? |
| Cross-shaped median filter <br>[Veyra 1007–1034](../../bench/atlas/generated/suite.vey#L1007-L1034) · [Rust 1155–1185](../../bench/atlas/generated/suite.rs#L1155-L1185) | 1.806 / 1.290 | 1.092 / 1.252 | 1.146× [1.136, 1.166] | 1.60× | VVVV | VVVV |
| Matrix-chain multiplication cost <br>[Veyra 947–967](../../bench/atlas/generated/suite.vey#L947-L967) · [Rust 1088–1111](../../bench/atlas/generated/suite.rs#L1088-L1111) | 4.043 / 2.893 | 2.591 / 2.847 | 1.099× [1.095, 1.107] | 1.55× | VVVV | RRRR |
| Positive linear attention head <br>[Veyra 1720–1746](../../bench/atlas/generated/suite.vey#L1720-L1746) · [Rust 1976–2007](../../bench/atlas/generated/suite.rs#L1976-L2007) | 1.320 / 1.000 | 0.794 / 0.970 | 1.221× [1.205, 1.233] | 1.59× | VVVV | VVVV |
| Levenshtein distance <br>[Veyra 755–777](../../bench/atlas/generated/suite.vey#L755-L777) · [Rust 866–892](../../bench/atlas/generated/suite.rs#L866-L892) | 11.843 / 9.093 | 9.388 / 8.908 | 0.949× [0.945, 0.960] | 1.26× | RRRR | ???? |
| RGB to luminance <br>[Veyra 1102–1112](../../bench/atlas/generated/suite.vey#L1102-L1112) · [Rust 1261–1273](../../bench/atlas/generated/suite.rs#L1261-L1273) | 0.827 / 0.657 | 0.626 / 0.635 | 1.014× [1.012, 1.020] | 1.29× | VVVV | ???? |
| Longest contiguous low-plane run <br>[Veyra 218–233](../../bench/atlas/generated/suite.vey#L218-L233) · [Rust 254–271](../../bench/atlas/generated/suite.rs#L254-L271) | 2.863 / 2.283 | 0.451 / 2.183 | 4.839× [4.817, 4.859] | 6.37× | VVVV | VVVV |
| Capacity-constrained bin packing <br>[Veyra 2334–2353](../../bench/atlas/generated/suite.vey#L2334-L2353) · [Rust 2679–2701](../../bench/atlas/generated/suite.rs#L2679-L2701) | 7.465 / 5.958 | 2.073 / 5.844 | 2.819× [2.719, 2.851] | 3.53× | VVV? | VVVV |

## Why input choice matters

The collision test checks 4,095 pairs. On Random A, 93 receive an impulse. On Ramps, 4,080 do. The native Rust / Veyra ratio is 2.240× [2.167, 2.266] on Random A and 0.939× [0.932, 0.947] on Ramps. The [work counts](paths.json) follow the same input order as the timing reports.

The [loss table](../atlas-review/RUST-LOSSES.md) includes every case with an interval favouring Rust or a four-input geometric mean below one. It gives the largest observed time gap for each case. The [cross-input file](../atlas-review/cross-input.csv) also preserves inconclusive results.

## What the code comparison shows

The [release check](release.json) recompiles identical input with 0.2.1 and 0.4.0. Of 120 Wasm function bodies, 77 differ. It also checks each compiler's emitted C against the copy used for that measurement. Native library digests changed even for the comparator builds, so a digest difference cannot establish a speed change.

The [0.2.1 verification archive](../../bench/atlas/history/version-0.2.1/README.md) contains the original report comparing 0.2.0 with 0.2.1. Those two releases had identical standard Wasm sections on these tasks. The older preview used for the same-run timing column predates both releases.

The following [ARM64 listings](machine.json) count static instructions within seven selected symbols, including untaken branches. Each hash covers the mnemonic sequence. Register choices, memory layouts, iteration counts, cache behaviour and instruction latencies can still differ.

| Function | Preview | Veyra | Rust | Same Veyra and Rust mnemonic sequence |
| --- | ---: | ---: | ---: | --- |
| mad | 64 | 54 | 51 | No |
| topk | 13 | 86 | 86 | Yes |
| lis | 72 | 101 | 31 | No |
| dijkstra | 13 | 103 | 128 | No |
| prim | 13 | 65 | 80 | No |
| chain | 13 | 165 | 135 | No |
| impulses | 49 | 134 | 41 | No |

## Recheck the comparison

From the Labs checkout, use the recorded data and both self-contained archives.

~~~sh
python3 -B bench/atlas/verify.py
node bench/atlas/changes.mjs --check
python3 -B bench/audit/verify_history.py
python3 -B bench/audit/compare_releases.py
node bench/audit/compare-releases.mjs
python3 -B bench/audit/verify_record.py
python3 -B bench/audit/comparisons.py
~~~

Static inspection additionally requires the exact trusted macOS binaries of the recorded build.

~~~sh
for entry in before veyra rust; do
  otool -tvV ".tmp/atlas/$entry.dylib" > ".tmp/atlas/$entry-arm64.s"
done
python3 -B bench/audit/disassembly.py
~~~

The [reproduction guide](../../bench/audit/ATLAS-CHECKS.md) covers full-memory comparisons, independent reference calculations and deliberate input changes.
