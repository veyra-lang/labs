# Run the compiled game

`game.c` and `game.h` contain the C11 simulation emitted by the compiler. `board.c` turns game data into a list of shapes, readouts and timestamped effects. `board.h` is the public interface for a renderer. The executable does not need JavaScript, WebAssembly or a Veyra installation.

Run `make` in this folder to build and check the recorded run, or `make play` to play on a Mac with developer tools installed. Neither step needs npm or network access. A recording that does not reach the saved observations exits with status 4.

To build the headless driver by hand, use a C11 compiler.

```sh
cc -std=c11 -O3 -ffp-contract=off game.c board.c replay.c -lm -o replay
./replay
```

A project starts on frame zero. A recording starts on the same initial frame, then the driver plays its commands. The resulting JSON lists the simulation tick, the outcome (0 running, 1 won, 2 lost), the counts of visible shapes and active effects, and the declared observations in project order.

## Build a stage

If this folder contains `scene.zlib`, the level includes 3D meshes. A Mac uses Metal for the shadow pass, water and game objects. Keep `scene.zlib` and `stage.metal` beside the executable built by Make. The portable simulation still runs from `game.c`, `board.c` and `replay.c` alone. Run `make check` for the simulation, `make game` to build the window and `make play` to open it. Use a Mac with Metal and the Apple command line developer tools.

A stage frame has `nodeCount` nodes in parent-first order. Each node contains a world position, an enabled flag and an active flag. The player position comes from the `playerX`, `playerY` and `playerZ` observations. The most recent 32 events carry an object index in `value`. A 2D board instead supplies `shapeCount` graphics and up to 128 live effects. Read the metadata once to map observation indices to labels and units.

## Draw a frame

1. Create a state with `vg_create()`. Keep a separate state per game. Check for a null result before proceeding.
2. Use `vg_command` to encode the action bits and optional pointer. The first declared action uses bit 0. Convert the pointer to normalised board coordinates with the origin at the top left.
3. Call `vg_step` once for each elapsed tick. The clock rate is in `vg_read(game)->hz`. Stop on a nonzero status. A failed operation requires a reset or a new instance.
4. Read `vg_read` again before drawing. The frame and its arrays belong to the game. A later update can overwrite them. Shape coordinates are in world units. The layer index selects the matching entry of `graphics` in the metadata. Dynamic positions, colours and sizes have already been evaluated. Each event supplies its age and seed.
5. Call `vg_reset` to restart or `vg_free` to release all memory owned by the instance.

`vg_metadata()` returns base64-encoded JSON containing the presentation data, action map and embedded PNG assets. Decoding it once is enough for the life of the program.

## Build the window on macOS

Install the Apple command line developer tools. Run `make game` in this directory. For a 2D board without mesh resources, the equivalent commands are below.

```sh
clang -std=c11 -O3 -ffp-contract=off -c game.c board.c
clang -std=c11 -O3 -ffp-contract=off -fobjc-arc drawing.m audio.m player.m game.o board.o -framework AppKit -framework CoreGraphics -framework CoreText -framework QuartzCore -framework ImageIO -framework AudioToolbox -o game
./game
```

Escape pauses. Option-R restarts. Drag the slider to rewind. Resume to follow the same inputs or use the controls to play a new branch. Command-S saves a compact `recording.json` for the currently open game in Studio. The player remembers the first 36,000 input words. To save a PNG use `./game --frame 0 first.png`. When you compiled a recording, run `./game --verify` to check every final observation against the expected result. The terminal program exits with a nonzero status if the outcome differs.

## Check a sound recording

If the project enables event sounds, the Mac window has a speaker button. The player starts Audio Queue Services on its first audible event. Pausing or dragging the timeline clears scheduled effects. Resuming follows the next tick. Headless checks and the portable C11 driver leave the device closed.

Use `./game --audio take.wav` with an embedded recording up to five minutes long. The player verifies the final simulation state and writes a new 24 kHz, stereo, signed 16-bit WAV file with a one-second tail. It leaves existing files intact. The optional `audio` metadata holds only the referenced mono clips, bindings and gain settings.

For a stage, optional `nodes[i].basis` metadata contains a column-major 3 × 3 matrix. Apply this to a part's animated local position before adding the world origin from the frame. Missing bases are identity. Use the inverse transpose for normals.

## Find an expensive tick

For a recording, `./game --profile > run.json` measures successive groups of inputs, reading frame data, and drawing one frame per group. It verifies the final state before emitting JSON. Load the file on the [profile page](https://veyra-lang.github.io/veyra/benchmarks/frames.html). This graph is local to your tab.

Run `./game --frames snapshots` to capture matching PNG images in a new directory. Filenames contain the ending tick of each sample. These screenshots are rendered separately and excluded from the profile timings.

Use `./game --capture take` to collect both timings and pictures. In the frame explorer click **Open JSON** and select all the files in the new folder together. Each PNG is checked against its entry in `run.json`. The app creates a new directory and leaves older captures unchanged.

For a 2D game, `make -B game CFLAGS="-O3 -DVG_DIRECT"` disables retained background and rock images. Check the `storage` field in a profile. Its simulation and board entries are C structure sizes. Its drawingCache entry counts retained pixels and shape records at the highest sampled point. None of these numbers is total process memory.

Keep LICENSE with redistributions. A release to other people may need platform signing, packaging and testing in addition to this local build.
