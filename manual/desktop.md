# Ship a desktop game

A Studio project contains its rules, controls, artwork and level data. Keep that file. You can build a browser page, a macOS application and a portable C11 simulation from it. The macOS application draws 2D boards with Quartz and stages with Metal. It runs offline without Node.js, a web view or a WebAssembly runtime.

In the [Mac editor](studio.md#run-studio-locally), press Command-B to build the open game without a terminal. The commands below also work with projects saved from the browser.

For Windows or Linux, select **Export → Choose platforms** in Studio. Pick the operating system and CPU, then **Download project**. Unzip it and run `npm run ports:doctor`, `npm run build:ports` and `npm run check:ports`. See the [platform guide](ports.md) for cross-compilation, mobile builds and Steam preparation.

## Build a playable desktop copy with an agent

> From the supplied Studio export, build a new Mac app and a portable C11 project. Reproduce the recording, compare its tick and final observations, and save a PNG from the jump. Keep the original project unchanged.

## Get a board and a recording

1. Open [Five sparks](https://veyra-lang.github.io/engine/studio/play.html#sparks). Use **Play**, light the five studs and open **Export**.
2. Choose **Editable project**. This saves `game.json`. A saved project always starts from its initial state.
3. Choose **Recording**. This saves `play.json`, which contains the same game, your inputs and the final values. If the option is missing, start a new run and play at least one tick. Editing a script during a run can break its recording history.

Work from the directory containing the files. Install the [Studio command](studio.md#run-studio-locally) and make sure you have Node.js 22.18 or newer. The Mac build uses Apple's command line developer tools. Check that `cc --version` works before you start.

## Build straight from the browser

Choose **Export**, then **Desktop project**. Unzip `desktop.zip` and open a terminal in its `desktop` folder. This route needs a C compiler and Make. It works offline without installing any npm packages.

```sh
make
```

The build plays your recorded inputs and prints the final values. On macOS, use `make play` to start a new round in a window. The desktop folder is also part of **Complete project**. After editing a downloaded project, use `npm run build:desktop` at its root to regenerate its C sources. That command, `npm test` and `npm run preview` use the included compiler and work offline before dependency installation.

## Choose a target

| Output | Command | What the player needs |
| --- | --- | --- |
| Browser | `npx veyra-studio build game.json -o sparks.html` | A current browser |
| Mac application | `npx veyra-studio build game.json --native -o Sparks.app` | macOS on the architecture you built for |
| Godot 4.8 project | `npx veyra-studio build play.json --godot godot -o game` | A matching editor and C compiler for the build |
| C11 project | `npx veyra-studio build play.json --source -o sources` | A C11 compiler to build the included command-line player |

Use a new name for each build. Studio refuses to overwrite an existing output. Add `--size` to either desktop command to favour smaller code. This switch does not rescale the artwork.

Open `Sparks.app` from Finder. The keys come from the game's input map. In Five sparks you can move with the arrows and use Space to light a stud. Click inside the board to use a pointer. Escape pauses or resumes. Option-R restarts. On the result screen, click or press Space to play again.

## Build a 3D level

Open [Orchard run](https://veyra-lang.github.io/engine/studio/index.html#orchard), choose **Show a run** and wait for the character to reach the gate. Save the editable scene and a replay. The project archive uses `scene.json` and `replay.json`.

```sh
npx veyra-studio build scene.json --native -o Orchard.app
npx veyra-studio build replay.json --native -o Test.app
./Test.app/Contents/MacOS/Game --verify
./Test.app/Contents/MacOS/Game --frame 125 jump.png
```

With the original inputs, Pip has picked up one light and left the ground by tick 125. The final state is a win with three lights and 500 points at tick 366. Change a rule and use the original inputs to see which observation changes first.

The app contains a native C11 simulation, a compressed mesh and Metal shader source. The build reuses the same model geometry that Studio draws in the browser. At runtime the game sends transforms to the GPU for the current tick. The display presents the result directly from a Metal layer. The PNG command reads the frame back to the CPU.

A 3D stage needs a Metal device for the window and PNG export. Its `--verify` command works without a graphics device. With **Desktop project**, run `make` to check the recording or `make play` to open a local window. Keep `scene.zlib` and `stage.metal` next to an executable made with Make.

## Rewind, take over and send a run back to Studio

The controls below the board work with mouse and keyboard. Pause, drag the timeline to a mistake and press Play. The original inputs continue from the selected point. Steer or click the board to replace the rest of the run with new input. The button next to Play moves back one second. A game built from a recording has a separate button that restores the original attempt at any time.

Use Command-S to save `recording.json`. It contains button and pointer commands and the final observations. It omits the game's source and artwork. To replay it in the browser, open the matching game in Studio. Select the project name, choose **Open a file** and load the recording. The editor reports whether the final observations match. A mismatch can indicate different rules, object positions or controls. Keep the project alongside any input file you want to reuse.

The Mac player keeps at most 36,000 input words. That's five minutes at 120 ticks per second. It continues playing beyond the limit. To save a longer game's first minutes, drag the slider into the recorded region before using Command-S. Seeking to an earlier point runs the simulation again from the start in short batches. Very long runs can take several refreshes.

## Make the Mac prove it saw the same ending

Compile the recording and play it without opening a window.

```sh
npx veyra-studio build play.json --native -o Recorded.app
./Recorded.app/Contents/MacOS/Game --verify
./Recorded.app/Contents/MacOS/Game --frame 0 first.png
```

The verifier prints the final tick, outcome, observations and drawing counts. It exits with status 4 if the tick, outcome or any recorded observation differs. Check the exit code in a build job. A successful result only covers the observations declared in this game. Add hidden observations for details such as the number of unlit studs or a collision counter.

Replace `0` with the final tick from the report to see the last frame. A PNG contains the board at the project's resolution, without the window or pause overlay. Use a fresh path. A recording accepts frame numbers up to its last input. A plain project accepts up to 36,000 ticks with no input. PNG capture supports at most 16,777,216 pixels. Text rasterisation and gradients can differ from the browser even when positions and colours agree.

## Check an edit against a saved run

**Complete project** downloads a folder in which `recording.json` holds only the commands and observations. Its matching project lives in `game.json`. After editing `rules.vey`, use the project's build script to refresh `dist/game.json`. Then pair the new board with the old inputs.

```sh
npm run preview
npx veyra-studio build dist/game.json --recording recording.json --native -o Edited.app
./Edited.app/Contents/MacOS/Game --verify
```

If the result changes, open the original `play.json` in Studio. Pin the run, change the relevant rule and use **Compare** to find the first different observation. Changing the action order changes the meaning of recorded bits. Keep that order stable when testing a rule change.

## Profile a recorded game

Use any recorded game you built with `--native`. The app can draw at selected ticks and measure the time spent on each part of the frame.

```sh
./Recorded.app/Contents/MacOS/Game --profile > run.json
./Recorded.app/Contents/MacOS/Game --frames snapshots
```

Open [Game frame timings](https://veyra-lang.github.io/veyra/benchmarks/frames.html), choose **Open JSON** and select `run.json`. Select **Rules per tick** to see how long the Veyra simulation took, including its checks. Switch to **Drawing** to find expensive scenes. **Jump to peak** selects the largest value in the chosen series. The local file stays in the browser.

The profile covers up to 180 sampled frames. It advances every recorded input and draws only the last state in each interval. For a 7,200-step game each row contains 40 steps and one draw. The Metal timer includes command submission and waiting for the GPU. The Quartz timer includes drawing into a bitmap. Neither includes shader startup or screen refresh. Short operations can be smaller than the clock resolution.

The second command produces matching PNGs in a new directory. At tick 120 look for `000120.png` if that tick is a sample. A long run can generate hundreds of megabytes of images. Use `--frame` instead to save just one.

### Put the pictures on the timeline

A single command writes both the measurements and the images to a new folder. It runs the game twice. The first pass collects timings. The second pass saves pictures. The cost of encoding a PNG is outside the measurement.

```sh
./Recorded.app/Contents/MacOS/Game --capture take
```

Open [the frame explorer](https://veyra-lang.github.io/veyra/benchmarks/frames.html) and choose **Open JSON**. Select `run.json` and the PNGs from **take** in the same file picker. On macOS, press Command-A inside the folder. Drag the slider or choose **Jump to peak**, then **Show this frame**. The browser reads one picture at a time. It checks the file size, image dimensions and SHA-256 checksum against the timing record. A missing or mismatched picture leaves the timings available. Opening `run.json` alone also works.

For a sample game on the site, **Play from here** loads the same inputs up to that tick and pauses in Studio. Take control to try another move. Browser graphics may differ from the captured desktop frame. At the end of a winning run the link becomes **Inspect finish**.

### Choose the memory tradeoff

Under **Memory for this build**, **Veyra state** is the size of the fixed simulation structure. **Frame storage** is the size of the C structure that holds draw commands, observations and scene data. These two sizes exclude stack frames and any separately allocated memory.

For 2D games, **Quartz drawing cache** is the peak retained pixel and shape data observed at the sampled ticks. Quartz can keep a backdrop and up to 384 unchanged drawing commands. On a water surface the waves and foam remain live. A separate cache can hold the painted faces of up to 32 rocks. Each cache is bounded. The backdrop has room for 4,194,304 pixels, and rock faces share 524,288 pixels. A resize changes the pixel grid, so retained surfaces are rebuilt at the new scale. Antialiased edges may differ slightly when the renderer combines translucent layers.

For lower memory use, disable these caches in a native build. The simulation and the input file stay the same.

```sh
npx veyra-studio build play.json --native --no-drawing-cache -o Direct.app
./Direct.app/Contents/MacOS/Game --profile > direct.json
```

Open each file in the frame explorer to see the cost on your own Mac. The numbers omit the rest of the process, GPU resources, decoded images, the input history and display buffers. The Metal renderer for stages has separate storage and ignores this option.

## Run without a window

From the `sources` directory created above, use a C11 compiler with support for the standard math library.

```sh
cc -std=c11 -O3 -ffp-contract=off game.c board.c replay.c -lm -o replay
./replay
```

On success the portable player prints the final state in project order. Result 0 means running, 1 means won and 2 means lost. A failed simulation step returns an error. With a recording, the player checks the tick, outcome and every observation. If a value differs, the portable driver and the Mac player's `--verify` command print only the first differing field, its expected value and the value reached. The diagnostic goes to standard error. Standard output stays empty and the process returns status 4.

In your own renderer, `vg_verify(frame)` returns the mismatch code. To get the field ID and its two numbers as well, pass a `vg_difference` to `vg_verify_detail(frame, &detail)`. Boolean values use 0 and 1. Both functions return −1 without a recording, 0 for a match, 1 for the tick or outcome, 2 for the number of observations and 3 plus the zero-based index for a differing observation.

| Source | Responsibility |
| --- | --- |
| `game.c` and `game.h` | The compiler's C11 translation of the Veyra rules and generated bindings |
| `board.c` and `board.h` | Frame data, observations, command packing, metadata and embedded PNGs |
| `replay.c` | A portable example of creating a game, advancing it and reading the result |
| `player.m` and `drawing.m` | The macOS window, input events, text and drawing code |

To embed the game, create one `vg_game` with `vg_create`. Read its initial frame with `vg_read`. Pass one `vg_command` word to `vg_step` for every elapsed simulation tick. The clock comes from `frame->hz`, independent of the display's refresh rate. Use `vg_read` after advancing, render the returned shapes in order and release the game with `vg_free`. Frame pointers belong to the game. Copy any data you need to keep across frames. The exported README describes the data layout and the top-left origin.

## Scope of this target

- A 2D board renders its layers directly. Both 3D and side-view stages use meshes. The export accepts up to 400,000 triangles, 2,048 moving or static parts and 4,194,304 texture pixels. Base colour maps and vertex colours transfer. Additional normal, occlusion, emission and roughness textures do not. Camera movement, background details, shadows and transparency can differ from WebGL.
- The compiler limits simulation memory and work per tick. The drawing host separately owns its frame arrays, decoded assets, window and graphics resources. A memory limit on the simulation excludes those costs.
- The Mac build targets the local machine. The exporter does not sign a release with a developer identity, notarise it or produce an installer. Review [Apple's bundle layout](https://developer.apple.com/documentation/bundleresources/placing-content-in-a-bundle) before preparing your own distribution. The drawing implementation uses [Core Graphics](https://developer.apple.com/documentation/coregraphics/cgcontext).
- Open projects you trust when building and running native executables. Use the browser editor for inspecting unfamiliar game logic. Keep the licence with the compiled game and any sources you distribute.
