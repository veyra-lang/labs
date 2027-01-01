# Ship a Labs release

Use one source revision per set of release files. Keep the compiler, Engine, Labs, published npm packages and the two websites identifiable separately. They do not all release on the same day.

## Before the release candidate

1. Review the [language](https://github.com/veyra-lang/veyra/releases) and [Engine](https://github.com/veyra-lang/engine/releases) changes. Verify both source locks in the Labs checkout. Record a new lock only after reviewing the upstream diff.
2. Choose a new version for every package whose public bytes change, including packages that embed a changed compiler. Check a fresh installation and an upgrade from each supported predecessor. Retain the immutable historical files.
3. Refresh the affected evidence. The [benchmark protocols](bench/README.md) separate controls and correctness from timings. Preserve rejected runs and input-dependent reversals. Rebuilding the website must never change previously measured times.
4. Check the user routes affected by the change. Include offline use, a blocked storage request, a small touch layout, a keyboard-only pass and a recovery after a failed import. For native releases use the [platform report](tools/native-npm/README.md) and list exactly which devices ran an executable.
5. Update download paths, notices and support instructions. Verify that every linked file will exist in the draft. Keep new links off the live website until the assets are public.

## Build and test

Start with a clean checkout. Use the supported Node.js, npm, Python and C tools in [CONTRIBUTING.md](CONTRIBUTING.md). Install the matching Playwright browsers for the release suite. The browser and hosted runtime tests also need a graphics-capable machine. A complete run includes cached npm consumer installs. Populate the cache with the locked dependencies first.

```sh
npm ci --ignore-scripts
python3 -B tools/language.py
python3 -B tools/engine.py
npm run build:kit
npm run verify:release
```

Read `.tmp/verify-release.json`. The verification run writes the current process measurements to `.tmp/memory.json` and, on macOS, `.tmp/native-memory.json`. To take a new public snapshot deliberately, run `npm run stress` and on macOS `npm run test:leaks`, then review the changed reports. A failed or interrupted run has `passed` set to false. Check the individual command, its output and the source revision before repeating it. Keep performance experiments on an otherwise idle machine. Never discard a slower result just because a repeat is faster.

The release suite includes executable examples, compiler comparisons, browser playback, offline upgrades, memory and timing verification, the local agent transcripts and sanitizer tests. Run platform-specific checks on their designated hosts. [Engine](https://github.com/veyra-lang/engine/blob/main/RELEASING.md) owns the editor and platform export checks. [Veyra](https://github.com/veyra-lang/veyra/tree/main/releases) owns the native compiler archives.

## Make the downloads

The collection uses the **site archive** for the [pinned Engine release](https://github.com/veyra-lang/engine/releases/tag/v0.4.0). Use [the corrected site archive](https://github.com/veyra-lang/engine/releases/download/v0.4.0/veyra-engine-0.4.0-r2.zip) for the 0.4.0 collection. The assembler checks its hash before reading the five examples. The only game change in revision 2 scopes the loading artwork to the splash screen in Mimo. Keep the original downloads and checksums intact. Build or retrieve the reviewed [optional Ledger checkpoint](bench/ledger/README.md) separately. Keep its absolute path outside the source tree. The release includes the modification notice and the original model license.

```sh
python3 -B tools/release-labs.py .tmp/candidate-a \
  --source "$(git rev-parse HEAD)" \
  --engine-site /path/to/veyra-engine-0.4.0-r2.zip \
  --ledger /path/to/ledger.bin
```

Use a fresh destination each time. The tool verifies every member, writes the manifest and checksums, and moves the completed folder into place. A collection-only rehearsal can omit `--ledger`. The public release also needs the optional model whenever the site links it. Build again from another clean checkout of the same revision and compare all hashes.

Extract the collection into a new directory. Check the navigation, covers and actual files without a server.

```sh
node tools/collection-test.mjs /path/to/extracted-collection --open-all
```

## Keep the release channels separate

| Channel | Before publishing | After publishing |
| --- | --- | --- |
| GitHub | Create a draft against the tested commit. Download every draft asset and compare it with `SHA256SUMS`. | Resolve the tag back to the exact commit, then repeat the downloads without a draft URL. |
| npm | Inspect the packed files and their dependency versions. Stage only the reviewed archives under `@veyra-lang`. | Run `npm run verify:registry` and `npm run verify:registry:native`. Check the installed files with a new cache before enabling package commands. |
| Pages | Use the read-only preparation command below. Read the generated diff, including the previous download inventory. | Compare the HTTPS responses with the submitted files and repeat the main user journeys from the public origin. |

Labs serves the main site through the language repository's Pages branch. Set a Git remote named `language` that points at `veyra-lang/veyra` and fetch its current `gh-pages` branch. Engine has an independent site.

```sh
python3 -B tools/pages.py --pages-remote language --prepare
```

This creates a **local** Pages commit from the committed Labs source. It preserves the separate games, Rover, Leonida, legacy game redirects and existing downloads. It refuses to remove published URLs. It never pushes. A moved remote head requires another review and a fresh preparation. A staged package, a successful HTTP response and a merged source change each prove different things.

## Recover and repeat

For a bad web release, rebuild the last known working source, preserving all published downloads and the current Pages parent. Verify that existing saved projects still open. Keep the failed release and its identifying hashes available, add a warning with the affected conditions and issue a new patch version. Do not overwrite an existing version or move a release tag. Follow the [compiler recovery guide](tools/native-npm/README.md#upgrade-or-recover) when a native binary is involved.

For every patch, record the source and artifact hashes, previous supported versions, environments actually tested, outstanding platform checks and a recovery path. Review incoming failures before the next release candidate. An urgent correctness fix can ship independently of the next feature release.
