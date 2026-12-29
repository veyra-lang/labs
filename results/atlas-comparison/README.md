# Where the compiler gained time and where Rust still leads

We revisited the twelve WebAssembly tasks where Veyra had trailed Rust by the widest margin. On the original random input, Veyra 0.2.1 now leads in eight. Three intervals include a tie. Rust finishes the sandpile first. The same-run comparison against the earlier Veyra compiler shows improvements on all twelve, including the sandpile.

One result changes dramatically with the input. The collision test checks 4,095 adjacent pairs. Only 93 pairs receive an impulse on Random A. On Ramps, 4,080 do. In native code the Rust time divided by the Veyra time goes from **2.585×** to **0.935×**. A game with dense contacts needs its own measurement.

[Compare a different task online](https://veyra-lang.github.io/veyra/benchmarks/) · [All 960 rows](cells.csv) · [Verification](#recheck-the-comparison)

## The full experiment

The suite runs 120 tasks on four fixed input pairs. Each row gives the median of 120 ratios. A ratio above one means Rust took longer. We count a lead only when the paired interval excludes one. The intervals describe variation within each run. They have no adjustment for the number of comparisons.

| Target | Input and samples | Median ratio | Veyra faster | Unclear | Rust faster |
| --- | --- | ---: | ---: | ---: | ---: |
| Wasm | [Random A](https://github.com/veyra-lang/labs/blob/main/results/atlas.json) | 1.351× | 103 | 15 | 2 |
| Wasm | [Random B](https://github.com/veyra-lang/labs/blob/main/results/atlas-repeat.json) | 1.321× | 88 | 31 | 1 |
| Wasm | [Ramps](https://github.com/veyra-lang/labs/blob/main/results/atlas-ramp.json) | 1.326× | 106 | 13 | 1 |
| Wasm | [Constant](https://github.com/veyra-lang/labs/blob/main/results/atlas-flat.json) | 1.449× | 106 | 13 | 1 |
| Native | [Random A](https://github.com/veyra-lang/labs/blob/main/results/atlas.json) | 1.129× | 64 | 55 | 1 |
| Native | [Random B](https://github.com/veyra-lang/labs/blob/main/results/atlas-repeat.json) | 1.145× | 56 | 64 | 0 |
| Native | [Ramps](https://github.com/veyra-lang/labs/blob/main/results/atlas-ramp.json) | 1.137× | 73 | 43 | 4 |
| Native | [Constant](https://github.com/veyra-lang/labs/blob/main/results/atlas-flat.json) | 1.132× | 70 | 47 | 3 |

Veyra leads on all four inputs for **82 of 120** WebAssembly tasks and **52 of 120** native tasks under that interval rule. The 480 task and input pairs per target include 5 WebAssembly and 8 native leads for Rust. For example, averaging the four ratios geometrically puts Veyra ahead on every WebAssembly task while hiding two losses on random inputs for disjoint sets.

## Where the old compiler lost the most

The twelve tasks below have the lowest Rust-to-Veyra time ratios in the [archived WebAssembly run](../../bench/atlas/history/measurements.json). The selection rule uses only the old results. The full archive has a median ratio of 1.064×, with 63 Veyra leads, 22 unclear and 35 Rust leads. The [complete data](cells.csv) includes all tasks, even where an input reverses the result.

The first two time columns list **Veyra then Rust in microseconds** on Random A. The **preview gain** divides the old compiler's time by the new compiler's time measured in the same 0.2.1 experiment. This avoids comparing clocks across dates. The [earlier preview](https://github.com/veyra-lang/labs/blob/main/bench/atlas/README.md#changes-between-compilers) predates the 0.2.0 loop changes. Comparisons with that preview cannot isolate the changes from 0.2.0 to 0.2.1.

**The released 0.2.0 and 0.2.1 builds produce the same executable code for these tasks.** [The archive check](release.json) found identical native library hashes and byte-identical type, function, memory, export and code sections in both Wasm modules. Only the version field in Veyra's custom metadata changed. Six added zero initializers in the generated C made no difference to the measured native library. Timing differences between those two releases cannot establish a compiler speedup here. The [0.2.1 fixes](https://github.com/veyra-lang/veyra/blob/a95a6a63c4b948f8551ff684a6666b68faf1f44c/releases/0.2.1.md) still matter for programs outside this suite.

The last two columns read left to right in input order **A, B, Ramps, Constant**. **V** marks a Veyra lead, **R** a Rust lead and **?** an interval that includes one.

| Task and source lines | Archived µs | Current µs | Current Rust / Veyra | Preview gain | Wasm | Native |
| --- | ---: | ---: | ---: | ---: | :---: | :---: |
| One-dimensional collision impulses <br>[Veyra 1245–1257](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L1245-L1257) · [Rust 1429–1444](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L1429-L1444) | 4.664 / 2.373 | 2.130 / 2.628 | 1.234× V | 2.43× | VVVV | VVRV |
| All-pairs shortest paths <br>[Veyra 864–887](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L864-L887) · [Rust 994–1020](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L994-L1020) | 19.844 / 13.169 | 3.995 / 14.167 | 3.547× V | 5.42× | VVVV | VVVV |
| Counting sort with rank checksum <br>[Veyra 339–358](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L339-L358) · [Rust 393–415](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L393-L415) | 2.554 / 1.700 | 1.577 / 1.892 | 1.199× V | 1.80× | V?VV | VVVV |
| Conway-style sandpile redistribution <br>[Veyra 2141–2163](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L2141-L2163) · [Rust 2461–2486](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L2461-L2486) | 5.237 / 3.604 | 4.494 / 3.901 | 0.868× R | 1.25× | R??V | ???? |
| Tournament selection <br>[Veyra 524–546](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L524-L546) · [Rust 606–632](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L606-L632) | 6.379 / 4.482 | 4.040 / 5.096 | 1.261× V | 1.75× | VVVV | ???? |
| Cross-shaped median filter <br>[Veyra 1007–1034](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L1007-L1034) · [Rust 1155–1185](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L1155-L1185) | 1.806 / 1.290 | 1.225 / 1.368 | 1.116× V | 1.59× | V?VV | VVVV |
| Matrix-chain multiplication cost <br>[Veyra 947–967](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L947-L967) · [Rust 1088–1111](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L1088-L1111) | 4.043 / 2.893 | 3.179 / 3.219 | 1.012× ? | 1.44× | ??VV | ??RR |
| Positive linear attention head <br>[Veyra 1720–1746](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L1720-L1746) · [Rust 1976–2007](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L1976-L2007) | 1.320 / 1.000 | 0.936 / 1.127 | 1.205× V | 1.53× | VVVV | V?VV |
| Levenshtein distance <br>[Veyra 755–777](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L755-L777) · [Rust 866–892](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L866-L892) | 11.843 / 9.093 | 9.965 / 10.080 | 1.012× ? | 1.33× | ???? | ???? |
| RGB to luminance <br>[Veyra 1102–1112](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L1102-L1112) · [Rust 1261–1273](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L1261-L1273) | 0.827 / 0.657 | 0.700 / 0.720 | 1.028× ? | 1.33× | ?V?? | ???? |
| Longest contiguous low-plane run <br>[Veyra 218–233](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L218-L233) · [Rust 254–271](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L254-L271) | 2.863 / 2.283 | 0.493 / 2.461 | 4.996× V | 7.04× | VVVV | VVVV |
| Capacity-constrained bin packing <br>[Veyra 2334–2353](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L2334-L2353) · [Rust 2679–2701](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L2679-L2701) | 7.465 / 5.958 | 2.476 / 6.748 | 2.726× V | 3.34× | VVV? | VVVV |

The clearest improvements have different explanations. The all-pairs shortest-path update runs 32,768 relaxations. The [WebAssembly counters](https://github.com/veyra-lang/labs/blob/main/results/atlas-counts.json) show 98,816 load instructions in the preview and 18,944 in the new code. The current row update works on four integers together. The longest-run test scans the lowest bit of 4,096 words and now combines runs across groups. Its same-run improvement is 7.04×. By comparison, the rolling edit-distance row still needs its left neighbour at each step. The new implementation beats its preview while the comparison with Rust remains unresolved on both targets and all inputs.

## Every current interval favouring Rust

The gap is the Veyra median minus the Rust median, in nanoseconds per call. Positive gaps measure additional Veyra time. The [complete table](cells.csv) includes all 960 comparisons, both medians, both ratio statistics and the earlier compiler control.

| Target | Task | Input | Rust / Veyra | 95% interval | Gap in ns |
| --- | --- | --- | ---: | ---: | ---: |
| Wasm | unions | Random A | 0.8719× | 0.8120–0.9096 | 293.0 |
| Wasm | sand | Random A | 0.8681× | 0.8103–0.9131 | 592.7 |
| Wasm | unions | Random B | 0.7943× | 0.6683–0.8780 | 706.0 |
| Wasm | faces | Ramps | 0.9612× | 0.9429–0.9720 | 273.0 |
| Wasm | heat | Constant | 0.9176× | 0.8809–0.9696 | 2,574.8 |
| Native | topk | Random A | 0.9316× | 0.8620–0.9855 | 159.1 |
| Native | lis | Ramps | 0.9641× | 0.9294–0.9992 | 697.0 |
| Native | dijkstra | Ramps | 0.9301× | 0.8954–0.9651 | 210.9 |
| Native | chain | Ramps | 0.9441× | 0.9236–0.9740 | 104.7 |
| Native | impulses | Ramps | 0.9351× | 0.9070–0.9498 | 221.9 |
| Native | mad | Constant | 0.9711× | 0.9392–0.9938 | 10.6 |
| Native | dijkstra | Constant | 0.8792× | 0.8332–0.9416 | 355.4 |
| Native | chain | Constant | 0.9523× | 0.9280–0.9864 | 89.8 |

### WebAssembly

The [operation counters](https://github.com/veyra-lang/labs/blob/main/results/atlas-counts.json) come from a separate untimed run. They count executed Wasm instructions. A vector load may fetch several elements. The counts cannot tell us how many cycles the processor spent or how V8 lowered the code.

- **Disjoint sets.** The two random inputs require 1,123 and 1,155 path-halving iterations. Veyra executes 2,246 and 2,310 more loads than Rust respectively, precisely two per iteration. The loop writes a parent and immediately reads it back through an index. Keeping the validated parent in a register is worth testing for any equivalent loop. Stores already agree. [Veyra 1995–2021](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L1995-L2021) · [Rust 2292–2322](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L2292-L2322)
- **Sandpile.** Random A causes 2,592 topples in one in-place pass. Each changes the neighbours that later cells can see. Both implementations issue 13,984 stores. Veyra issues 18,666 loads to Rust's 15,236 even though it evaluates fewer conditions. A version that updates every cell from the old board would change the simulation. [Veyra 2141–2163](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L2141-L2163) · [Rust 2461–2486](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L2461-L2486)
- **Exposed faces.** The ramp forms a solid half of a 16³ chunk with 1,024 exposed faces. Both programs issue 15,616 loads. Veyra evaluates 44,289 conditions to Rust's 35,712. Edge predicates and checked neighbour accesses deserve inspection together. The counters do not isolate their individual costs. [Veyra 1442–1469](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L1442-L1469) · [Rust 1659–1688](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L1659-L1688)
- **Heat.** Four in-place passes update 15,376 cells. The constant board stays at zero. Veyra executes 19,974 vector operations there versus 357 on Random A. The [checked sum](https://github.com/veyra-lang/veyra/blob/a95a6a63c4b948f8551ff684a6666b68faf1f44c/compiler/engine/floatchecked.vey#L1-L41) can take its vector path when a group preserves exact addition. The counts suggest a different path. The cost of the proof and the ordered updates still needs separate measurement. [Veyra 1276–1296](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L1276-L1296) · [Rust 1467–1490](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L1467-L1490)

### Native ARM64

The [binary inspection](machine.json) matches SHA-256 digests for the measured libraries before comparing instruction sequences. A static instruction count includes branches that may never run.

- **Increasing subsequence.** The ramp passes all 32,640 pair comparisons. Both current binaries use scalar inner loops with 31 instructions in each function. The earlier Veyra binary used four-lane comparisons and a horizontal maximum. Veyra now takes 3.00–6.65 times its preview time across the four inputs. This is the strongest lead for restoring performance. The [native lowering](https://github.com/veyra-lang/veyra/blob/a95a6a63c4b948f8551ff684a6666b68faf1f44c/compiler/engine/nativevectors.vey#L271-L283) declines this combination of a variable loop bound and an array cell as the accumulator. The small gap against Rust has no confirmed cause. [Veyra 819–833](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L819-L833) · [Rust 942–959](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L942-L959)
- **Shortest paths.** Ramps and Constant visit vertices in index order. The current Veyra code keeps an index guard on the chosen row. Both libraries have vector and scalar work in the update. A compiler proof covering the entire row removes that guard in an experiment. Its timing remains open. [Veyra 889–916](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L889-L916) · [Rust 1022–1053](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L1022-L1053)
- **Matrix-chain order.** The program evaluates 5,456 splits over 496 intervals. Each split reads one contiguous cost and another 32 words away from its predecessor. Two index checks remain in the generated Veyra C. Both measured libraries contain two-lane minimum instructions. A wider reduction has to recover its setup cost on short rows. [Veyra 947–967](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L947-L967) · [Rust 1088–1111](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L1088-L1111)
- **Collisions.** The [conditional reduction](https://github.com/veyra-lang/veyra/blob/a95a6a63c4b948f8551ff684a6666b68faf1f44c/compiler/engine/floatguards.vey#L1-L47) can skip inactive groups. The Veyra binary includes two-lane division, lane testing and scalar accumulation in order. Rust has a short scalar loop. The reversal on dense input is consistent with doing more work after the group test. It does not measure that overhead in isolation. [Veyra 1245–1257](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L1245-L1257) · [Rust 1429–1444](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L1429-L1444)
- **Deviation.** Both passes still read 4,096 values when every value is zero. Rust uses the combined absolute-difference accumulation instruction `saba.4s`. Veyra uses `abs.4s` and separate addition. The 10.6 ns gap could be sensitive to machine state. The task returns the sum of absolute deviations from a truncated integer mean. [Veyra 46–61](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L46-L61) · [Rust 55–72](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L55-L72)
- **Top eight.** Random A admits 74 scores with 258 shifts. After following the Veyra entry branch, the two 86-instruction bodies have identical opcode sequences. Addresses, operands and layout may differ. The measurements do not identify a cause for this gap. [Veyra 468–492](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.vey#L468-L492) · [Rust 540–568](https://github.com/veyra-lang/labs/blob/main/bench/atlas/generated/suite.rs#L540-L568)

The [input traces](paths.json) reconstruct branch decisions with independent scalar calculations. The [full record](evidence.json) includes the four published Wasm instruction counts per highlighted task, source digests and both compiler medians. [Reproduction steps](REPRODUCE.md) separate report verification from local binary inspection.

## What the evidence supports

The [protocol](https://github.com/veyra-lang/labs/blob/main/bench/atlas/protocol.json) uses 21 rounds and 800 paired bootstrap resamples. Each implementation gets a fixed batch size after calibration to about 7 ms. The two drivers [rotate and reverse the order](https://github.com/veyra-lang/labs/blob/main/bench/atlas/wasm-run.mjs#L52-L92) and [time the native calls](https://github.com/veyra-lang/labs/blob/main/bench/atlas/native-run.c#L107-L143) after checking all fixtures. The [first 0.2.1 attempt](https://github.com/veyra-lang/labs/blob/main/bench/atlas/history/version-0.2.1-first/README.md) failed the 1 ms batch floor for Python top eight. All four reports were retained and the entire experiment repeated. The selected ratio and the median of paired round ratios disagree on direction in 9 Wasm and 48 native cells.

Against the older Veyra preview, 290 WebAssembly cells improved and 34 regressed. Native had 256 improvements and 53 regressions. The remaining intervals include parity. The [native adapters](https://github.com/veyra-lang/labs/blob/main/bench/atlas/native-glue.mjs#L1-L31) expose the same external call shape. The preview passes a state and output pointer internally. The current module returns a scalar directly. Their difference includes calling overhead.

The measurements come from one Apple M3 Pro running Node 25.9.0 with V8 14.1, Apple Clang 17 and Rust 1.99.1. Rust uses optimization level 3, fat link-time optimization, one code generation unit and either Wasm SIMD or the native CPU target. The [generated programs](https://github.com/veyra-lang/labs/blob/main/bench/atlas/README.md#reading-the-result) share a common algorithm. Hand-written libraries, rendering, application startup and other machines require separate tests.

The [independent checks](https://github.com/veyra-lang/labs/blob/main/results/atlas-review/README.md#check-for-benchmark-specific-behaviour) cover identifier changes, declaration order, changed capacities and 57,456 extra calls. No tested rename changed code. Only 20 of 54 Wasm optimization labels and 18 of 36 native labels also occurred in the separate application sample. Many paths still need broader coverage. The strict floating-point check recorded 5,496 differences in the bits of arithmetic NaNs. Where a protocol needs identical bytes, define the NaN encoding first.

## Recheck the comparison

Run these commands from the Labs repository root using the dependencies in the [benchmark guide](../../bench/atlas/README.md). Nothing in this sequence records new timings.

```sh
python3 -B bench/atlas/verify.py
python3 -B bench/audit/verify_record.py
python3 -B bench/audit/rejected_series.py
python3 -B bench/audit/comparisons.py
python3 -B bench/audit/compare_releases.py
node bench/audit/compare-releases.mjs
```

The comparison checks all 240 older intervals, all 960 current rows, the [source spans](references.json) in each pair and the input-dependent work. The release check compiles the suite with the archived 0.2.0 and current 0.2.1 compiler and compares standard Wasm sections, the generated C and the measured library digests. Native library digests identify the recorded builds. A fresh build on another toolchain can differ.

To inspect the native instruction sequences on macOS, keep the exact libraries and generated C in `.tmp/atlas`. The optional check rejects libraries whose bytes differ from the run record.

```sh
for entry in before veyra rust
do
  otool -tvV ".tmp/atlas/$entry.dylib" > ".tmp/atlas/$entry-arm64.s"
done
python3 -B bench/audit/disassembly.py
```
