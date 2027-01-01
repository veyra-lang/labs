# One game on three hosts

[Protocol](protocol.md) · [Original compiler](first/summary.json) · [Current build](results/summary.json) · [Host API check](host.mjs) · [All budget boundaries](interrupt.mjs)

The 2D Engine starter runs the same three input recordings in Veyra, C++ and Rust. For the first measurement we froze Veyra at `bf2b997`. The results guided compiler changes. The repeat with `11636ed` therefore measures regression performance on known programs. All nine implementations match all 1,961 words after reset and every tick, including signed zeros, unused slots and the event ring. The three recordings cover 2,254 states per implementation. The player won at tick 1,204 with state hash `27267b29`.

## Time relative to C++ and Rust

Divide the median time per recording by that of the opponent, then take the geometric mean of the three ratios. For example, 0.906 means 9.4% less time for the same work. The comparisons use one Apple M3 Pro, 10 warm-up rounds and 40 measured rounds. The [paired intervals](results/summary.json) concern variation during this test. They give no guarantee for other games or devices.

| Host and profile | Against C++ | Against Rust | Faster recordings vs C++ |
| --- | ---: | ---: | ---: |
| Wasm, Node 22.22, ordinary | 0.906 | 0.843 | 3/3 |
| Wasm, Node 25.9, ordinary | 0.851 | 0.817 | 3/3 |
| macOS ARM64, ordinary | 0.673 | 0.661 | 3/3 |
| Wasm, Node 22.22, checked integers | 1.281 | 1.192 | 0/3 |
| Wasm, Node 25.9, checked integers | 1.167 | 1.120 | 0/3 |
| macOS ARM64, checked integers | 0.688 | 0.676 | 3/3 |
| Wasm, Node 22.22, Engine with fuel | 1.386 | 1.289 | 0/3 |
| Wasm, Node 25.9, Engine with fuel | 1.262 | 1.210 | 0/3 |

C++ and Rust have no equivalent work meter in this comparison. The Engine row includes the host resetting the budget every tick. The ordinary build has a different contract. The measured operation includes a call per command, movement, collisions, random placement and events. It excludes rendering, player decisions, resets and inspection. See the [actual sources and flags](results/build.json). The native builds of Veyra and C++ both use Clang with the same CPU selection. Veyra emits C11 first. The first ordinary ratios against C++ were 1.486, 1.224 and 0.981 for these hosts.

## Host overhead

The separate test times the public `Simulation.step` API, including state and event checks. It holds the original Wasm modules constant, alternates the two JavaScript hosts and checks each tick before timing. For the winning replay with fuel, the median dropped from 401.385 to 302.328 µs on [Node 22](host/22.json) and from 364.083 to 267.393 µs on [Node 25](host/25.json). These timings cover a whole recording. They cannot be added to the compiler improvements.

## Failure behavior

[The interruption test](../evidence/game-fuel.json) restarts the real game from the same memory and globals before each attempted command. It tries two negative budgets and every value from zero through one more than the required fuel. Both integer policies match the reference on 183,380 trials, including 174,364 stops. No assumption about the speed of a failed step is needed.

Use [the checkpoint runner](../README.md) to reproduce the comparisons. The raw measurement files and build receipts remain beside each summary. Rebuilding native libraries requires the Apple ARM64 toolchain, Rust with the Wasm target and Zig specified in the receipt. The runner verifies the native records and executes the Wasm controls. Native timings require a new run of `build.mjs` and `run.mjs`.
