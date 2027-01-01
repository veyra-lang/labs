# Install the native Veyra command

These instructions describe the local 0.4.0 candidate. Check registry availability before using a named package. Choose **one** package. The six platform packages contain a native executable with no npm dependencies, JavaScript or installation scripts. They work with `--ignore-scripts`.

Check the architecture npm sees with `node -p "process.platform + '-' + process.arch"`. On a Mac running Node through Rosetta this can report `darwin-x64`.

| Platform | Install version 0.4.0 |
| --- | --- |
| Apple Silicon | `npm install -g --ignore-scripts @veyra-lang/cli-darwin-arm64@0.4.0` |
| Intel Mac | `npm install -g --ignore-scripts @veyra-lang/cli-darwin-x64@0.4.0` |
| Linux ARM64 | `npm install -g --ignore-scripts @veyra-lang/cli-linux-arm64@0.4.0` |
| Linux x86-64 | `npm install -g --ignore-scripts @veyra-lang/cli-linux-x64@0.4.0` |
| Windows ARM64 | `npm install -g --ignore-scripts @veyra-lang/cli-win32-arm64@0.4.0` |
| Windows x86-64 | `npm install -g --ignore-scripts @veyra-lang/cli-win32-x64@0.4.0` |

For automatic selection, `npm install -g @veyra-lang/cli@0.4.0` needs optional dependencies and permission to run a one-time npm preinstall script. The installer checks the local package’s name, exact version, platform, CPU, expected executable and SHA-256. It replaces its own diagnostic file atomically before npm links the command. No runtime JavaScript wrapper is needed. The installer itself does not fetch files or launch a shell.

Both this command and the Labs package `@veyra-lang/veyra` provide `veyra`. Use separate npm prefixes or uninstall the existing provider before changing packages. Check `npm ls -g --depth=0` and `npm prefix -g` if you already have the command.

## Check the installation

Run `veyra --version`. Expect `0.4.0` for this kit. Save the following as `main.vey`.

```veyra
pub fn main() -> int = 42
```

```sh
veyra check main.vey
veyra inspect main.vey
veyra build main.vey --strip -o main.wasm
```

These steps need only the installed executable. To run the result locally, use `veyra run main.vey` with a C11 compiler available as `cc` on Linux or macOS. On Windows, use `veyra run main.vey --cc C:\llvm\bin\clang.exe` with the absolute path to your LLVM-MinGW compiler. Expect `42`.

## Upgrade or recover

- **Stay on the same package.** Repeat the installation command with the desired exact version, then run `veyra --version`. Restore the earlier release by installing its exact version the same way.
- **Change providers.** Run `npm uninstall -g PACKAGE` with the current package name, then install the replacement. Avoid forcing npm to overwrite another tool’s command.
- **Setup script was skipped.** The selector exits with an explanation and prints the matching direct-install command. Run `npm uninstall -g @veyra-lang/cli` and choose the matching row above. If you deliberately allow the installer and the native dependency is present, `npm rebuild -g --offline @veyra-lang/cli` can repair the existing installation.
- **Missing dependency or checksum mismatch.** Install a fresh, verified platform package. Keep npm’s integrity checks enabled. A selector with unexpected bytes refuses to overwrite the installed command.
- **Only one project needs Veyra.** Use `npm install --save-dev --save-exact --ignore-scripts PACKAGE@VERSION` with the matching direct package. Commit the lockfile. `npm ci --offline --ignore-scripts` can restore that platform from an already populated npm cache. For a multi-platform project, choose the correct package separately on each build machine.
- **Local archive.** Check the package digest against a separately trusted release index, then replace the name and version in the install command with the path to the exact platform `.tgz`. A direct archive supports `npm install -g --offline --ignore-scripts ./FILE.tgz`.

See npm’s [package controls](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/), [install options](https://docs.npmjs.com/cli/v11/commands/npm-install/) and [rebuild command](https://docs.npmjs.com/cli/v11/commands/npm-rebuild/) for script and dependency policy. Registry integrity protects transfer. It does not authenticate a locally edited index.

## Reproduce the release

For the complete two-build procedure, patch rehearsal, receipt gates and reviewed transfers, see [Release readiness](RELEASE.md). The following commands reproduce one candidate.

Use the Labs checkout containing `language.lock.json`, a separate local Git checkout of [the compiler](https://github.com/veyra-lang/veyra) at its pinned revision, and a complete Zig distribution. The build host needs macOS, the Apple C11 toolchain, Make, Git, Python 3, Node 22.18 or newer, and npm. Set `ZIG` to the path of the Zig executable. Use a new directory for every output.

```sh
mkdir -p .tmp
work=$(mktemp -d .tmp/native-release.XXXXXXXX)
python3 tools/language.py --from ../veyra
sh tools/native-npm/build.sh ../veyra "$work/build" "$ZIG"
node tools/native-npm/pack.mjs "$work/build/out" "$work/packages"
node tools/native-npm/verify.mjs "$work/build/out" "$work/packages" --frozen
node tools/native-npm/test.mjs "$work/build/out" "$work/packages" "$work/install"
node tools/native-npm/check-host.mjs "$work/build" "$work/host"
node tools/native-npm/bench.mjs "$work/install" "$work/timing"
```

The build reads a fresh Git archive, checks the complete pinned input list, bootstraps the compiler and verifies that rebuilding C and WebAssembly produces identical bytes. Six executables are built with fresh Zig caches. macOS targets use the linker’s ad hoc signature and an 11.0 deployment target. Linux targets are static musl ELF binaries. Windows targets are PE32+ console executables. No publisher certificate, Apple identity or notarization is used.

The binary and package indexes record the revision, source digest, compiler SHA-256, executable hashes and archive integrity. For a historical example, see the [binary index](releases/0.2.1/binaries.json) and [package index](releases/0.2.1/packages.json) with `--frozen`. To inspect an unrecorded candidate first, omit that flag. `verify.mjs` checks the complete file set, file modes, package contents, source identity, platform restrictions, notices, digests and installer target map. It rejects unexpected files and archive links.

For a separate Windows host, run the target check with `--cc C:\llvm\bin\clang.exe`. To check a specific installed native file, add `--command PATH`. On Apple Silicon with Rosetta installed, use `--target darwin-x64` for the Intel build. These checks cover self-compilation, a Unicode filename, the scratch storage cap, WebAssembly execution and a native program.

## Rehearse a patch release

```sh
node tools/native-npm/rehearse.mjs ../veyra "$work/trial" "$ZIG"
node tools/native-npm/upgrade.mjs "$work/build/out" "$work/packages" "$work/trial" "$work/upgrade"
```

The rehearsal creates a private Git fixture without remotes under the requested directory. It increments the patch in the native ABI and emitted metadata, rebuilds the compiler, and marks all seven resulting package manifests `private: true`. Keep this fixture separate from real releases. A loopback registry and isolated prefixes exercise upgrade, rollback, removal, locked offline installs, disabled setup and damaged inputs. No command in this kit publishes packages.

For a real release, update the compiler and Labs version together. Refresh `language.lock.json` through `tools/language.py` after source review. Rebuild twice in clean directories. Compare both `out` directories and both package directories byte for byte before preserving new indexes under a fresh version. Keep historical records. A new compiler, packaging tool or toolchain can change the hashes.

## Historical measurements for 0.2.1

The [verification record](releases/0.2.1/verification.json) identifies the source, tested clients, host, emulators and scope. Foreign archives were installed on the Mac into disposable prefixes with npm’s platform check overridden for byte inspection. Separate runtime checks exercised those same bytes. Windows command shims ran under Wine. This does not establish native Windows npm or PowerShell behaviour.

The [timings](releases/0.2.1/timings.json) measure launch-to-exit time, including file writes and native linking. Two warm-ups precede twelve alternating pairs. C and stripped WebAssembly must match byte for byte. Every native run must return the expected value. Incremental builds compare a fresh native compilation with object reuse. These timings describe one host and do not predict frame rate.
