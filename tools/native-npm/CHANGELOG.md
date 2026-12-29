# Native Veyra 0.2.1

Built from [the pinned compiler](https://github.com/veyra-lang/veyra/commit/a95a6a63c4b948f8551ff684a6666b68faf1f44c).

The six direct packages contain only the compiler, notices and documentation. The automatic selector runs once during installation. Direct installations work when npm scripts are disabled.

This patch fixes optimized population counts on ARM64 processors with dot-product support. The regression checks build the public scan entry directly and test zero, mixed and all-set words.

## Verification

- Two empty-cache builds produced identical binaries and archives.
- Tested npm 11.12.1 and 11.21.3. The private 0.2.2 trial exercised upgrades, rollback and recovery.
- Every target regenerated the compiler’s C and WebAssembly. The sample game returned 906011, with 16 persistent and 16,448 temporary bytes. A one-byte-short limit returned V8013.

| Target | Runtime | Executable size | Change from prefreeze |
| --- | --- | ---: | ---: |
| darwin-arm64 | native | 1169560 | 50608 |
| darwin-x64 | rosetta | 1157224 | 42352 |
| linux-arm64 | linux-arm64-vm | 1172048 | 48184 |
| linux-x64 | linux-x64-qemu | 1152072 | 39976 |
| win32-arm64 | win32-arm64-wine | 1094656 | 47104 |
| win32-x64 | win32-x64-wine-qemu | 1182208 | 40448 |

Sizes are bytes. The local prefreeze was 0.2.0 at commit `9719c5a742002803937f49ee61bc39dc8b5e0c75`. Emulation and translation results apply to the listed configurations only.

## Compilation latency

The following medians cover twelve launches per command on darwin 25.4.0 arm64 Apple M3 Pro. The measurements include process startup, file writes and, for native programs, compilation and linking.

| Input | Labs build in ms | Native command in ms | Reused object in ms |
| --- | ---: | ---: | ---: |
| `examples/hello.vey` | 117.301 | 69.672 | 86.666 |
| `examples/ten/quarry.vey` | 174.445 | 124.986 | 72.985 |
| `examples/scratch.vey` | 114.608 | 71.959 | 71.988 |

The object-reuse run has its own uncached baseline in `timings.json`. Historical timing pairs in `comparison.json` exclude changed inputs, host models or Node versions. System load can differ between runs.

These records describe a local release candidate. Registry availability, publisher identity and native Windows npm behaviour require separate checks.
