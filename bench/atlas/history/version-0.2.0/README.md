# Veyra 0.2.0 · saved measurements

The [verification archive](verification.zip) holds the four unfiltered reports, the compiler used for the runs, the task generator and the independent review. This is the first full measurement after the calibration pilot. It is retained so a compiler update cannot erase a previous result. The host was an Apple M3 Pro. The WebAssembly host used Node.js and V8.

| Target | Observations | Veyra faster | Unclear | Rust faster |
| --- | ---: | ---: | ---: | ---: |
| WebAssembly | 480 | 424 | 50 | 6 |
| Native | 480 | 289 | 180 | 11 |

Each row counts the same 120 tasks on four input pairs. These counts describe the runs on that machine. The interval is for one task and input pair. Some verdicts vary between pairs. See `results/atlas-review/cross-input.csv` inside the archive for the full timings and the other languages.

## Check the archive

SHA-256 of `verification.zip`

```text
fc5bb1db05dad5934967ac76dab466b55a3ae214025d08e83b781856cb8035cc
```

Extract into an empty folder. From that folder run the following with Python 3.10 or later. These commands recompute the comparisons from recorded observations without running any archived executable.

```sh
python3 -B bench/atlas/verify.py
python3 -B bench/audit/verify_record.py
```

The run passed 120,960 timing and 480 reference checks. Its scope was the listed programs. A later test outside this suite found a native ARM64 compilation failure for some population-count loops. See the [regression test](https://github.com/veyra-lang/veyra/blob/a95a6a63c4b948f8551ff684a6666b68faf1f44c/tests/host/population.py) and [fix](https://github.com/veyra-lang/veyra/blob/a95a6a63c4b948f8551ff684a6666b68faf1f44c/releases/0.2.1.md). Use a current compiler for new projects.
