# Veyra 0.4.0 checkpoint

[Run the delivery example](../examples/dispatch/run.vey) · [Language](https://github.com/veyra-lang/veyra/tree/11636ed125bb7983afefc65a0d78d0e632b2c74b) · [Engine](https://github.com/veyra-lang/engine/tree/c70d5998ff84d5c1929796062efa3ad83e8c621b) · [Game timings](play/README.md) · [Design review](review.md)

The source build includes checked source runs and tests, explicit wrapping arithmetic, precise fault locations, a multi-error interface, typed records and variants in storage, vectors, optional integers, wide words, exhaustive matches, module imports and numeric buffer algorithms. See the [language guide](https://github.com/veyra-lang/veyra/blob/11636ed125bb7983afefc65a0d78d0e632b2c74b/docs/language.md) for the supported types and the [compiler interface](https://github.com/veyra-lang/veyra/blob/11636ed125bb7983afefc65a0d78d0e632b2c74b/compiler/README.md) for host contracts.

## Checks and limits

| Control | Result | How to inspect |
| --- | --- | --- |
| Integer checks | 57,344 calls including 16,286 traps | [Generated programs](checked.mjs) |
| Row updates | 20,736 trials, 3,645 traps. A single changed member produces the same 231 bytes as a direct write. | [Measurements](evidence/column-writes.json) |
| Neighbor reads | 1,239 programs and 29,736 trials | [Loop tests](evidence/loop-windows.json) |
| Aliases and counters | 2,286 programs and 41,148 calls | [Guard tests](evidence/extra-guards.json) |
| Stateful actions | 720 programs, 17,280 ordinary inputs and 69,120 metered inputs | [Generator](lowering.mjs) and [results](evidence/lowering.json) |
| Budget exhaustion | All globals and memory match across 183,380 trials | [Recordings](evidence/game-fuel.json) |
| Cards and routes | 3,000 states, 1,600 paths and 640 navigation snapshots | [Replay log](evidence/replay-checks.txt) |
| Editor and language clients | 448 supported verdicts matched and 21 unsupported forms were rejected | [TypeScript control](../tools/tsv-compat.mjs) |
| Engine | 471 tests and 20 verification stages. Six macOS applications matched their recorded replays and Metal frame checks. | [Local suite](evidence/engine-local.json) and [exports](https://github.com/veyra-lang/engine/blob/c70d5998ff84d5c1929796062efa3ad83e8c621b/manual/verified-compiler.json) |

The raw clocks in the replay log were collected during correctness testing. For comparisons use the [game experiment](play/README.md), [twelve original programs](../bench/heldout/README.md) and [sixteen additional programs](../bench/independent/README.md). The [offline model tasks](../bench/exam/README.md) measure specific prompts and models.

Arithmetic NaNs can have different bit patterns across targets. The [strict control](../results/atlas-review/numeric-strict.json) retains these differences. If a protocol needs a single representation, [canonicalFloatBytes](float-wire.mjs) produces a copy. Raw game snapshots retain their original bytes.

### Measurement stability

The [dispersion test](speed/quality.py) divides the upper quartile by the lower quartile of each timing series. A file fails if more than 10% of its series exceed 1.5 or any one exceeds 2.5. The two 12-program files form one group. The six 16-program files form a second group. A failed file requires a repeat of its entire group. [All rejected groups for this checkout](speed/contention) remain available. From the Labs checkout run `python3 -B validation/speed/series.py` to repeat those decisions. The test does not use the identity of the winner.

### Rover Rally 2.9.0

The shipped [simulation](../web/rover-pack/files/rover.wasm) matches a fresh build of the [vector source](../web/rover-pack/sim) with Veyra 0.4.0. The 2.9.0 client and server both use fingerprint `10628840b8dd8352`. This fingerprint covers the host rules as well as the module. The [earlier 2.8.0 recording](evidence/replay-checks.txt) used `6352b3c7586aa724`. Keep the older [module](frozen/rover-2.8.0.wasm) for replay comparisons. Build candidates to a separate output path.

```sh
mkdir -p .tmp
node web/rover-pack/sim/build.mjs --out=.tmp/rover-candidate.wasm
node --test tests/rover-compiler.test.mjs tests/optimization-metered.test.mjs
```

[The longer replay](rover.mjs) compares 150 snapshots on five tracks, from one rover up to 201. It restores each recording from tick 1,200 and compares the final bytes at tick 3,600. The [network tests](../tests/rover-online.test.mjs) check the actual shipped fingerprint.

## Reproduce across the three repositories

The timing runs used the [recorded Engine revision](frozen/11636ed/engine.lock.json). The [release lock](../engine.lock.json) includes updated manual links and two browser test fixes. The checkpoint compares both lists of source hashes and rejects changes to the runtime.

Use a POSIX host with Node.js 22.18 or later, Git, Python 3.11 or later, a C11 compiler and the locked dependencies. Begin in this Labs checkout. Keep full Git histories for earlier sources. Use a workspace with free sibling names `engine` and `veyra`.

```sh
npm ci --ignore-scripts
npm ci --ignore-scripts --prefix web/rover-server
git clone https://github.com/veyra-lang/engine.git ../engine
git -C ../engine switch --detach c70d5998ff84d5c1929796062efa3ad83e8c621b
npm ci --ignore-scripts --prefix ../engine
git clone https://github.com/veyra-lang/veyra.git ../veyra
git -C ../veyra switch --detach 11636ed125bb7983afefc65a0d78d0e632b2c74b
python3 -B validation/checkpoint.py --full
```

Omit `--full` to check only the game experiment, including the archived programs and the public host API. The runner uses a temporary directory and the recorded compiler images. It never overwrites game assets. To check the original native bootstrap too, follow the [build instructions](https://github.com/veyra-lang/veyra/blob/11636ed125bb7983afefc65a0d78d0e632b2c74b/CONTRIBUTING.md).

The [CLI receipts](../tools/native-npm/releases/0.4.0) cover six binary targets. The macOS x64 check used Rosetta. The separate [guest checks](evidence/guest-checks.json) cover Linux and Windows command-line behavior under emulation. The hosted CI matrix also builds the compiler from source on Windows.
