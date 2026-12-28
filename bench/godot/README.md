# Measure Veyra functions in an exported Godot game

Run the following commands at the root of the repository after `npm ci`. Use an official 64-bit Godot 4.8 editor and a local C compiler. Replace the editor path as needed. The macOS export step also needs the matching export template installed in the editor.

```sh
node bench/godot/verify.mjs
node bench/godot/run.mjs /Applications/Godot.app/Contents/MacOS/Godot
```

The runner builds in a fresh directory under `.tmp`. It exports a locally signed game and starts it headlessly. Its first line identifies the study folder. The raw report is saved beside that folder. Add `--record` to replace `results/godot.json` with the new release measurements. Use `--editor` to exercise the code without an export template. An editor run cannot replace release measurements.

The typing and arithmetic differences matter. GDScript calculates with signed 64-bit integers. Veyra uses signed 32-bit integers. The inputs restrict these tasks to a range where the results are identical. Each implementation must match on all four sets, including the output buffers. A separate JavaScript program recomputes 32 answers independently.

`work.gd` uses typed methods and packed arrays. `work.vey` produces two GDExtensions through the Studio builder, one with the default three-million-unit budget and one without metering. Both retain memory checks. The release executable includes all three. `study.gd` calls them in a rotating order. All timed code runs inside the released application. Native library compilation, process startup, scene import and rendering are excluded.

The first row includes a GDScript loop and 4,096 calls. The second keeps the loop behind one call and uses data already inside each runtime. The last begins with two Godot PackedFloat64Array inputs and returns a fresh PackedFloat64Array. GDScript reads the host arrays directly. Both extensions validate and copy the inputs and copy their output. These costs can matter more than the arithmetic.

Samples are elapsed microseconds per calibrated batch. Divide each by its batch size and multiply by 1,000 for nanoseconds per complete task. Each candidate starts seven of the 21 rounds. The published intervals use 800 paired bootstrap samples of the same rounds. They measure variation in this run on this machine. Only the last of the four seeds is timed.

The full [integration check](../../tools/godot-test.mjs) also exercises typed and dynamic method dispatch, 1,024 instance lifetimes, six game recordings, individual and grouped commands, seeking and edited mesh export.

```sh
node tools/godot-test.mjs /Applications/Godot.app/Contents/MacOS/Godot --release --capture
```

Omit `--capture` to run headlessly. Without `--release` it uses the editor binary as the game runtime.
