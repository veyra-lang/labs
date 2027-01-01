# How much memory does a particle burst need?

For 1,024 active fragments, the fixed pool reserved **4,194,400 bytes** and the growing pool reserved **32,768 bytes**. That is 4,161,632 fewer reserved bytes, or 99.22%, for the same live state. Both reached **4,194,400 bytes** when the pool filled. Clearing retained that capacity. Reset released the growing pool.

**Actual native memory was different.** With those first 1,024 particles, the median resident process sizes for Veyra were 1,523,712 bytes with fixed capacity and 1,474,560 bytes with growing capacity. The gap was 49,152 bytes. Reserving space and placing physical pages in memory are separate events. The median whole-process peaks were 5.42 MiB fixed and 6.55 MiB growing. A percentage reduction in reserved bytes must never be treated as the same reduction in resident memory.

All implementations use eight signed 32-bit words per fragment and follow the same capacity rule. They therefore need the same live bytes and the same logical capacity at each step. This exercise measures the consequences of the storage policy and runtime around that data. It cannot establish a universal language ranking.

**Decision for a game.** For a strict maximum and no pool growth during play, reserve fixed storage before the first frame. If most runs use a small fraction of a large limit, use a growing pool and keep it through repeated bursts. Clear between nearby encounters. Reset at a level boundary if keeping the largest buffer is no longer useful. A reset can free the logical buffer while the process still retains pages.

[Reproduction instructions](../bench/memory-lab/README.md) · [Machine-readable report](../results/memory-study.json) · [All measured rows, CSV compressed with gzip](../results/memory-frames.csv.gz)

## The workload

The particle emitter is independent of drawing and audio. Each fragment has an ID, horizontal and vertical positions, two velocity components, remaining lifetime, energy and colour. A fixed update applies wind and gravity, wraps the horizontal position, bounces off vertical bounds, expires fragments and compacts survivors in order. New bursts reuse the active array.

The tape contains 44 checkpoints, including 26 movement updates. A first wave creates 1,024 particles. Short-lived bursts force growth, including an expiry in the middle of the array. A peak brings the population to 131,075. Then particles expire, capacity gets reused and a reset is followed by 2,049 fresh particles. The extra three slots beyond a power of two deliberately expose page rounding.

Each child acknowledges a command with its active count, capacity, an order-sensitive checksum of **every active word** and storage counters. A separate tuple-based Python simulation derives the expected values. The checksum is a 31-bit regression signal. It can collide and does not attest to every unused byte.

## Live data, reserved storage and linear memory

Values below are bytes. Fixed and growing columns describe the particle storage alone. WebAssembly columns measure the entire live instance’s linear memory using the growing policy. The latter can include a stack, allocator structures and unused space in the final 65,536-byte page. It excludes the host, executable code and compiler.

| Checkpoint | Active | Live | Fixed | Growing | Veyra Wasm | Rust Wasm |
| --- | ---: | ---: | ---: | ---: |  ---: | ---: |
| Create | 0 | 0 | 4,194,400 | 0 | 0 | 1,114,112 |
| Initial burst | 1,024 | 32,768 | 4,194,400 | 32,768 | 65,536 | 1,179,648 |
| Add 64 | 1,088 | 34,816 | 4,194,400 | 65,536 | 65,536 | 1,310,720 |
| Add 961 | 2,049 | 65,568 | 4,194,400 | 131,072 | 131,072 | 1,310,720 |
| Compact survivors | 1,985 | 63,520 | 4,194,400 | 131,072 | 131,072 | 1,310,720 |
| Large burst | 33,792 | 1,081,344 | 4,194,400 | 1,081,344 | 1,114,112 | 2,424,832 |
| Fill to limit | 131,075 | 4,194,400 | 4,194,400 | 4,194,400 | 4,259,840 | 6,684,672 |
| Reject one more | 131,075 | 4,194,400 | 4,194,400 | 4,194,400 | 4,259,840 | 6,684,672 |
| Peak expired | 1,024 | 32,768 | 4,194,400 | 4,194,400 | 4,259,840 | 6,684,672 |
| Clear | 0 | 0 | 4,194,400 | 4,194,400 | 4,259,840 | 6,684,672 |
| Reuse | 2,049 | 65,568 | 4,194,400 | 4,194,400 | 4,259,840 | 6,684,672 |
| Reset | 0 | 0 | 4,194,400 | 0 | 0 | 1,114,112 |
| Regrow | 2,049 | 65,568 | 4,194,400 | 65,568 | 131,072 | 1,245,184 |
| Destroy | 0 | 0 | 0 | 0 | 0 | 0 |

Fixed storage holds the entire limit. The growable policy starts at zero. When an incoming batch does not fit, reserve the larger of the required size and twice the old capacity, capped at the limit. The minimum positive reservation is one record. A single batch checks its final size before touching its data.

The native Veyra library stores a fixed list inside its state and a growing list in its own block. The Veyra driver emits a native library and a Wasm module for each storage policy. A second native compiler host retrieves the library C source through the same compiler ABI so allocator calls can be counted. Header matching and control runs against untouched archives check this instrumentation.

In the growing Wasm case, reset constructs a fresh instance after the old state is discarded. The fixed Wasm case clears and zeroes the existing storage. The former operation does not shrink the original WebAssembly memory. The host may reclaim the old instance later. The collection checkpoint asks Go, V8 and CPython for a collection. It does not force the operating system to reclaim pages.

## What was allocated inside the loop?

The table separates fresh blocks from resize calls. The request column sums the full requested sizes, including any old capacity within a resize. It is neither the peak nor the number of bytes copied. A resize may stay in place. Retirement means an explicit deallocation in the native manual-storage lanes or giving up the previous buffer reference in managed lanes. An unavailable counter is marked with a dash.

| Target | Policy | Fresh blocks | Resize calls | Retired | Requested bytes | Pool requests in movement updates |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Veyra | fixed | 1 | 0 | 1 | 4,194,400 | 0 |
| Veyra | grow | 2 | 4 | 2 | 5,570,688 | 0 |
| C++ | fixed | 1 | 0 | 1 | 4,194,400 | 0 |
| C++ | grow | 6 | 0 | 6 | 5,570,688 | 0 |
| Rust | fixed | 1 | 0 | 1 | 4,194,400 | 0 |
| Rust | grow | 2 | 4 | 2 | 5,570,688 | 0 |
| Go | fixed | 1 | 0 | 1 | 4,194,400 | 0 |
| Go | grow | 6 | 0 | 6 | 5,570,688 | 0 |
| Zig | fixed | 1 | 0 | 1 | 4,194,400 | 0 |
| Zig | grow | 2 | 4 | 2 | 5,570,688 | 0 |
| Swift | fixed | 1 | 0 | 1 | 4,194,400 | 0 |
| Swift | grow | 6 | 0 | 6 | 5,570,688 | 0 |
| Veyra Wasm | fixed | — | — | — | — | 0 page changes |
| Veyra Wasm | grow | — | — | — | — | 0 page changes |
| Rust Wasm | fixed | 1 | 0 | 1 | 4,194,400 | 0 |
| Rust Wasm | grow | 2 | 4 | 2 | 5,570,688 | 0 |
| TypeScript | fixed | 1 | 0 | 1 | 4,194,400 | 0 |
| TypeScript | grow | 6 | 0 | 6 | 5,570,688 | 0 |
| CPython | fixed | 1 | 0 | 1 | 4,194,400 | 0 |
| CPython | grow | 6 | 0 | 6 | 5,570,688 | 0 |

Veyra native counts successful allocator calls in the generated library. For its fixed list the payload shares the initial state allocation, so the table attributes only the list bytes to that storage request. C++ uses a counting vector allocator. Rust counts its global allocator calls while the kernel runs. Zig counts libc resizing requests. Swift counts explicit typed-buffer allocation. Go, TypeScript and Python count new backing buffers at construction sites. Veyra Wasm has no observable native allocator in this test, so changes in linear memory are reported instead.

A zero in the last column applies to the measured particle storage. It says nothing about temporary numbers, views, runtime work, stack use, garbage collector bookkeeping or data transfer to the observer. The raw rows include Go allocator deltas sampled around the operation and checksum, V8 heap and ArrayBuffer snapshots, CPython array size and allocated block counts where available. These runtime-specific fields use different definitions. V8 external bytes can already include array buffers. Do not sum those fields.

## Whole-process memory

The memory columns use MiB, each equal to 1,048,576 bytes. Each lane runs in a fresh process. The parent samples resident memory while the child waits for the next command. Runtime is measured after loading the harness and before creating the first particle pool. At full is a checkpoint. Peak is the operating system’s high-water mark over the child’s lifetime. It can include initialization and shutdown. Delta is the median of each trial’s difference between full and runtime, calculated before aggregation.

Snapshots include the process, libraries, language runtime, allocator, kernel, command parsing and measurement overhead. Node also includes V8 and the loaded module. No compiler runs inside a measured native game process. These are local observations at one workload and host configuration.

### Native processes

| Target | Policy | Runtime | At full | Delta | After clear | After reset | After collection | Peak median | Peak range |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Veyra | fixed | 1.38 | 5.42 | 4.05 | 5.42 | 5.42 | 5.42 | 5.42 | 5.42–5.42 |
| Veyra | grow | 1.38 | 6.52 | 5.14 | 6.52 | 6.52 | 6.52 | 6.55 | 6.53–6.62 |
| C++ | fixed | 1.39 | 5.44 | 4.05 | 5.44 | 5.44 | 5.44 | 5.44 | 5.44–5.44 |
| C++ | grow | 1.39 | 6.72 | 5.33 | 6.72 | 6.72 | 6.72 | 6.72 | 6.72–6.72 |
| Rust | fixed | 1.41 | 5.48 | 4.08 | 5.48 | 5.48 | 5.48 | 5.48 | 5.47–5.48 |
| Rust | grow | 1.39 | 6.58 | 5.19 | 6.58 | 6.58 | 6.58 | 6.59 | 6.58–6.66 |
| Go | fixed | 4.27 | 8.95 | 4.67 | 8.97 | 8.97 | 9.09 | 9.11 | 9.03–9.34 |
| Go | grow | 4.31 | 10.16 | 5.89 | 10.16 | 10.16 | 10.27 | 10.34 | 10.30–10.56 |
| Zig | fixed | 1.44 | 5.48 | 4.05 | 5.48 | 5.48 | 5.48 | 5.48 | 5.48–5.48 |
| Zig | grow | 1.44 | 6.58 | 5.14 | 6.58 | 6.58 | 6.58 | 6.59 | 6.58–6.69 |
| Swift | fixed | 1.55 | 5.59 | 4.05 | 5.59 | 5.59 | 5.59 | 5.59 | 5.59–5.61 |
| Swift | grow | 1.55 | 6.88 | 5.33 | 6.88 | 6.88 | 6.88 | 6.88 | 6.86–6.89 |

### WebAssembly hosted by Node

| Target | Policy | Runtime | At full | Delta | After clear | After reset | After collection | Peak median | Peak range |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Veyra Wasm | fixed | 75.94 | 82.92 | 6.98 | 82.97 | 83.05 | 83.47 | 83.61 | 83.17–85.38 |
| Veyra Wasm | grow | 75.95 | 83.02 | 7.08 | 83.03 | 83.09 | 79.53 | 83.55 | 83.38–83.92 |
| Rust Wasm | fixed | 76.00 | 82.98 | 7.05 | 83.00 | 83.03 | 83.45 | 83.56 | 83.39–85.59 |
| Rust Wasm | grow | 76.09 | 84.34 | 8.25 | 84.36 | 84.41 | 79.58 | 84.83 | 84.45–86.45 |

### TypeScript and Python processes

| Target | Policy | Runtime | At full | Delta | After clear | After reset | After collection | Peak median | Peak range |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| TypeScript | fixed | 75.95 | 84.75 | 8.80 | 84.77 | 84.78 | 85.17 | 85.28 | 85.19–87.27 |
| TypeScript | grow | 75.64 | 84.72 | 9.17 | 84.73 | 84.78 | 85.20 | 85.31 | 84.97–85.92 |
| CPython | fixed | 15.16 | 19.20 | 4.05 | 19.20 | 19.20 | 19.20 | 19.22 | 19.12–19.34 |
| CPython | grow | 15.14 | 20.28 | 5.14 | 20.28 | 20.28 | 20.28 | 20.30 | 20.17–20.36 |

On macOS the observer also captures physical footprint separately using `proc_pid_rusage`. This is a different operating-system accounting measure from resident bytes and must not be added to them. Both are included in the raw rows. The reported resident peak comes from `wait4`.

## Native Veyra storage and process accounting

The native game and its compiler run without JavaScript. The inspected block is the entire Veyra state for a fixed list and just the separately allocated array for a growing list. Control bytes are already inside the former block and must not be added twice. The usable size is what the system allocator reports, including any rounding. A zero capacity after reset leaves the growing state object itself alive.

| Policy | Event | Live | Capacity | State control | Inspected block | Resident | Physical footprint |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| fixed | Create | 0 | 4,194,400 | 224 | 4,210,688 | 1,490,944 | 1,098,064 |
| fixed | Initial burst | 32,768 | 4,194,400 | 224 | 4,210,688 | 1,523,712 | 1,130,832 |
| fixed | Fill to limit | 4,194,400 | 4,194,400 | 224 | 4,210,688 | 5,685,248 | 5,292,368 |
| fixed | Clear | 0 | 4,194,400 | 224 | 4,210,688 | 5,685,248 | 5,292,368 |
| fixed | Reset | 0 | 4,194,400 | 224 | 4,210,688 | 5,685,248 | 5,292,368 |
| fixed | Destroy | 0 | 0 | 0 | 0 | 5,685,248 | 5,292,368 |
| grow | Create | 0 | 0 | 240 | 0 | 1,441,792 | 1,032,504 |
| grow | Initial burst | 32,768 | 32,768 | 240 | 32,768 | 1,474,560 | 1,065,272 |
| grow | Fill to limit | 4,194,400 | 4,194,400 | 240 | 4,210,688 | 6,832,128 | 6,422,864 |
| grow | Clear | 0 | 4,194,400 | 240 | 4,210,688 | 6,832,128 | 6,422,864 |
| grow | Reset | 0 | 0 | 240 | 0 | 6,832,128 | 6,422,864 |
| grow | Destroy | 0 | 0 | 0 | 0 | 6,864,896 | 6,472,040 |

## Failure and recovery

- With 1,024 live entries, a batch exceeding the remaining space by one is rejected before the first write. A negative count is rejected too.
- At 131,075 live entries the next append fails. The count, capacity and checksum stay at 131,075, 4,194,400 bytes and 567,411,796. The next two movement updates still succeed.
- Both Veyra declarations compile at 4,194,400 payload bytes. A budget one byte smaller fails with `V8013`.
- A separate instrumented native Veyra run refuses one actual resize request. The 257 original particles retain checksum 699,243,024 and capacity 8,224 bytes. Retrying the identical batch succeeds and leaves 3,257 particles. This models one allocator refusal in that native lane. The test does not exhaust physical memory or imply general out-of-memory recovery in other runtimes.

## Reproduction record

Measured on 2027-01-01 UTC. Darwin 25.4.0, arm64. Each of 10 implementations ran with both policies and 7 independent processes per combination. The order was shuffled deterministically in each round. The main run contains 140 processes and 6,160 individually verified checkpoint rows. The separate differential test adds 143 generated commands per policy, including checks against the uninstrumented Veyra archives.

The compiler bootstrapped from source and reproduced its C and Wasm outputs. Compiler Wasm SHA-256 is `2af4dc318e7edd0f91f6cd868937a99368ecbeb5d907db1f9a951eb271b6ab28`. The report records hashes of the measured programs, the source files and the reference tape. Rebuild and rerun after changes. Generated executables and observed process memory may differ between runs.

| Tool | Version |
| --- | --- |
| veyra | Veyra 0.4.0 |
| cc | Apple clang version 17.0.0 (clang-1700.6.3.2) |
| cxx | Apple clang version 17.0.0 (clang-1700.6.3.2) |
| rust | rustc 1.99.1 (58cf8f9c3 2026-10-13) |
| go | go version go1.27.5 darwin/arm64 |
| zig | 0.17.1 |
| swift | Apple Swift version 6.2.3 (swiftlang-6.2.3.3.21 clang-1700.6.3.2) |
| node | v25.9.0 |
| python | CPython 3.13.3 |

## Counter references

- [Node process memory](https://nodejs.org/api/process.html#processmemoryusage) distinguishes heap, external and ArrayBuffer values.
- [Go MemStats](https://pkg.go.dev/runtime#MemStats) defines the runtime allocator counters.
- [CPython arrays](https://docs.python.org/3/library/array.html) and [object size](https://docs.python.org/3/library/sys.html#sys.getsizeof) describe the packed representation and its size.
- [WebAssembly memory growth](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/Memory/grow) explains page units and buffer changes.
- [Apple resource counters](https://developer.apple.com/documentation/kernel/rusage_info_v2) define the fields read from each child.

