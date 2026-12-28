# Your Veyra game

Open `index.html` directly. Play with A and D or the arrow keys. Use W and S for depth in a 3D level. Press Space to jump. The touch controls work without a keyboard.

## Make your own version

Open [Studio](https://veyra-lang.github.io/veyra/studio/), choose **Open** and load `scene.json`. Drag a light across the stage. Choose **Play** to try the new route. Change **Rules** to add a reward. Download a new project to keep your changes.

If this folder contains `studio-project.json`, open it to keep editing linked components. It records the library, bindings and local edits at export. The playable game and command line builds use `scene.json` and `rules.vey`. Separate changes in those files do not update the linked project.

## Keep a reference to one object

A saved object ID becomes a name in `rules.vey`. For a light with the ID `first`, use `if object == OBJ_first { score += 37 }` inside the light collection event. Use `item[OBJ_first].x` to read its X position. Pick **Insert object reference** in the Code panel to insert the name. An underscore becomes `__` and a dash becomes `_h`. Reserve the prefix `OBJ_` for Studio.

Each build resolves the referenced IDs against the current scene. You can rename the visible label, move an object under a group or change its row. Deleting the referenced ID produces diagnostic `G1001`. Restore the object or edit the corresponding reference before building again.

## Change a motion path

Choose **Animate** in Studio. Pick the object in the scene, change a key on the graph and press **Apply**. The scene stores key times as integer ticks at 120 Hz. The authored path stays with its parent group. See [animation curves](https://veyra-lang.github.io/veyra/guide/motion.html) to use the generated curves in another program.

## Use your own artwork

Choose **Artwork** to manage local PNG or GLB files. Select an object and use **Apply to selection** to change its appearance while preserving its gameplay. **Replace** affects every instance of a file. Use **Export** and **Snapshot** to save the current view as a PNG. See [Use your own artwork](https://veyra-lang.github.io/veyra/guide/assets.html) for the formats and limits.

### Model clips

For an animated model, select **Edit animation** in the inspector. Use the default clip for ordinary motion. The player can switch clips while running and airborne. Clips use the game tick, so pausing and seeking also pause and seek the model. The HTML game keeps the original animation. Each self-contained text glTF becomes a GLB at import. The `assets` directory uses that packed file.

If the scene has a live model clip, **Complete project** includes the web game and `desktop/BUILD-NOTE.txt`. The Metal player needs a fixed model pose. To export that version, pause at the desired time and choose **Desktop project with fixed poses**. That download records the sampled pose for each animated node in `desktop/POSES.json` and leaves your Studio project unchanged. For a permanent pose, choose **Hold pose** in the inspector or disable animation on each model, then export again.

## Change the framing

In **Inspect**, open **Background and camera**. Choose a backdrop and palette. Pan and zoom, then click **Use current view**. A fixed camera keeps its centre. Follow mode tracks the player at the saved angle and zoom. These settings are stored in the optional `appearance` and `shot` fields of `scene.json`. To place the artwork over another image, choose a transparent backdrop and export a PNG with **Snapshot**.

## Run the C11 version

**Export** offers two source archives. **Desktop project** downloads `desktop.zip`. **Complete project** also includes the browser game, editable inputs, compiler bridge and rebuild commands. In either archive, enter the `desktop` directory and run the headless check with a C11 compiler and Make. No npm installation is needed for this step.

```sh
cd desktop
make check
```

With a recording, the driver plays every input, compares the final state and exits with an error on a mismatch. A project without a recording checks the starting frame. See `desktop/README.md` for direct compiler commands.

On a Mac with Metal and the Apple command line developer tools, run `make play` in the same folder. It builds and opens the game. Keep `scene.zlib` and `stage.metal` beside the executable. The Metal player uses the same fixed-step rules and baked scene geometry for side-view and 3D games. Lighting and rasterisation can differ between the native and browser renderers.

To check a recorded run without opening the game window, run the following in `desktop`.

```sh
make game
./game --verify
```

If geometry exceeds the native renderer's limits, Studio still exports a playable web game and the editable project. The reason is in `desktop/BUILD-NOTE.txt`. Reduce the geometry or texture budget and use the desktop rebuild below.

## Edit and rebuild offline

Use Node.js 22.18 or newer. Open a terminal in this folder, next to `package.json`. The archive contains the Veyra compiler and the geometry and compression code needed for these steps. No dependency installation or network connection is required.

```sh
npm test
npm run preview
# Desktop builds require fixed model poses.
npm run build:desktop
```

The preview compiles the current rules and merges the current layout and artwork. It reuses the player in the original `index.html`. Keep that file. Open `dist/index.html` to play the new game and `dist/stage.json` in Studio to edit it. The desktop command updates `desktop/game.c`, `desktop/game.h`, `desktop/board.c` and `desktop/scene.zlib` from the current inputs. Run `make -C desktop check` again, then `make -C desktop play` on macOS. Neither command changes the expected result in a recording.

If you change the player, input handling, renderer or page layout, rebuild those files too. The full build uses the local compiler in `vendor/veyra`. npm needs registry access or a populated cache for esbuild, Three.js and fflate.

```sh
npm install --ignore-scripts
npm run build
```

| File | Purpose |
| --- | --- |
| `scene.json` | Nodes, colours, camera, movement, event rules and the script saved in the editor |
| `rules.vey` | The game script. The Node build uses this text in preference to the copy in the scene. The merged scene is saved to `dist/stage.json` for Studio. |
| `engine/scene.mjs` | Project validation and translation from nodes to Veyra declarations |
| `engine/gen/source.mjs` | Runtime copy of the fixed-step controller and the default rules |
| `generated/stage.vey` and `generated/level.vey` | Readable copies of the precise controller and generated scene used at export |
| `game.vey` | A single Veyra file for the command line. Its entry point sets up the scene. |
| `game.wasm` | The same simulation in the browser, with a work budget on each call |
| `player.mjs` and `inputs.mjs` | Keyboard and touch handling, score display and clock |
| `engine/view.mjs`, `engine/render2.mjs`, `engine/render3.mjs` and `engine/art.mjs` | Drawing and visual assets |
| `assets/` | Optional loose copies of the embedded artwork. Keep each ID and extension when replacing a file. The Node build falls back to the embedded copy if you remove a loose file. |
| `TASK.md` and `AGENTS.md` | A first task based on this export and editing instructions for a coding assistant. |
| `desktop/` | C11 simulation, headless verifier, Metal resources, macOS player and Makefile |
| `engine/stage.mjs`, `engine/bridge.mjs`, `engine/mesh/` | Rebuild the desktop bindings, geometry and textures |
| `vendor/veyra/` and `vendor/platform.mjs` | Local compiler sources and the subset of Three.js and fflate needed for offline checks and desktop builds. See `CREDITS.txt` and `vendor/veyra/LICENSE`. |
| `build.mjs` and `build-support.mjs` | Local compilation, verification, web bundling and desktop source generation |

Change `score += 100` in `rules.vey` and rebuild. The next light will use the new reward. The frame rate can vary, but each simulation step still advances by 1/120 of a second.

## Test the current project

Run `npm test` to check the current `scene.json`, `rules.vey` and local artwork. It runs any tests in the current program twice, in debug and optimized builds. If a recording exists, it uses those commands on the edited scene and reports final values that have changed. A new reward can intentionally break a previous score expectation. Keep the original recording until you have checked the difference. You can play the merged `dist/stage.json` in Studio and export a new recording.

## Bring a recording back from the Mac

A recorded project includes both `replay.json`, with the complete original scene, and `recording.json`, with the button sequence and expected final values only. Keep the two original files as references. Press Command-S in the Mac game and save a new run under a different name such as `returned.json`.

In Studio, first open the matching scene. If you rebuilt it, use `dist/stage.json`. Then use the project menu and **Open a file** to choose `returned.json`. A compact recording starts at tick zero on the scene that is already open. It preserves the scene and unapplied code, and uses the applied rules. Let the recording run without touching the controls. Studio checks the final values when the last input is played. Moving during playback takes control and starts a different branch.

The full project uses `replay.json` by default if present. To choose another recording for one check or rebuild, run these commands from the project root.

```sh
npm test -- --recording returned.json
npm run build:desktop -- --recording returned.json
make -C desktop check
```

With the matching `@veyra-lang/studio@__VERSION__` command line package installed, you can also turn either recording format into a new source folder. Choose output paths that do not already exist. The first command uses the recorded scene. The second pairs a separate recording with the current web build.

```sh
veyra-studio build replay.json --source -o from-replay
veyra-studio build dist/stage.json --recording returned.json --source -o from-return
```

## A test from a playthrough

When a recording starts with the current script, Studio can include `replay.json` and `playthrough.vey`. Import the JSON in Studio to inspect your inputs. Run the Veyra test to reproduce the score, collectibles, jumps, falls, win state and final position.

```sh
node vendor/veyra/src/cli.mjs test playthrough.vey --both
node vendor/veyra/src/cli.mjs build playthrough.vey --native -o check-game
./check-game
```

The native executable plays back the inputs and prints the final score. It uses no browser or renderer. If your rules already define `main`, read the first comment in `playthrough.vey`. Supply the generated function with `--entry` as shown there. The embedded test always calls that function directly.
