# Engine simulation, planned after freezing bf2b997

This comparison uses the actual 2D starter project in Veyra Engine. The compiler commit is bf2b997801b0f08912a8f7074eb4bc764ea5943f and its Wasm has SHA-256 424604015b6fc213dcd788124467bae40d23f252e8f00a832b78d2a9ed7e2cbb. Preserve this first measurement if later changes are informed by the results. The project has already been used for language and replay testing. The competing implementations and timings are new.

Use the original rules, motion module, world, parameter values and generated control definitions. Compare the full simulation including collisions, random placement, outcomes, movement and events. No rendering, script callbacks, UI reads, command generation or network traffic are part of the comparison. The native test measures the module ABI and the web test uses direct Wasm entry points. For each language the same host calls the public step function once per command. No implementation gets a batch entry point, precomputed positions or a table of results. The participants cannot see future commands.

Implement the rules in C++20 and Rust. Preserve the update order, exact binary32 operations without multiply-add contraction, column layout, and 128-entry event history. Compile C and C++ with the same Clang, -O3 and local CPU selection for native ARM64. Use Clang -O3 with SIMD and bulk memory for Wasm. Use Rust at opt-level 3, fat LTO, one code generation unit and local CPU or SIMD128 respectively. Include ordinary Veyra and Veyra with arithmetic checks. On the web include the stock Engine build with its per-tick budget set by the host. Report this last profile separately because it meters untrusted work. No alternate flags or code paths based on the game, inputs or results.

Use all three recordings, truncated at the first terminal state.

* The built-in player, seed 1.
* No keys pressed.
* Every 30 ticks choose a new five-bit command using xorshift32 (13, 17, 5), starting at 341217. Include opposed keys and simultaneous controls.

Start each recording from a fresh initialized game. Match the simulation to the Engine at tick zero and after every tick, including all globals, all array words, event history, unused slots and generator state. Check the same bytes again after each timed batch. Keep binary32 sign bits. The observer and reset are outside the clock. The host times the entire sequence of commands, including call overhead, and divides the sum by the number of replays. The server and all other projects are out of scope for these numbers.

Run the Wasm modules in Node 22 and 25, and the native libraries in a single C driver. For every recording and host, double a common number of replays until the fastest median of three batch probes reaches 2 ms. Use 10 warm-up and 40 measured rounds. Rotate the first language, alternating forward and reverse cycles. Keep all timings and calibration probes. If any host fails the [pre-existing dispersion check](../speed/quality.py), save all three and repeat the entire group. Report individual times, geometric and arithmetic means of time ratios and the ratio of sums. Do not combine web and native runs into one score.
