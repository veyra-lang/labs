# Rover Rally desktop

The offline player works before Steam registration. Its name is **Rover Rally Preview**. It keeps a separate garage, runs solo races locally and never signs in to Steam. Its native package includes neither Steamworks nor the WebSocket client library. Preview saves are local and are not transferred to Steam.

A Steam build requires a registered AppID. The application refuses zero, the example ID 480, missing values and malformed settings. Steam login, ownership, invitations and the account bridge are provided by the sibling CommonJS modules. A failed login does not open the preview profile.

## Build a local preview

Use Node.js 22.12 or newer, npm and a local source checkout of the Veyra site containing `rover/index.html`. Start in the Labs root with the usual web build dependencies installed. The desktop dependencies are isolated under this directory. Use an absolute path to the site, and a fresh output directory on each build. Defaults are under the ignored `.tmp/rover-steam/`.

```sh
npm ci --prefix tools/rover-steam --ignore-scripts
npm test --prefix tools/rover-steam
npm run preview --prefix tools/rover-steam -- --from="$SITE" --out="$OUT" --target=darwin-arm64
```

The packager downloads the pinned Electron archive for each target and checks it against the versioned npm checksums. `--cache=/absolute/path` lets builds reuse one artifact cache. Build macOS targets on macOS with Xcode Command Line Tools. The native folder is `$OUT/preview/content/<target>`. Keep that folder together. On macOS open the enclosed .app. This build has an ad-hoc signature for local testing only.

| Target | Preview launcher | Steam launch option |
| --- | --- | --- |
| win32-x64 | `RoverRallyPreview.exe` | `RoverRally.exe` |
| linux-x64 | `RoverRallyPreview` | `RoverRally` |
| darwin-universal | `Rover Rally Preview.app` | `Rover Rally.app/Contents/MacOS/RoverRally` |
| darwin-arm64 | Same macOS launcher, Apple Silicon | Same macOS executable |
| darwin-x64 | Same macOS launcher, Intel | Same macOS executable |

F11 and Alt+Enter switch fullscreen. Window resizing, native display density and the Chromium Gamepad API remain available. The game manages graphics Auto, manual quality and low-power settings. Chromium manages GPU fallback. Background throttling stays on. No override disables GPU safety checks or the Linux process sandbox.

## Reproduce the offline smoke test

Generate a test stage instead of a native bundle. The following commands use macOS ARM64 as an example. The automated check uses the Electron runtime for the build host. The check refuses a release stage and uses a disposable user-data directory.

```sh
npm run preview --prefix tools/rover-steam -- --from="$SITE" --out="$OUT" --target=darwin-arm64 --stage-only
node tools/rover-steam/node_modules/electron/install.js
npm run check-preview --prefix tools/rover-steam -- --stage="$OUT/preview/stage/darwin-arm64" --shots="$OUT/checks"
```

The check opens the real desktop renderer with its own preload, verifies the origin, sandbox, main-frame preview flag, storage, WASM, language resources, partial audio requests, fullscreen shortcuts, the first purchase, garage and solo grid. The Gamepad API check runs without a physical controller. Verify controller mappings, hardware acceleration, gamepad hot-plugging, overlay and high-DPI monitor changes on each release platform.

## Prepare release content after registration

Use your own numeric AppID and one distinct Steamworks depot ID per shipping platform. You can start with Windows alone and add other platforms later. The interactive helper uses only these public IDs and never uploads a build. Run `node tools/rover-steam/prepare.mjs --from="$SITE"`. Run the web build for every target against one unchanged source revision. Use the same output root. The tooling never takes a Steam password or publisher key.

```sh
npm run release --prefix tools/rover-steam -- --from="$SITE" --out="$OUT" --target=win32-x64 --app-id="$APP_ID"
npm run release --prefix tools/rover-steam -- --from="$SITE" --out="$OUT" --target=linux-x64 --app-id="$APP_ID"
npm run release --prefix tools/rover-steam -- --from="$SITE" --out="$OUT" --target=darwin-universal --app-id="$APP_ID"
```

The release root is `$OUT/steam/content/<target>`. Each OS folder contains its executable and only the required native Steam runtime. The universal macOS stage contains both distinctly named Node bindings and the vendor's universal dylib. The loader selects the matching architecture at runtime. The Windows and Linux bindings target x64.

The release step assembles packages without using a signing identity. Sign Windows binaries through your normal release process. Before macOS distribution, sign the app and nested native libraries with the publisher's Developer ID, configure the entitlements needed by Electron and the Steam overlay, notarize and staple. Follow [Electron signing guidance](https://www.electronjs.org/docs/latest/tutorial/code-signing) and [Valve's platform guidance](https://partner.steamgames.com/doc/store/application/platforms). Avoid changing app.asar after packaging.

## SteamPipe manifests

After assembling and signing the three release folders, generate the VDF files.

```sh
npm run vdf --prefix tools/rover-steam -- --out="$OUT" --app-id="$APP_ID" --win-depot="$WINDOWS_DEPOT" --linux-depot="$LINUX_DEPOT" --mac-depot="$MAC_DEPOT"
```

Omit depot switches for platforms that are not being released. The tool checks the selected native launchers, runtime fuses, inventory digests, packaged AppIDs, target libraries and matching game builds. It refuses a preview package. If shipping only one macOS slice use `--mac=darwin-arm64` or `--mac=darwin-x64`. Map each depot and launch option to its own operating system in Steamworks.

`steam/preview-scripts/app_build_<id>.vdf` defaults to SteamPipe Preview 1 and references the selected depot VDFs. SteamPipe writes its output to the sibling `build-output` folder. `--emit-upload` produces a separate local set of scripts under `steam/upload-scripts` with Preview 0. Neither mode invokes SteamCMD, uploads files, selects a live branch or changes a store listing. See [SteamPipe build scripts](https://partner.steamgames.com/doc/sdk/uploading).

For the first signed Steam test use a private branch. Check launch through the library, license failure, sign-in cancellation, reconnect, ownership, two-account separation, friends and overlay, the executable permission on Linux and both Mac architectures. The multiplayer server must allow the exact origin `rover://app` and validate Steam sessions before this test.

## Runtime boundary

The only game page is `rover://app/index.html`. The [custom protocol](https://www.electronjs.org/docs/latest/api/protocol) is registered as a standard secure scheme. The loader serves only named local entries from the immutable inventory, checks each on first access and retains no decoded media in the main process. The original single-script CSP hash and WebAssembly policy are preserved. The preview removes the external connection target. The release allows the one configured game socket, which must match both the web address and the account verifier.

The renderer runs with isolation and sandboxing, without Node, webviews or raw IPC. New windows, navigation, redirects and unrequested devices are blocked. The main process allows only user-confirmed file saves of local game exports. [Electron fuses](https://www.electronjs.org/docs/latest/tutorial/fuses) restrict the installed app to ASAR, disable Node environment/CLI overrides and remove extra file-protocol privileges. [Embedded ASAR checks](https://www.electronjs.org/docs/latest/tutorial/asar-integrity) are enabled on Windows and macOS. Every build also verifies the game inventory.
