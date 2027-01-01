# Sixteen programs on three input streams

[All measurements and losses](measurements.md) · [Protocol and task IDs](protocol.md) · [Raw recordings](series) · [Build and timing identities](series.json)

The [previous twelve](../heldout/README.md) motivated new compiler optimizations. This experiment asks whether those changes carry over to different algorithms. The repository fixes the protocol in `5a6ad60`, implementations in `97af282` and the original measurements in `3adf0a5`. Keep the two stages distinct.

* **First trial with 0d039ba.** With Node 22 on random data the ordinary build took 0.904 times the C++ time and 1.153 times the Rust time by geometric mean. The one-pass ratios were above one for both. The checked build was behind both on every stream by geometric mean. Those results motivated more compiler work.
* **Repeat with 4d7a5ed.** After changes including inlining scalar calls, tracking index bounds and vectorizing some reductions and byte scans, the ordinary build took 0.500 to 0.577 times the C++ time and 0.585 to 0.712 times the Rust time by geometric mean. The checked build took 0.558 to 0.667 times the C++ time. All six one-pass ratios were also below one for both builds against C++ and Rust. Individual losses include flooding a room and accumulating the channels. These are now regression results.

The JavaScript, C++ and Rust programs are unchanged between stages. The verifier pins the opponent binaries and flags, all sources and the input and output checks. The first compiler remains under [series/0d039ba](series/0d039ba). The active one comes from the Labs compiler lock. Measurements on this Apple M3 Pro describe steady-state computation. No distribution or whole-game frame rate follows from them.

The C++ debug string tables in the published copies use a neutral build directory. Each entry in [the index](series.json) keeps the original recording hash and the separate `publishedHash` of the files as distributed. Run `python3 -B tools/check-benchmark-paths.py` in a full Labs clone to verify that every change is confined to a local path. The timing data and executable instructions are unchanged.

## What was measured

The same process runs all five candidates on a single stream. Compare both the return value and every byte of the inputs and scratch arrays. A second call catches dependencies on the previous contents. The wide correlation also has an independent BigInt oracle. The timed batches repeat on the same input with no host work inside the program.

Each stream has ten warmup rounds and forty measured rounds per implementation. Calibration uses the median of three probes and a 2 ms target. The record includes every calibration trial, every batch size, wall-clock samples, load averages and the version of Node and V8. All five implementations start equally often. For the repeat we retained both earlier attempts under heavy load separately in the local audit. We repeated the six runs together if the third to first quartile ratio exceeded 1.5 in more than 10% of the series in any record, or exceeded 2.5 in any one series. Every accepted record passed that check. The busy host was shared with other work. The load average was still high at the start of some runs.

## Reproduce

From Labs, first build Veyra in a sibling checkout of the locked language commit. Keep Rust with its wasm32-unknown-unknown target, Zig and two versions of Node available. Replace the two Node command names below with their actual paths. Use new output paths for new recordings.

```sh
node bench/independent/verify.mjs
node bench/independent/readout.mjs
mkdir -p .tmp
node bench/independent/build.mjs .tmp/compiled ../veyra zig
mkdir .tmp/trial
for stream in random ramp runs
do
  if [ "$stream" = ramp ]
  then
    first=25
    second=22
  else
    first=22
    second=25
  fi
  for version in "$first" "$second"
  do
    "node$version" bench/independent/run.mjs .tmp/compiled "$stream" ".tmp/trial/$version-$stream.json"
  done
done
```

The stored order for ramp starts with Node 25. Use the identical toolchains from the build receipt to reproduce file hashes. To preserve another full series, use `save.mjs` with a new ID, build directory, timing directory and path to the compiler Wasm. Append the printed receipt to `series.json`. Keep the Wasm alongside a superseded series. Run `node bench/independent/readout.mjs --write` and both verifiers. The pinned calibration, workload definitions and controls belong to this benchmark. A different protocol needs its own series.
