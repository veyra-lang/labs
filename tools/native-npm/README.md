# Native Veyra command

Install **one** package for your system. These six packages have no JavaScript, install hooks or npm dependencies. Each package exposes one native executable. Check the registry for your release before using the named install commands. A local package index alone does not establish publication.

| System | Installation for 0.2.0 |
| --- | --- |
| Apple Silicon | `npm install -g --ignore-scripts @veyra-lang/cli-darwin-arm64@0.2.0` |
| Mac with Intel processor | `npm install -g --ignore-scripts @veyra-lang/cli-darwin-x64@0.2.0` |
| Linux ARM64 | `npm install -g --ignore-scripts @veyra-lang/cli-linux-arm64@0.2.0` |
| Linux x86-64 | `npm install -g --ignore-scripts @veyra-lang/cli-linux-x64@0.2.0` |
| Windows ARM64 | `npm install -g --ignore-scripts @veyra-lang/cli-win32-arm64@0.2.0` |
| Windows x86-64 | `npm install -g --ignore-scripts @veyra-lang/cli-win32-x64@0.2.0` |

For automatic selection, `npm install -g @veyra-lang/cli@0.2.0` needs optional dependencies and a one-time npm preinstall script. The installer reads the package for the current Node process's operating system and CPU, verifies its name, exact version and SHA-256, then replaces a diagnostic file with the real executable before npm links the command. No download or shell is started by the installer. With scripts disabled, the diagnostic exits with status 1 and prints how to switch to a direct installation. If an existing global Labs package already supplies `veyra`, use a separate npm prefix or remove that package before switching. Avoid overwriting an unrelated command.

```sh
veyra --version
veyra check main.vey
veyra build main.vey --strip -o main.wasm
```

Try a file containing `pub fn main() -> int = 42`. These commands work without Node after setup. Compiling a native application uses a C11 toolchain. On Linux and macOS, `veyra run main.vey` uses cc. On Windows, supply the full path with `veyra run main.vey --cc C:\llvm\bin\clang.exe`. The library target also needs an archiver.

## Build and validate the packages

Run the following from the Labs repository root on macOS. Use a Veyra Git checkout at the intended commit, Apple command line development tools, a complete Zig distribution, Node.js and npm. Set `ZIG` to the path to the executable inside the extracted distribution. The build reads the exact committed tree, verifies self-compilation in C and WebAssembly, then creates both Mac architectures and the four Linux and Windows cross-builds. It leaves the checkout unchanged.

```sh
mkdir -p .tmp
work=$(mktemp -d .tmp/native-release.XXXXXXXX)
sh tools/native-npm/build.sh ../veyra "$work/build" "$ZIG"
node tools/native-npm/pack.mjs "$work/build/out" "$work/packages"
node tools/native-npm/test.mjs "$work/build/out" "$work/packages" "$work/install"
node tools/native-npm/bench.mjs "$work/install" "$work/timing"
```

The build for 0.2.0 used Xcode 26.2, Apple clang 17.0.0, Zig 0.17.1 and npm 11.21.3. See the [core revision](https://github.com/veyra-lang/veyra/commit/639b6b82714a7d09e8e31166227790a2e9ed51fd), [binary digests](releases/0.2.0/binaries.json) and [package integrity values](releases/0.2.0/packages.json). For an exact rebuild compare the two generated manifests with the frozen records.

```sh
cmp "$work/build/out/manifest.json" tools/native-npm/releases/0.2.0/binaries.json
cmp "$work/packages/manifest.json" tools/native-npm/releases/0.2.0/packages.json
(cd "$work/packages" && shasum -a 256 -c SHA256SUMS)
```

For a new release, update the Labs version, matching compiler module and both native drivers first. Use a fresh output directory and keep the previous version's records. Freeze the new manifests only after repeating native target tests and the local installation test. The packaging tools have no publication command.

## What the tests prove

The test starts a temporary registry on the loopback interface. Every install uses a temporary prefix, an empty npm cache and an isolated configuration. It validates complete archive file lists, integrity, executable digests, direct links, platform filtering, failure when setup is disabled and the documented recovery sequence. It exercises the host command with an empty search path for checking and emitting WebAssembly, then uses the system C compiler to run the example.

For 0.2.0, both npm 11.12.1 and 11.21.3 passed on macOS ARM64. The five foreign packages used npm's force option in isolated test directories to inspect their installed bytes. A separate test checks that npm rejects the wrong platform by default. These are packaging tests on a Mac. See [Linux and macOS results](../../results/portability.json) and [Windows results](../../results/windows.json) for actual execution of the same binaries. Windows ran under Wine. Intel versions of macOS ran via Rosetta, and x86-64 Linux and Wine used QEMU.

The [timings](releases/0.2.0/timings.json) compare whole commands, including process startup and file writes. Emitted C and stripped WebAssembly had to match byte for byte. Every native program had to print the same answer. On one Apple M3 Pro, median native build time fell from 107.75 to 64.79 ms for hello and from 189.72 to 133.87 ms for quarry. Reusing the last object improved the larger example and cost extra time on the small one. The benchmark measures build latency, including the host toolchain. It makes no claim about application frame rate.
