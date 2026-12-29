# Export a Studio game

Use the platform picker in Studio or the `veyra-ports` command. Both build the current project and verify a recording when one is attached. Builds stay local. The exporter never starts a store client or uploads a game.

## Start with the editor

1. Choose **Export → Choose platforms** and select the targets. Android and iOS use the offline web player by default. Select **Native mobile player** for a C11 game with local checkpoints.
2. Select **Download project**, unzip the archive and open the extracted folder. You can play `index.html` immediately.
3. With Node.js 22.18 or newer, run the commands below. The archive includes the compiler and exporter. These steps require no package installation.

```sh
npm test
npm run ports:doctor
npm run build:ports
npm run check:ports
```

The result is a new `release` directory. Keep it unchanged until the inventory check passes. To rebuild after an edit, choose a fresh path.

```sh
node ports/cli.mjs build . --target web,abi --out release-02
node ports/cli.mjs check release-02
```

An extracted project includes `scene.json` or `game.json`, `rules.vey` and any relevant modules and assets. The next build reads these files. If a change breaks the saved outcome, the exporter stops before writing a release. Inspect that change before recording a new expected result.

## Try a complete recording from an installed package

Use a project with `@veyra-lang/studio` and `@veyra-lang/engine` installed. Save the following code as `record.mjs`. The sample walks through Orchard, jumps and reaches the gate.

```js
import { writeFileSync } from 'node:fs'
import { Stage } from '@veyra-lang/engine/runtime'
import { sampleScene } from '@veyra-lang/engine/templates'
import { expandInputs } from '@veyra-lang/engine/scene'

const game = new Stage(sampleScene('orchard'))
try {
  for (const command of expandInputs([[2, 89], [18, 100], [2, 177]])) game.step(command)
  const recording = game.replay()
  if (!recording.state.won || recording.state.tick !== 366) throw Error('Orchard failed')
  writeFileSync('orchard.json', JSON.stringify(recording), { flag: 'wx' })
} finally {
  game.dispose()
}
```

Run these commands from the same directory. The offline option uses the installed command.

```sh
node record.mjs
npm exec --offline -- veyra-ports doctor --json
npm exec --offline -- veyra-ports plan orchard.json --target web,abi,ios,android,unreal --mobile-runtime native --json
npm exec --offline -- veyra-ports build orchard.json --target web,abi,ios,android,unreal --mobile-runtime native --out orchard-build
npm exec --offline -- veyra-ports check orchard-build
```

Open `orchard-build/web/index.html`. With Make, a C11 compiler and C++17, run both host checks after verifying the exported inventory. Both should report tick 366 and the same final frame. The first checks independent instances, input, memory limits and save restoration. The second runs the C++ owner used by the Unreal component.

```sh
make -C orchard-build/abi test
sh orchard-build/unreal/Tests/run.sh
```

For the default phone players, use a separate directory.

```sh
npm exec --offline -- veyra-ports build orchard.json --target ios,android --out orchard-webview
npm exec --offline -- veyra-ports check orchard-webview
```

## Find the output

All paths below are relative to the selected output directory.

| Target | Entry or project | Requirements |
| --- | --- | --- |
| `web` | `web/index.html` | Open the file directly. Host the whole `web` directory over HTTPS for service-worker caching and offline reopening. |
| `macos` | `macos/Game.app` | Apple developer tools on a Mac. Builds for that Mac’s CPU, with an ad hoc local signature. |
| `linux-x64`, `linux-arm64` | `linux-x64/Game` or `linux-arm64/Game` | A matching C toolchain or Zig. Graphical windows load SDL2. Headless checks work without it. |
| `win32-x64`, `win32-arm64` | `win32-x64/Game.exe` or `win32-arm64/Game.exe` | A matching GNU-compatible C toolchain or Zig. Uses Windows GDI. |
| `source` | `source/Makefile` | Editable C11 simulation and player. `make` builds the replay checker. `make portable` needs an assembler with `.incbin` support. |
| `abi` | `abi/veyra_port.h` | C11, local art, host demo, tests, Makefile and CMake project. |
| `ios` | `ios/Game.xcodeproj` | Xcode. Deployment target iOS 15. For the simulator, run `sh simulator.sh` inside a fresh copy of `ios`. |
| `android` | `android/settings.gradle` | Open `android` in Android Studio. SDK 36, Build Tools 36.0.0, Android Gradle plugin 9.2.1, Gradle 9.4.1 and JDK 17. Minimum runtime API 26. |
| `unreal` | `unreal/Plugins/VeyraGame/VeyraGame.uplugin` | Unreal Engine 5.4+ with its C++ toolchain. |
| `steam` | `steam/launch-options.json` and `steam/scripts/preview_APPID.vdf` | One assigned Steam app ID and a depot ID per targeted desktop build. |

The default target is `web`. `desktop` selects this computer. `all` requires a Mac with Apple tools and Zig and omits Steam unless a depot configuration is supplied. Use `--zig PATH` for a local cross-compiler, `--size` for smaller native output and `--recording TAKE.json` for a separate recording.

On a compatible machine, run a trusted desktop binary with `--verify` to check its recording. Use `--frame 30 shot.png` to render tick 30 into a new file. The Mac binary is `macos/Game.app/Contents/MacOS/Game`. Linux and Windows share the software renderer. Apple desktop builds use AppKit or Metal. Compare game state between different renderers, as shading and text can differ.

## Choose a mobile runtime

Both phone players support offline play, direct taps, simultaneous controls and automatic pausing. Use `--app-id com.example.game` to keep a stable identity across renamed builds. Without that option the ID is derived from the project title.

| Setting | iOS | Android |
| --- | --- | --- |
| `--mobile-runtime webview` (default) | WKWebView opens `ios/game.html`. | System WebView loads `android/app/src/main/assets/game.html`. |
| `--mobile-runtime native` | UIKit, display refresh callbacks and the sources and assets in `ios/Native/`. | A Java Activity and JNI with C11 sources in `android/app/src/main/cpp/` and local data under `android/app/src/main/assets/`. |

The default players use embedded WebAssembly and support live imported model animations. Native builds use fixed storage and held poses for those assets. The native Android project pins NDK 28.2.13676358 and CMake 3.22.1 and targets arm64-v8a and x86_64. Run `gradle :app:assembleDebug` from `android` after installing the required SDK components. Check the generated project’s README before testing on a device.

The web control profile is in `input.json`. The native runtime reads `profile.json` beside `art.bin`. It clears controls on interruption, attempts a private checkpoint on suspension and uses a separate simulation during **Replay**. **Back** from a replay restores the live session paused. A different project fingerprint invalidates an old save. Device signing, performance, system navigation and distribution require separate checks.

## Embed the library

The Game ABI is the interface between the host and the game. Read `abi/README.md` and `abi/demo.c`. Start with `vgp_defaults` and `vgp_measure`, then call `vgp_open` with the bytes of `art.bin`. Each handle owns its state. Separate handles may run concurrently. Serialize operations on a single handle.

- The defaults fit a 960 × 640 box and cap each handle at 64 MiB. The reported storage covers the simulation, artwork, command log and rendering buffers. A restore temporarily needs a second simulation. Additional host images, allocator overhead, the stack and device surfaces are separate.
- Supply elapsed nanoseconds to `vgp_advance`. One call consumes at most 100 ms. Use `vgp_contact` for up to 16 simultaneous contacts with one game-surface pointer. Use `vgp_buttons` for keyboard and gamepad actions.
- `vgp_read` exposes observations, events, shapes and scene nodes. A borrowed `vgp_pixels` frame expires on the next change to the handle. Use `vgp_copy` for a checked RGBA or BGRA copy.
- `vgp_save` retains up to 36,000 ticks by default, equal to five minutes at 120 Hz. Play can continue after that limit, but a new save reports a capacity error. A rejected restore preserves the current session. A successful `vgp_load` pauses the restored game. Close each handle once with `vgp_close`.

## Stage a Steam build

Save the following as `steam.json`. The example uses test IDs. Replace them with values assigned to your game and check the intended CPU and operating system for each installation.

```json
{
  "appId": 1000,
  "description": "Internal playtest",
  "depots": { "win32-x64": 1001, "linux-x64": 1002 }
}
```

```sh
npm exec --offline -- veyra-ports build orchard.json -t steam --steam steam.json -o playtest
npm exec --offline -- veyra-ports steam-check playtest/steam --json
```

The dry run verifies the inventory, file hashes, launch paths, CPU formats and SteamPipe scripts. Each target has a separate installation subdirectory. Enter the paths from `launch-options.json` in Steamworks. Review depot ownership and CPU availability, especially when two builds use 64-bit CPUs. See [Valve’s SteamPipe guide](https://partner.steamgames.com/doc/sdk/uploading).

**Stop after the local check for a build request.** An authorized partner can optionally run `preview_APPID.vdf` in SteamCMD to validate the mappings. Keep `upload_APPID.vdf.example` outside automation. Its contents can upload data if passed directly to SteamCMD. Only after separate authorization, copy the complete verified Steam folder, deliberately rename the template to `upload_APPID.vdf` in the copy and review the IDs again before uploading. Neither file selects a live branch. Test a private installation before releasing. Integration with achievements, cloud saves and publishing remains separate.

## Integrate with Unreal

Copy `unreal/Plugins/VeyraGame` into the project’s Plugins folder, enable the plugin and rebuild the Editor target. Place a **Veyra Game Component** on an actor. Call **Set Controls** with the action bits from `Bindings.json` and normalized pointer positions inside the displayed image. Read nodes, shapes, events and observations for actor logic.

For a playable surface, call **Update Game Texture** on each widget tick. Bind the returned texture to an Image or dynamic material when first available. The component uses two bounded transfer buffers. A busy renderer skips presentation until the next request while simulation ticks continue. Keep the two Content resources with the plugin. The generated README shows a C++ example. The local host test exercises simulation and BGRA data. Test Blueprint bindings, texture presentation and packaging in the Editor.

## Automate a local build

The package API accepts the same targets, input and runtime as the CLI.

```js
import { readProject, plan, exportGame, checkExport } from '@veyra-lang/studio/ports'

const { project, recording } = readProject('orchard.json')
const options = { recording, target: ['web', 'android', 'ios'], mobileRuntime: 'native', out: 'another-build' }
console.log(plan(project, options))
const result = exportGame(project, options)
console.log(checkExport(options.out), result.artifacts)
```

An example request for a coding agent follows.

> Read the current game files and check the saved recording. Build web, native Android and the C library in a fresh directory. Verify the inventory and replay, then report which checks ran on which platform. Keep all work local and leave accounts, signing credentials and publication untouched.
