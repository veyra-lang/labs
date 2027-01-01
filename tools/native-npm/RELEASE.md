# Prepare a native Veyra release

This guide is for maintainers. To install the compiler, use the [six platform commands](README.md). Every release operation is local. The tests use temporary directories and a registry bound to the loopback interface. The kit contains no publication command.

## Review a candidate without recompiling

From a Labs checkout with the matching compiler mirror, run the following.

```sh
node tools/native-npm/release.mjs doctor --core ../veyra
node tools/native-npm/release.mjs verify
node --test tools/native-npm/release.test.mjs
```

`doctor` checks the native header, compiler metadata, Labs package version, JavaScript host stamp and embedded WebAssembly. It checks every input under `language.lock.json` against the named core revision. Omit `--core` for a local mirror check. Passing `--zig PATH` also checks the cross-compiler distribution on macOS.

`verify` reads the local records and recalculates launch medians and ratios from the measured samples. It checks the source of each benchmark, the executable identities, the complete installation and recovery matrix, plus the game’s six runtime reports. With `--work WORK` it also opens the actual archives and compares both builds, the individual target results, installation reports and timings to the selected records. A receipt-only check cannot establish what an external registry serves.

## Choose a version

```sh
node tools/native-npm/release.mjs next --bump patch
```

This prints a proposed version and the locations to review. It does not edit the checkout. Use `minor` or `major` for a larger increment. Change the version in the compiler’s ABI header and the Veyra manifest emitter together. Update the Labs version, package lock and host stamp. After source review, refresh the mirror through `tools/language.py --from ../veyra --pin` and regenerate the embedded compiler with the normal Labs build. Check the README installation commands. Once a version has been published, use a new version for different bytes.

The `rehearse` operation below creates a distinct, privately stamped patch build without changing either working tree. Its package manifests have `private: true`. It tests npm upgrade mechanics with a real second compiler. Application compatibility across future source changes still needs the target checks on that revision.

## Build and compare six executables

The current cross-build requires macOS and Apple developer tools, a complete Zig distribution, Git, Make, Python 3, Node 22.18 or newer and npm. Set `ZIG` to the executable from the complete distribution. Set `NPM_ALT` to another local executable named `npm` if testing two clients. The prefreeze used Apple clang 17, SDK 26.2, Zig 0.17.1 and npm 11.12.1 and 11.21.3. Toolchain changes can change output bytes.

```sh
mkdir -p .tmp
job=$(mktemp -d .tmp/native-job.XXXXXXXX)
work="$job/builds"
run=tools/native-npm/release.mjs
node "$run" doctor --core ../veyra --zig "$ZIG"
node "$run" build --work "$work" --core ../veyra --zig "$ZIG" --second-npm "$NPM_ALT"
node "$run" rehearse --out "$job/trial" --core ../veyra --zig "$ZIG"
node "$run" test --work "$work" --trial "$job/trial"
node "$run" test --work "$work" --trial "$job/trial" --npm "$NPM_ALT"
```

With one npm client, omit `--second-npm` and the second `test` command. Each client version gets a fresh test directory. `build` creates two independent Git archives and Zig caches, verifies both self-compilations and packages each target twice. A mismatch stops the workflow. The release packages for review are in `packages-a/`. The automatic selector is paired with all six platform packages at one exact version. It checks the expected executable digest before replacing the packaged diagnostic file.

`test` uses the real npm client, checks one-time selection and script-free installation, runs an upgrade and rollback in disposable prefixes, and restores a locked project from an offline cache. It tests execution permissions, mismatched package metadata, missing optional files, unexpected targets and archive corruption. The missing-dependency case withholds the package at the private registry because clients can differ in their handling of `--omit=optional` on a global install.

## Check the runtime on each target

Run the host checker once per machine, using the same build and the platform’s actual executable. For example, on an Apple Silicon Mac with Rosetta installed, use the following.

```sh
node "$run" host --work "$work"
node "$run" host --work "$work" --target darwin-x64
```

For another host, copy the candidate build and this kit there. Run `node tools/native-npm/check-host.mjs BUILD NEW_OUTPUT`, where `BUILD` is the copied `build-a` folder. Choose `--command PATH` to test an installed executable of the same digest or `--cc PATH` for a Windows LLVM-MinGW compiler. Return that host’s `execution.json` under `$work/hosts/OS-CPU/`. For a translated or virtualized run, record the actual execution mode. Keep the underlying test log privately. Do not copy a host result into a different platform slot.

Each target must reproduce the C and WebAssembly compiler bytes. The sample arena should report 16 persistent and 16,448 temporary bytes. A limit of 16,464 succeeds. At 16,463 the diagnostic must be V8013. The sample returns 906011. The checker validates a Unicode file path, game code, test module and repeated calls. A Windows Wine test must additionally exercise the real npm command shim and a clean `build-windows.cmd` bootstrap. A minimal Linux VM can run the exact cross-built sample when its C toolchain is unavailable. These narrower execution modes must be reported explicitly.

## Measure whole commands

Use a quiet workstation. The benchmark opens a fresh process for every measurement. It alternates order, performs two warm-up pairs and records twelve pairs. Native builds include the C compiler and linker. Object-reuse cases have their own uncached baseline.

```sh
node "$run" measure --work "$work"
node "$run" assemble --work "$work" --out "$job/receipts"
node "$run" verify --core ../veyra --work "$work" --records "$job/receipts"
node "$run" compare --records "$job/receipts" --out "$job/comparison"
```

Pass `--npm "$NPM_ALT"` to `measure` to use the other tested installation. `assemble` refuses an incomplete matrix. The comparison uses `prefreeze.json` for version 0.2.0 at commit `9719c5a`. It reports byte changes independently of timing. A historical median is shown only when the input digest, Node version and hardware description match. A release review should explain shifts in size or speed. The tool does not silently grade a compiler by noisy timing thresholds.

## Build the compiler downloads

After checking the two native build trees and committing their records, create the six archives and the browser compiler for the GitHub release. Compare the outputs, then verify the checksums in the release folder.

```sh
python3 -B tools/native-npm/archives.py "$work/build-a/out" "$job/compiler-a"
python3 -B tools/native-npm/archives.py "$work/build-b/out" "$job/compiler-b"
diff -qr "$job/compiler-a" "$job/compiler-b"
(cd "$job/compiler-a" && shasum -a 256 -c SHA256SUMS)
```

## Stage the reviewed files

```sh
node "$run" stage --core ../veyra --work "$work" --records "$job/receipts" --out "$job/review"
```

Review both trees before integration. The Labs tree contains an explicit list of source and documentation files, plus the latest records, a changelog and a comparison. The core tree contains only `releases/native/X.Y.Z/{binaries.json,packages.json,verification.json,timings.json,SHA256SUMS}`. Neither tree includes executables, package archives, local logs, test projects, npm caches, private rehearsal files or credentials.

The optional `check-source` command also rehashes the extracted source tree before staging just the Labs files. Use the same arguments as `stage` with a fresh output directory. To write the verified receipts into the pinned core checkout after review, run the following explicit command.

```sh
node "$run" copy-core --work "$work" --records "$job/receipts" --core ../veyra
```

The copy operation checks the exact core commit and pinned sources before writing. It refuses linked release folders and existing versions with different bytes. A repeated copy of identical records is safe. It never writes to the compiler, changes Git history, signs a release or uploads files. Preserve all earlier version directories when integrating the Labs files.

