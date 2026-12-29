# What to investigate next

This prioritization is specific to the four reports identified in `summary.json`. Every suggested change is a hypothesis. A label records an emitted plan. Only a separate, untimed branch count or profile can tell which path ran and where time went. No timing driver, compiler argument or compiler source was changed for this assessment.

## Repeated losses

1. **Native matrix-chain cost** is the strongest candidate for follow-up. Rust took less time on all four distributions and all four interval upper endpoints are below one. The gap was about 76 to 173 ns per call. Native reports bounds proofs. WebAssembly also reports a reduction, gathers and a dynamic range. Inspect native code for the changing trip count, the strided cost table and the minimum reduction. Try a general interval dynamic-programming loop on unfamiliar table dimensions, including tiny inner ranges, before considering a compiler change.
2. **WebAssembly union and find** loses on both random draws but wins on ramps and constants. Path halving changes future parent reads. The index-fill label only describes initialization. Count visited parents, merges and early exits separately. Use valid chains, a star and duplicate-heavy edges for an untimed differential check. Preserve all path updates and dependency order.
3. **WebAssembly sand redistribution** loses on both random draws and the ramp, despite a four-input geometric mean above one. The all-zero first array gives the sweep no topplings. The compiler emits grouped conditions. Compare work on alternating active cells, single avalanches and sparse islands. A valid improvement must retain the in-place top-to-bottom, left-to-right update and every boundary write.
4. **Native Dijkstra and top-eight selection** each lose clearly twice. In Dijkstra, compare costs of the first-minimum search, visited mask and relaxation independently. Keep lowest-index ties. In top-eight, count replacements and shifts under ascending, descending and repeated scores. Test several values of k, including incomplete vector widths.
5. **Native absolute deviation** loses clearly on ramps and constants. The absolute gap on those two inputs is about 11 to 29 ns. Inspect both passes of the signed absolute-distance reduction, including a non-integral mean. Prioritize after larger, repeated gaps.

## One-input reversals

| Case | What changes | Next observation |
|---|---|---|
| WebAssembly heat | The constant case reverses three gains. All interior cells stay zero. | Compare the four sweeps with the terminal sum using the same launch order. Keep the data dependency on the previous cell. |
| Native collision impulses | The ramp reverses gains elsewhere. The ramp has adjacent, nearly equal positions and usually descending velocities. | Count active lanes and fallback frequency. Test near the strict contact boundary with both velocity orders. |
| Native distinct bytes | Constant data repeatedly addresses the same bit. | Separate setup from repeated membership tests. Vary cardinality and run length independently. |
| Native envelope | The constant case stays on a highly predictable attack or decay path. | Compare alternating signal levels and slow decays. A reordering would change the recursive state. |
| Native simulated cache | Only the second random draw has a Rust interval entirely below one. | Repeat across independent runs and vary index conflicts. Do not infer a CPU cache effect from a software model. |
| Native inventory | The second draw has a Rust interval below one. | Record orders and shortages on bursty and quiet demand. Recheck the position of the reorder step. |

## Defer until replicated

WebAssembly gradient is the one geometric mean below one, approximately 0.999537. Every individual interval includes parity. The native longest-common-subsequence result has a much lower mean of about 0.929, yet all four intervals include parity. Inspect measurement dispersion, frequency scaling and binary layout before attributing either result to an optimization. The remaining small deficits in `RUST-LOSSES.md` also lack a decisive input. The ranking of follow-ups would change with an application's actual call frequency.

For each proposal, record a fresh distribution and an unrelated program before changing the compiler. Compare the original and new builds on all four published inputs and the reserved inputs. Check exact state, trap prefixes and generated-code size first. Use a new independent timing run for a speed claim, keeping negative results and fallback cases visible.
