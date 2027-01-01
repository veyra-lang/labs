# Native Veyra 0.4.0

Compiler revision `11636ed125bb7983afefc65a0d78d0e632b2c74b`.

The six direct packages contain only the compiler, notices and documentation. The automatic selector runs once during installation. Direct installations work when npm scripts are disabled.

## Verification

- Two empty-cache builds produced identical binaries and archives.
- Tested npm 11.12.1 and 11.21.3. The private 0.4.1 trial exercised upgrades, rollback and recovery.
- Every target regenerated the compiler’s C and WebAssembly. The sample game returned 906011, with 16 persistent and 16,448 temporary bytes. A one-byte-short limit returned V8013.

| Target | Runtime | Executable size | Change from prefreeze |
| --- | --- | ---: | ---: |
| darwin-arm64 | native | 1723384 | 604432 |
| darwin-x64 | rosetta | 1731736 | 616864 |
| linux-arm64 | linux-arm64-vm | 1734176 | 610312 |
| linux-x64 | linux-x64-qemu | 1710336 | 598240 |
| win32-arm64 | win32-arm64-wine | 1635328 | 587776 |
| win32-x64 | win32-x64-wine-qemu | 1751552 | 609792 |

Sizes are bytes. The local prefreeze was 0.2.0 at commit `9719c5a742002803937f49ee61bc39dc8b5e0c75`. Emulation and translation results apply to the listed configurations only.

## Compilation latency

The following medians cover twelve launches per command on darwin 25.4.0 arm64 Apple M3 Pro. The measurements include process startup, file writes and, for native programs, compilation and linking.

| Input | Labs build in ms | Native command in ms | Reused object in ms |
| --- | ---: | ---: | ---: |
| `examples/hello.vey` | 145.336 | 79.011 | 57.527 |
| `examples/ten/quarry.vey` | 196.906 | 140.441 | 63.697 |
| `examples/scratch.vey` | 218.174 | 131.32 | 62.598 |

The object-reuse run has its own uncached baseline in `timings.json`. Historical timing pairs in `comparison.json` exclude changed inputs, host models or Node versions. System load can differ between runs.

These records describe a local release candidate. Registry availability, publisher identity and native Windows npm behaviour require separate checks.
