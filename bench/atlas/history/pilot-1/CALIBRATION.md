# Transition from the archived timing protocol

The stored run is identified by the four report hashes in `summary.json` and the compiler, input and binary hashes in `full.json`. Its sample sets remain unchanged. The supplementary `short-batches.csv` includes all 20 cells whose median time per call multiplied by the batch size was below 1 ms. That threshold is an after-the-fact diagnostic. No observations were removed.

The 20 cells span thirteen native tasks on the constant distribution. Six are current Veyra, four Rust, four C++ and six the earlier Veyra compiler. For the matrix product they include all four interleaved implementations. The recorded batch sizes are 185, 19, 2 and 13, respectively. Their approximate median batch durations are 0.509, 0.090, 0.023 and 0.044 ms. A short elapsed time alone cannot identify its cause. Recalibration should be applied consistently to every task, target and distribution.

## What a future protocol needs to record

1. Give the new protocol a distinct identifier and independently checked settings. Preserve the existing runner, calibration description and original data under their original hashes.
2. Before measuring, specify the target duration, minimum acceptable duration, maximum repetitions, calibration attempts, clock, time units and stopping rules. Record the observed repetitions and elapsed nanoseconds for each attempt, including unsuccessful ones. If the run cannot meet the floor, report that condition explicitly.
3. If one cell is retried or a round repeated, keep its original value, input order, paired candidate observations and reason. Define the decision rule in advance. Do not select the faster of two runs.
4. Retain all measured batch lengths and raw counts. If the batch can change within a task, store a count per sample. Report the two statistics separately when the ratio of medians and the median of paired ratios disagree.
5. Run the same workload controls before and after the timing series, verify the binary identity and preserve both the current and comparison compiler results.

## Validator changes

- `bench/atlas/report_contract.py` currently checks 21 rounds at a 7 ms target, or five rounds at 0.64 ms for a smoke run. It pins the native C and Rust arguments, execution order, three-decimal nanoseconds per call, a positive integer batch and a cap of 500,000 except for Python. Add a separate validator for any new schema. A change to the calibration algorithm alone does not require relaxing the flag checks.
- `bench/atlas/verify.py` recomputes positive sample statistics, input digests, the 800 paired bootstrap samples and both intervals. A variable batch requires reconstruction of nanoseconds per call from paired elapsed times and repetition counts. Validate the calibration log and every retained attempt independently.
- `bench/audit/check_atlas.py` checks current files, binary hashes and the local build manifest. `bench/audit/atlas_readout.py` currently derives a typical batch duration from one batch size and the median per-call time. With variable lengths, use the median of actual elapsed durations instead.
- The build records the runner sources in `artifacts.files`. A changed runner must have a fresh digest set. Keep separate paths and checksums for both measurements. Use the existing case IDs and exact input bytes for comparability.
