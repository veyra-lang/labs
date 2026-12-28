# Run your game

Open `index.html` directly. Your computer can be offline. The file contains the compiled simulation, drawing code and local artwork.

Open `game.json` from the **Project** menu in Veyra Studio to continue in the visual editor. The original game stays playable while you work.

## Edit the source

Use Node.js 22.18 or newer. Open a terminal beside `package.json`. These commands work offline before installing dependencies.

```sh
npm test
npm run preview
npm run build:desktop
```

The preview compiles your current rules, modules, artwork and settings. It reuses the player in the original `index.html`. Keep that file. To include edits to the player, renderer or controls, rebuild the entire web page. The full build uses the local Veyra __VERSION__ compiler in `vendor/veyra`. npm needs registry access or a populated cache for esbuild, Three.js and fflate.

```sh
npm install --ignore-scripts
npm run build
```

Open `dist/index.html` to play the new build. Import `dist/game.json` to bring those changes back into Studio. The build reads the current versions of the following files.

| File | Purpose |
| --- | --- |
| `game.json` | Coordinate system, object layout, parameter values, controls, drawing order and event styles |
| `rules.vey` | The two entry points that start the game and advance one tick |
| `modules/` | Extra source files, if present. Listed in order in game.json |
| `assets/` | Editable PNG sprites, if present. Keep the asset IDs in the filenames |
| `device.mjs`, `player.mjs` and `player.html` | Browser controls, frame clock and page layout |
| `engine/` | The exact runtime and drawing modules from this edition of Studio |
| `vendor/veyra/` and `vendor/platform.mjs` | Local compiler sources and a subset of Three.js and fflate for offline use. See `CREDITS.txt` and `vendor/veyra/LICENSE`. |

The build replaces the embedded script, modules and sprite data in game.json with the editable files above. `bindings.vey` is a snapshot of the generated constants and helpers. Edit the parameters or controls in game.json to change them.

### Refer to a placed object

The ID of a placed object determines a stable name in `rules.vey`. If its ID is `lamp2`, read `playObject[OBJ_lamp2].x` to get its X position. Escape underscores by doubling them, so `lamp_2` becomes `OBJ_lamp__2`. Each build generates a constant for every name in use. The number can change when you move a row. Keep the prefix `OBJ_` available for the builder.

## Understand a failing test

The original `reference.vey` provides the public interface and reference tests. Each time you run `npm test`, the project assembles the current bindings and sources. It checks both the earlier assertions and your new ones, then starts the current game. When `recording.json` exists it also applies the recorded commands and checks the final state. A deliberate gameplay change can affect that result.

An eligible recording also includes `playthrough.vey`. This self-contained snapshot reproduces the original attempt on another machine.

```sh
node vendor/veyra/src/cli.mjs test playthrough.vey --both
node vendor/veyra/src/cli.mjs build playthrough.vey --native -o attempt
./attempt
```

The executable runs the simulation without drawing a window. If your project already defines `main`, the first comment in `playthrough.vey` specifies the generated recording function. Use that name with `--entry` for the native command. The source test calls the generated function directly.

To compare a fresh recording from a Mac without replacing `recording.json`, save the new one as `returned.json`. From the project root, run the following.

```sh
npm test -- --recording returned.json
npm run build:desktop -- --recording returned.json
make -C desktop check
```

## Build a desktop game

The `desktop` folder contains the compiled C11 sources. Run `make` there to check the original inputs, or `make play` to open the game on macOS. These commands work offline with a C compiler and Make. After editing the Veyra rules, run `npm run build:desktop` from the project root before repeating this check.

If you have [Veyra Studio](https://veyra-lang.github.io/veyra/install/) installed, build the latest board in a macOS window with the Apple command line developer tools. To check a recorded run, add the second command and verify the result.

```sh
npx veyra-studio build dist/game.json --native -o Game.app
npx veyra-studio build dist/game.json --recording recording.json --native -o Run.app
./Run.app/Contents/MacOS/Game --verify
```

For a portable C11 frame interface, use `npx veyra-studio build dist/game.json --source -o sources`. The [desktop guide](https://veyra-lang.github.io/veyra/guide/desktop.html) walks through an exported project. See [the game runtime guide](https://veyra-lang.github.io/veyra/guide/game-runtime.html) for the input format and storage limits.
