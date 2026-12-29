# Veyra Studio

Create a game, change a rule during play and export the same recording for a browser, a desktop player or a phone. [Choose a platform](ports/README.md) or [connect an agent](https://veyra-lang.github.io/engine/guide/agents.html).

[Play Lantern Circuit](https://veyra-lang.github.io/engine/studio/rollback.html) to see how late input changes the score of a multiplayer game. Choose **Network game** in the project chooser, or use **File** and **Network game** in the Mac app. The computer can race you offline. See [the Studio guide](https://veyra-lang.github.io/engine/guide/studio.html#try-a-network-game) to replay a real match or try your own rules.

Start [in your browser](https://veyra-lang.github.io/engine/studio/start.html) or install [Studio with the matching engine and compiler](https://veyra-lang.github.io/veyra/install/#studio). Run this command in the project where you installed the packages.

```sh
npx veyra-studio
```

Open the printed loopback address. Try a recorded game, choose **Take control**, then **Inspect my run**. Use **Open in editor** to start with the original project. **Play** runs the current level. **Show a run** plays a recorded solution for an unchanged template. Move to take over, pause the run, then drag the timeline to try a different path. In **Export**, choose **Make a regression test** for a replayable Veyra file.

On a Mac with the Apple command line developer tools, build the [standalone editor](https://veyra-lang.github.io/engine/guide/studio.html#run-studio-locally).

```sh
npx veyra-studio app -o "Veyra Studio.app"
```

Open the editor in Finder. Use Command-O to load a project, Command-S to save a copy and Command-B to build your own game. No Node.js process runs while you are editing. Command-B signs the finished app locally. Select **Universal app** in the save panel to build for Apple silicon and Intel together. Each new export defaults to this Mac.

A project is a JSON file with the level, artwork and Veyra script. Choose **Export**, then **Editable scene** for a stage or **Editable project** for a board. Build a copy from a terminal with Node.js 22.18 or newer.

```sh
npx veyra-studio build scene.json -o game.html
npx veyra-studio build game.json -o board.html
```

Build a standalone window on macOS with the Apple command line developer tools. A stage uses Metal. A 2D board uses Quartz. To use your own renderer, export portable C11 sources. Studio can also turn a recorded browser session into a deterministic command-line test.

```sh
npx veyra-studio build game.json --native -o Game.app
npx veyra-studio build scene.json --native -o Orchard.app
npx veyra-studio build play.json --source -o sources
```

### Build a universal Mac app

On a Mac with Apple’s developer tools, add `--universal` to build both architectures with a macOS 13 deployment target. The following commands use an installed Studio package and a saved recording.

```sh
npm exec --offline -- veyra-studio app --universal -o "Universal Studio.app"
npm exec --offline -- veyra-studio build play.json --native --universal -o "Universal Game.app"
lipo -archs "Universal Game.app/Contents/MacOS/Game"
codesign --verify --strict --all-architectures "Universal Game.app"
```

Expect `arm64` and `x86_64`. The build signs and checks the full app after adding icons, artwork and shaders. For a native game with the compiler’s usual architecture, use `--native --sign-local`. The editor and the platform exporter already apply local signatures. Public distribution needs a separate signing and notarization process.

To build from a new project archive, run `node ports/cli.mjs build . --target macos --universal --out release-mac` from the extracted folder. The output is `release-mac/macos/Game.app`. Other platforms keep their own targets.

### Check a recording

A saved run can be verified without a window. With `--profile`, the same executable records timing data for the [interactive frame explorer](https://veyra-lang.github.io/veyra/benchmarks/frames.html).

```sh
npx veyra-studio build play.json --native -o Take.app
./Take.app/Contents/MacOS/Game --verify
./Take.app/Contents/MacOS/Game --profile > run.json
./Take.app/Contents/MacOS/Game --capture take
```

See the [desktop guide](https://veyra-lang.github.io/engine/guide/desktop.html) for the frame format, replay checks and platform limits.

The CLI refuses to overwrite an existing game. The local server binds to 127.0.0.1 and only serves the editor. It has no upload or filesystem route. Choose `--port 0` for a free port. See the [editor guide](https://veyra-lang.github.io/engine/guide/studio.html) for the controls, file formats and limits.

## Open the same program in Godot

With Godot 4.8 and a C11 compiler available, build a new project from a function, a board or a recorded stage. Use the full path to your editor if its command is not `godot`.

```sh
npx veyra-studio build traffic.vey --godot godot --class Traffic -o meter
npx veyra-studio build play.json --godot godot -o game
```

Open the new `project.godot`. A function project includes a graph and argument inputs. A recording carries its controls, game state and replay test. Use its replay test to check the original inputs against the recorded final state.
