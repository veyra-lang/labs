# Does the advantage hold on different inputs?

[All results](https://veyra-lang.github.io/veyra/benchmarks/) · [Timings and intervals for every case](cross-input.csv) · [Where Rust took less time](RUST-LOSSES.md) · [How to reproduce](../../bench/audit/ATLAS-CHECKS.md)

The December 28 run with Veyra 0.2.1 compared 120 programs on each of four input pairs. These are 480 observations of task and input combinations on each target. There are 120 distinct tasks. The web tests ran in Node.js with V8 on one Apple M3 Pro. A microbenchmark measures a repeated operation with prepared input. It cannot establish the frame rate of a game or the latency of a service under load.

## Results against Rust

Each entry is the number of tasks with the lower 95% confidence bound above one, an interval touching or crossing one, or the upper bound below one. The ratio divides the Rust median by the Veyra median. A value above one favours Veyra.

| Input | Target | Veyra faster | Unclear | Rust faster | Median ratio |
| --- | --- | ---: | ---: | ---: | ---: |
| [Random A](../atlas.json) | WebAssembly | 103 | 15 | 2 | 1.351 |
| [Random B](../atlas-repeat.json) | WebAssembly | 88 | 31 | 1 | 1.321 |
| [Ramps](../atlas-ramp.json) | WebAssembly | 106 | 13 | 1 | 1.326 |
| [Constant](../atlas-flat.json) | WebAssembly | 106 | 13 | 1 | 1.449 |
| [Random A](../atlas.json) | Native | 64 | 55 | 1 | 1.129 |
| [Random B](../atlas-repeat.json) | Native | 56 | 64 | 0 | 1.145 |
| [Ramps](../atlas-ramp.json) | Native | 73 | 43 | 4 | 1.137 |
| [Constant](../atlas-flat.json) | Native | 70 | 47 | 3 | 1.132 |

Across 480 task and input pairs, the totals are **403 / 72 / 5** in WebAssembly and **263 / 209 / 8** in native code (Veyra faster / unclear / Rust faster).

A stricter question is whether a result holds in **all four runs**. Veyra has the lower median in 107 WebAssembly tasks and 75 native tasks on every input. Requiring all four intervals to exclude parity reduces those counts to **82 and 52**. The four-input geometric mean favours Veyra on 120 and 93 tasks. Relying on that last statistic alone would hide some losses. The intervals are individual and unadjusted for multiple comparisons.

Across the four reports the median of the individual round ratios and the ratio of medians disagree on direction in 9 web and 48 native comparisons. [The summary](summary.json) retains these sensitivities.

## Check for benchmark-specific behaviour

- **Problem definitions.** [The inspection](../../bench/audit/ATLAS-INSPECTION.md) describes the operation and alternative calculation for every task. Timings use implementations translated from a common subset. Other idiomatic implementations or libraries can behave differently.
- **Fresh inputs.** [The correctness run](correctness.json) includes the four published pairs, eight extra byte-based pairs and four sets of off-grid floating inputs. It compares all eight visible arrays after execution and after a repeated call. Enlarged arrays have guarded tails. There were 57,456 calls, 459,648 array comparisons, 51,072 guard checks and zero recorded failures. An additional 1,440 native Go outputs were checked without inspecting Go scratch storage.
- **Source dependence.** Function and buffer renaming preserved the WebAssembly bodies, corresponding native code and optimization labels. Reordering declarations also preserved the checked code. Growing buffers by 79 entries changed the labels for one WebAssembly task, `intervals`. Its checked results and memory still matched. These controls can reveal dependence on names, order and sizes. They cannot rule out every possible specialization.
- **Use outside the suite.** [The application sample](application.json) records optimization labels on other code. It found 20 of the 54 WebAssembly labels and 18 of 36 native labels outside the suite. Of the 24 WebAssembly labels appearing on only one benchmark, four appeared outside it. The corresponding native result was six of 19. Emission of a fast path does not tell us how often its runtime guard succeeds. Review rare optimizations before extending them.
- **Measurement.** [The calibration protocol](../../bench/atlas/protocol.json) records three probes per attempt and fixes each batch size before the 21 measured rounds. No median timed batch fell below 1 ms. The [first run](../../bench/atlas/history/pilot-1/REVIEW.md) had 20 such cases. An [earlier complete 0.2.1 series](../../bench/atlas/history/version-0.2.1-first/README.md) also failed the floor on one Python batch median. All four files from that attempt remain available. No individual timed round was removed.

The checks found no dependency on the tested benchmark identifiers. This is bounded evidence. The compiler has been developed with these cases visible, so this suite alone is a weak predictor of new applications. Use [the independent generator](../../bench/audit/README.md) with fresh seeds and report slower cases too.

## A counterexample to byte identity

A separate [numeric check](numeric.json), repeated in [strict mode](numeric-strict.json), compared 19,549,280 bytes. It found no differences in finite value bits, signed zero, infinity, NaN classification, direct copies, integer results or traps. It did find 5,496 differences in the encoding of arithmetic NaNs. Floating-point operations can produce a NaN with a different sign or payload. Programs that hash raw floating-point buffers or send them over the network can observe that difference.

Generated test [1579204061](optimizer-1579204061.json) had 39 failing comparisons. Generated test [20948194](optimizer-20948194.json) had 41 failing comparisons. Together they made 7,776 comparisons. Every observed differing value was a NaN encoding. Both strict reports remain failures. We also [recovered a difference in the original input bytes](input-history/README.md) and reran both compiler versions with both representations. Both versions recorded the same failures on matched inputs. For bit-identical protocols, agree on one representation for arithmetic NaNs before serializing.

## Recheck locally

```sh
python3 -B bench/atlas/verify.py
python3 -B bench/audit/verify_record.py
```

The first command validates all 120,960 timed observations and the reference answers. The second matches the record to the compiler, regenerates the tables and checks the negative results. Neither command reruns a benchmark. Follow [the build instructions](../../bench/atlas/README.md) to repeat the timings.

The following optional commands use a trusted local C compiler and a fresh output directory. The final three are expected to exit with an error on the recorded host. Keep their JSON output. A different processor or compiler can choose other NaN encodings.

```sh
mkdir numeric-run
node bench/audit/numeric-contract.mjs --out=numeric-run/numeric.json
node bench/audit/numeric-contract.mjs --all-bits --out=numeric-run/all-bits.json
node bench/audit/run.mjs --payloads --seed=1579204061 --out=numeric-run/first.json
node bench/audit/run.mjs --payloads --seed=20948194 --out=numeric-run/second.json
```
