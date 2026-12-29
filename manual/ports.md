# Build one Studio game for multiple platforms

Play a saved game, edit its Veyra rules, then build the same simulation for other devices. The game logic stays in the Veyra project. Each target supplies a different display, input and packaging host.

## First game in five minutes

From a clean Engine checkout, install the pinned dependencies and build the local player templates. Use a new directory for each export. This example creates six editable recordings, then builds Five Sparks for a browser and as a native simulation.

```sh
npm ci
npm run build:studio
node tools/ports-fixtures.mjs my-games
node --import ./tools/ports-source.mjs packages/studio/ports/cli.mjs build my-games/sparks.json --target web,source --out my-first-game
node --import ./tools/ports-source.mjs packages/studio/ports/cli.mjs check my-first-game
```

Open `my-first-game/web/index.html`, press **Play** and tap the five brass studs. Turn your phone sideways for larger targets. To verify the saved winning inputs on Linux or macOS with Make and a C11 compiler, run the following.

```sh
make -C my-first-game/source
./my-first-game/source/replay
```

The test ends at tick 145. A result of 1 means the player won. The two observed values are 5 lights and a goal of 5. The same fixture command produces Orchard, Midnight, Crossing, Tidepost and Prism. The [native export report](verified-native-ports.json) lists the frame, memory budget and platform checks for every game. The [earlier WebView report](verified-ports.json) covers the original player.

## Start in Studio

1. Open a game and choose **Export → Choose platforms**. Select the devices you need. The Steam option becomes available after you select at least one desktop build.
2. To embed the game in C or C++, select **Game ABI**. For Android or iOS, leave the default offline player selected if your project needs live animation from an imported model. Select **Native mobile player** to run the portable C renderer on the phone.
3. Download the project ZIP and unpack it. The original `index.html` is ready to play. The compiler and export command are included.
4. In the unpacked folder run the following with Node.js 22.18 or newer.

```sh
npm test
npm run ports:doctor
npm run build:ports
npm run check:ports
```

The downloaded ZIP does not require npm install for these steps. Compiling a desktop application still requires the appropriate system toolchain. The build writes to a new `release` folder. Choose a new destination for each subsequent build.

```sh
node ports/cli.mjs build . -t web,win32-x64,linux-x64 -o second-build --zig /path/to/zig
node ports/cli.mjs check second-build
```

The folder reader uses the current editable files. For a stage it loads `scene.json`, `rules.vey` and the referenced files under `assets`. For a board it loads `game.json`, `rules.vey`, its declared `modules` and sprites. It never uses an old HTML page, compiled Wasm or generated C as the source for a new build. If a compact `recording.json` exists, the builder applies its commands to the edited game and checks the final state. A mismatch stops the export before it publishes a new folder. Hand the full ZIP to an agent, including any regression recording.

## Start from a checkout

Run from the root of the Engine checkout. Run `npm ci` once and `npm run build:studio` before exporting a web player or mobile web view. Rebuild the templates after changing the player. Either supply a Studio JSON file or point the command at an unpacked Studio source folder.

```sh
node --import ./tools/ports-source.mjs packages/studio/ports/cli.mjs doctor --json
node --import ./tools/ports-source.mjs packages/studio/ports/cli.mjs plan game.json -t web,desktop --json
node --import ./tools/ports-source.mjs packages/studio/ports/cli.mjs build game.json -t web,desktop -o build-01
node --import ./tools/ports-source.mjs packages/studio/ports/cli.mjs check build-01 --json
```

The `desktop` shorthand targets this computer. `all` includes the Mac app and expects macOS, Apple development tools and Zig. Steam is included only with a depot configuration. Use `--recording take.json` for a separate take, `--size` to favour smaller native binaries and `--app-id com.example.mygame` for a stable mobile identity. Without an explicit identifier, the default is derived from the project title. Rename a project with an explicit identifier if you want to keep its identity.

The `plan` command validates input and recordings before any build. The `doctor` command lists detected tools and output types. Neither command installs dependencies or contacts a store. `check` compares the finished file tree with its manifest, including sizes and SHA-256 digests, and reruns the Steam inventory check when present. Run it before opening generated projects in IDEs or creating additional files under the release folder. Keep the initial manifest separately for an independent comparison. A checksum inventory is not a publisher signature.

## Choose a target

| Target | Result | Additional tools and runtime |
| --- | --- | --- |
| `web` | `web/index.html`, icons, manifest and offline service worker | Open the file directly for local play. Serve the whole directory over HTTPS for installation and offline reopening. |
| `macos` | `macos/Game.app` for the build Mac’s architecture | Apple developer tools. AppKit draws boards and Metal draws stages. Ad hoc signing is for local use. |
| `win32-x64`, `win32-arm64` | A Windows `Game.exe` for each selected CPU | Zig for cross-builds, or a GNU-compatible C compiler on the matching host. Uses Windows windowing and GDI. |
| `linux-x64`, `linux-arm64` | A Linux `Game` executable for each selected CPU | Zig for cross-builds, or cc locally. The interactive window loads the SDL2 runtime. Headless checks do not need SDL2. |
| `source` | `game.c`, `board.c`, public headers, portable player, artwork and Makefile | C11, system math library and an assembler supporting `.incbin` for the window or capture target. |
| `abi` | C11 game library, header, local art, host sample, tests and input map | Use a C11 compiler with Make, or CMake 3.20+ to build a shared or static library. |
| `android` | Android Studio project. Choose an offline WebView or C11 with JNI. | Android SDK 36, Build Tools 36.0.0, Android Gradle plugin 9.2.1, Gradle 9.4.1 and JDK 17. Minimum Android 8. The native project pins NDK 28.2.13676358 and CMake 3.22.1. |
| `ios` | Xcode project with an offline WebKit player or a UIKit host for C11, plus a separate simulator build script | Xcode and an installed simulator runtime. Deployment target iOS 15. Use an Apple development team for device distribution. |
| `unreal` | A plugin with an Actor Component, on-demand texture, Blueprint accessors, ID map and C++ host test | Unreal Engine 5.4+ and the project’s C++ toolchain to build the plugin. The independent host test only needs C and C++. |
| `steam` | Per-platform depots, preview script, upload template and local integrity manifest | Supply your own numeric app and depot IDs. SteamCMD, Steamworks access and branch configuration are separate. |

The browser and default mobile players run the same embedded WebAssembly. Native mobile hosts load a C11 game and its local artwork. The Studio build tools use Node to package artifacts. Finished Windows, Linux and Mac games execute Veyra-generated C11 code and do not load a JavaScript engine. The Windows and Linux players use a portable software renderer with articulated 3D meshes, a depth buffer, directional shadows, sprites, 2D effects and an ASCII status display. Pixel colours, type and shading vary between display backends. Compare simulation observations to test gameplay. Native and Unreal exports require fixed storage and held poses for imported GLB animation. The web target and both WebView hosts retain live animation support.

### Play and verify a recording

Use the project’s controls. The portable desktop player accepts mouse clicks, project action keys, Escape to pause and R to restart unless the game binds that key. The generated player maps pointer coordinates through the fitted board rectangle. `--verify` requires a recording and compares its full recorded observations. `--frame` renders to a new PNG. None of the following commands needs a display server.

On Linux x64, verify the recording and save a frame.

```sh
./build-01/linux-x64/Game --verify
./build-01/linux-x64/Game --frame 30 shot.png
```

On macOS, check the player inside the application bundle.

```sh
./build-01/macos/Game.app/Contents/MacOS/Game --verify
```

For C sources, run `make` and then `./replay`. Run `make portable` followed by `./portable --smoke` for the first frame. Use `make linux` or `make windows` on a matching host. The generated `board.h` defines the frame, action encoding, replay and lifecycle contracts.

The Windows host presents a top-down pixel buffer with [StretchDIBits](https://learn.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-stretchdibits). Linux uses the [SDL2 event queue](https://wiki.libsdl.org/SDL2/SDL_PollEvent) and [texture upload](https://wiki.libsdl.org/SDL2/SDL_UpdateTexture). The local HTML page can run from disk. For an installed site, [service workers require a secure context](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/register). The worker scopes its cache to this game’s directory, so updating one game leaves other games intact.

### Embed a game without a browser

From the engine checkout, create the six recordings in the first example. Then build one recording for a native host and both phones.

```sh
node --import ./tools/ports-source.mjs packages/studio/ports/cli.mjs build my-games/sparks.json --target abi,ios,android,unreal --mobile-runtime native --app-id game.example.fivesparks --out native-demo
node --import ./tools/ports-source.mjs packages/studio/ports/cli.mjs check native-demo
make -C native-demo/abi test
sh native-demo/unreal/Tests/run.sh
```

The two tests must agree on tick 145 and the final frame. The first builds a C game and verifies memory limits and independent instances. The second runs the C++ host used by the Unreal component and checks its blue-green-red-alpha texture bytes. To choose another game, replace `sparks.json` with `orchard.json` and use a new output directory.

The Game ABI is the interface between the game and your host. Start with `abi/demo.c`, `abi/veyra_port.h`, `abi/profile.json` and `abi/README.md`. The library exposes the following lifecycle.

1. Call `vgp_defaults`, set a maximum resolution, history length and memory limit, then call `vgp_measure`. The defaults fit a 960 × 640 box, 36,000 input ticks and 64 MiB per game. The budget includes the simulation, art, command log, frame and renderer buffers. Restore needs one extra temporary simulation. Host image copies, allocator overhead, the stack and device surfaces are separate.
2. Open a handle with `vgp_open` and `art.bin`. Give each world its own handle. Separate handles may run concurrently. Serialize calls using the same handle.
3. Pass action bits with `vgp_buttons` and touch events with `vgp_contact`. Use stable IDs. One pointer can act on the game surface alongside multiple held controls. A short tap survives until the next simulation tick. Pass elapsed nanoseconds to `vgp_advance`. A single call consumes at most 100 milliseconds of elapsed time.
4. Read the observations, world nodes, events and shapes from `vgp_read`. Use `vgp_pixels` to borrow a frame or `vgp_copy` for a checked RGBA or BGRA copy. Borrowed pointers expire on the next change to the handle.
5. Call `vgp_pause` when play is interrupted. `vgp_save` records a bounded command stream. For a 120 Hz game, 36,000 ticks cover five minutes. Once the history fills, play continues and saving reports a capacity error. A damaged, incompatible or over-budget checkpoint leaves the current session unchanged. A successful `vgp_load` restores the game paused.
6. Close the handle with `vgp_close`. Use another handle for a replay preview if the player needs to return to a live session.

### Phone controls and builds

A stage combines independent touches for walking and jumping. A side view omits forward and back controls. Boards expose only the actions marked for touch in Studio, preserve quick taps until the next tick and transform portrait directions back to world coordinates. Direct taps work even on boards with no buttons. Losing focus clears held controls. Visibility changes suspend simulation. For the WebView, see the root `input.json`. The native hosts use `profile.json` alongside `art.bin`, including when the same build also contains a web target.

For Android, open the generated project or run `gradle :app:assembleDebug` inside it. In the default build the Activity loads a single local document using [loadDataWithBaseURL](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content#loaddatawithbaseurl) with no Internet permission and no native JavaScript bridge. See [build commands](https://developer.android.com/build/building-cmdline), [toolchain compatibility](https://developer.android.com/build/releases/agp-9-2-0-release-notes) and [signature verification](https://developer.android.com/tools/apksigner).

For iOS, open `Game.xcodeproj` and select the Game target, or run `sh simulator.sh` in a fresh copy. In the default build the app grants [WebKit file access](https://developer.apple.com/documentation/webkit/wkwebview/loadfileurl(_:allowingreadaccessto:)) only to its bundled HTML. A [simulator or device](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices) is needed for a launch test. The simulator build is not an App Store signature or a device archive.

For a native Android build, use Android Studio’s [CMake integration](https://developer.android.com/studio/projects/gradle-external-native-builds). The APK contains arm64-v8a and x86_64 libraries. The [JNI bridge](https://developer.android.com/ndk/guides/jni-tips) copies the frame into a reusable bitmap. The linker requests [16 KiB page alignment](https://developer.android.com/guide/practices/page-sizes). On iOS, UIKit receives [multiple touches](https://developer.apple.com/documentation/uikit/uiview/ismultipletouchenabled) and [CADisplayLink](https://developer.apple.com/documentation/quartzcore/cadisplaylink) schedules the same fixed-step game.

Both native players use a separate game for **Replay**. **Back** returns to the saved run. Moving to the background pauses and attempts to save a local checkpoint within the history limit. **Reset** starts over. A new project fingerprint invalidates earlier saves. Use a distinct application ID for each game that players should be able to install side by side.

### Android Studio and navigation checks

For a device build, use the official Android SDK. The developer tools used to compile a local proof and the supported public build path are described separately here.

1. Open the exported `android` directory in Android Studio and wait for project sync. Use SDK Manager to confirm that the Android 16 platform (API 36), Build Tools 36.0.0 and Platform Tools are installed. This project uses Gradle 9.4.1 and JDK 17. It does not ship a Gradle wrapper.
2. Select the app configuration, then select your own test device or an [Android Virtual Device](https://developer.android.com/studio/run/managing-avds) with a compatible system image. Use **Run** and wait for the game title and playfield. See [running an emulator](https://developer.android.com/studio/run/emulator).
3. Test in portrait and landscape with both three-button navigation and gesture navigation. Rotate while holding an action, return from the background and confirm that no movement remains latched. Try two simultaneous touches in Orchard, then a short tap in Five Sparks.
4. The Android host reserves space around the WebView for the status bar, navigation bar, display cutout and gesture edges. This protects controls placed near the bottom corners. The game has no external navigation history. In WebView mode, Android Back leaves the Activity. In native mode it first closes a replay or pauses a running game. Press it again while paused to exit. See [window insets and system gestures](https://developer.android.com/develop/ui/views/layout/edge-to-edge) and [touch target guidance](https://support.google.com/accessibility/android/answer/7101858?hl=en).

Once the Gradle dependencies are cached, the following optional test uses only an already running, dedicated emulator. Replace the sample serial with the one from `adb devices`. It refuses physical devices and existing installs with the same app ID. It installs each debug build, checks a private WebView startup report, saves a screenshot and removes the app it just installed. Omit the emulator argument for a build-only check.

```sh
node tools/ports-android-test.mjs --root .tmp/full --out .tmp/android-device --emulator emulator-5554
```

**What was checked locally.** Android Studio’s complete SDK platform and emulator image were unavailable on the test Mac. A separate local build compiled Java against Android 16 framework classes from Robolectric, converted the classes with D8 and packed resources with Google AAPT2. The six APKs passed v2 and v3 signature verification using an ephemeral test key. The embedded HTML and WebAssembly matched the corresponding browser and iOS builds. Chromium and WebKit tested the controls, including narrow and landscape layouts. These results do not confirm a Gradle build, device startup, Android system gesture handling or store acceptance. Production signing needs the publisher’s own key.

The native check also built six debug APKs with Eclipse Compiler for Java, D8, AAPT2, Clang and LLD. It used the public [Android Open Source Project headers and platform stubs](https://android.googlesource.com/toolchain/prebuilts/ndk/r17/+/refs/heads/main/) for API 26. All twelve native libraries passed architecture and 16 KiB load alignment checks. Both signature schemes verified. The same JNI methods reproduced the reference frames on a desktop Java virtual machine.

A separate [Robolectric](https://robolectric.org/getting-started/) 4.18 test ran the generated Activity on an Android 15 (API 35) framework inside a desktop JVM. It loaded each debug APK’s manifest and artwork, used the Java classes from before D8 conversion and linked the same C sources for the host CPU. It checked the game surface, quick taps, simultaneous controls, keyboard input, simulated insets, orientation changes, pause, recreation, checkpoint recovery and rejection of a damaged save. Every replay reached the expected tick and frame. The portrait layout now fits Tidepost’s full objective on the tested 392 dp screen.

This framework check does not execute the APK’s DEX or Android native libraries. Verify Gradle output, installation, startup, real system gestures and performance on a device or SDK emulator before distribution.

### Stage a Steam build

The following example IDs are test data. Replace them with IDs assigned to your game by Steamworks. Give each desktop target its own depot. Confirm the operating systems and architectures you intend to distribute with Valve.

```json
{
  "appId": 1000,
  "description": "Internal playtest",
  "depots": { "win32-x64": 1001, "linux-x64": 1002 }
}
```

```sh
node ports/cli.mjs build . -t steam --steam steam.json -o playtest
node ports/cli.mjs steam-check playtest/steam --json
```

The local dry run validates launch paths, executable formats, file inventories, SHA-256 values and generated VDF scripts. Open `launch-options.json` for the install-relative paths to enter in Steamworks. The file also names each local binary to test. Each depot installs under its own target directory so two CPU builds cannot overwrite each other. On macOS choose the app bundle. The [Steam depot architecture setting](https://partner.steamgames.com/doc/store/application/depots) distinguishes 32 and 64 bits. Verify which installations can receive each CPU version before assigning ARM64 and x86-64 packages. It does not contact Steam. After reviewing the output, an authorized partner can run the preview script in SteamCMD to have Valve’s own tools check the mappings. **Stop at preview for a build request.** Only a separate, explicit release instruction authorizes uploading. Keep the `upload_APPID.vdf.example` template out of automated runs. Its name avoids standard `*.vdf` selection, but passing its contents directly to SteamCMD can upload data. For an authorized upload, copy the complete verified Steam folder and rename the template to `upload_APPID.vdf` inside the copy. Review the app and depot IDs again before using that script. It stages a build without selecting a live branch. Never put credentials in the project or VDF files. Confirm packages, depot assignment, launch options and installation on a private branch before manually selecting a public build. See [Valve’s SteamPipe guide](https://partner.steamgames.com/doc/sdk/uploading).

### Use the simulation in Unreal

Copy the generated `Plugins/VeyraGame` folder to a C++ Unreal project, enable the plugin and rebuild the Editor target. Add the component to an Actor. Its fixed clock advances the generated C simulation, and Blueprint calls supply inputs and read node positions, shapes and observations. The `Bindings.json` file maps project names to indices. The generated README contains a concrete C++ example. Use your own Unreal actors for presentation or put the exported game on a surface.

For a playable panel, add an Image inside a Scale Box in a Widget Blueprint. On Event Tick call **Update Game Texture** on the component. Bind a returned texture to the Image with **Set Brush From Texture** when it first becomes available. The component refreshes the same texture and permits two in-flight transfers. While both buffers are busy, it skips the visual update and keeps the simulation running. Convert the pointer to the visible image’s normalized coordinates, ignoring letterbox margins. Use **Read Event** for effects and sounds. Use **Save Checkpoint**, **Start Replay** and **Is Replay Match** for playback, then **Load Checkpoint** and resume.

Keep the generated Content files next to the plugin so [UnrealBuildTool stages them](https://dev.epicgames.com/documentation/en-us/unreal-engine/integrating-third-party-libraries-into-unreal-engine). The [texture update API](https://dev.epicgames.com/documentation/en-us/unreal-engine/API/Runtime/Engine/UTexture2D) supplies pixels on demand. The application still owns its levels, audio, input and platform packaging.

Run `sh Tests/run.sh` inside the Unreal export to check two independent game instances, recorded state and reset through a C++ consumer. That check does not exercise UnrealHeaderTool or the Editor. See [plugin layout](https://dev.epicgames.com/documentation/en-us/unreal-engine/plugins-in-unreal-engine) and [module rules](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-engine-modules).

## Agent interface

The source module exposes the same checks as the command line.

```js
import {
  readProject,
  plan,
  exportGame,
  checkExport,
} from './packages/studio/ports/index.mjs'

const { project, recording } = readProject('my-game')
const options = {
  recording,
  target: ['web', 'android', 'ios'],
  out: 'release-03',
}
console.log(plan(project, options))
const built = exportGame(project, options)
console.log(checkExport(options.out), built.artifacts)
```

An example request for a coding agent follows.

> Open this Studio project. Run its existing tests, check the last recording against the editable rules, and build web, Linux x64 and Android into a new directory. Report the first changed observation if replay fails. Verify the file inventory, render tick 30 and list what ran on each platform. Leave deployment and signing credentials untouched.

## Release checks

The fixtures cover Orchard, Midnight, Crossing, Tidepost, Prism and Sparks. The core suite exercises recorded and unrecorded projects, rejection of stale expectations, native frame captures, C++ interoperability and failed-output cleanup. Running the full suite on a Mac with Zig and Xcode also produces Windows, Linux and Mac applications, mobile projects, local Steam fixtures and six simulator bundles.

```sh
node tools/ports-test.mjs --out .tmp/portable
node tools/ports-test.mjs --out .tmp/full --zig /path/to/zig --macos --simulator --sanitizer
node tools/ports-cross-test.mjs --root .tmp/full --out .tmp/host-report
node tools/ports-browser.mjs .tmp/full
node tools/ports-browser.mjs .tmp/full --webkit
node tools/ports-ios-test.mjs --root .tmp/full --out .tmp/ios-report
node tools/ports-archive-test.mjs --out .tmp/studio-exports --all --screens
node tools/ports-archive-test.mjs --out .tmp/studio-native --all --native
node tools/ports-archive-test.mjs --out .tmp/studio-steam --all --native --steam
node tools/ports-cross-test.mjs --root .tmp/full --out .tmp/depot-report --steam
node tools/ports-abi-test.mjs --out .tmp/abi --simulator
node tools/ports-ios-test.mjs --root .tmp/abi --out .tmp/native-ios
node tools/ports-android-test.mjs --root .tmp/abi --out .tmp/native-android
```

For a portable C and C++ check, omit `--simulator` from the ABI test. Add `--jdk /path/to/jdk` to check the native bridge on a desktop JVM. Run the ABI test again with `--sanitizer` in a fresh directory, without the JVM. The Android test requires an installed SDK and cached Gradle toolchain. Supply `--packages DIRECTORY` to verify existing trusted debug builds named `DIRECTORY/PROJECT/debug.apk` instead. A separately named, dedicated emulator is required for `--emulator`.

To test a foreign executable, copy the cross-test script, evidence.json and the six corresponding target directories to a compatible machine. Run the cross-test command there. With an emulator, supply explicit arguments such as `--target win32-x64 --runner wine`. The test matches executable checksums before it runs a recording and renders frame 30.

The archive test uses freshly built Studio pages. It downloads the project from both editors, executes the packed command offline, changes only `rules.vey`, calls a new visible function in the resulting WebAssembly and checks that old generated files are unchanged. Its Sparks case changes a game rule and requires the old replay to fail. The optional `--steam` check builds the current desktop target. It uses test IDs and checks that only the preview is an app-build VDF. It never launches SteamCMD. The browser test requests a fresh URL after the server starts refusing all game files and checks portrait and landscape controls.

On a machine with a configured Android SDK and populated Gradle cache, run `node tools/ports-android-test.mjs --root .tmp/full --out .tmp/android-report`. This intentionally uses offline Gradle and checks debug signatures and embedded content. It does not install an application on a connected device.

The `--sanitizer` option checks undefined behaviour, bounds and float-to-integer conversions in the portable player. Use `--asan` to add AddressSanitizer on a supported host. Neither option instruments Apple’s graphics frameworks or the cross-built release binaries. Test foreign executables with their own operating system or compatibility environment before distributing them.
