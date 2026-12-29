# Build a game in Studio

The [project chooser](https://veyra-lang.github.io/engine/studio/start.html) has six recordings you can control. **Take control** keeps every input up to the point where you join. Use **Inspect my run** to open that exact attempt in the editor. Choose **Open in editor** for the initial project. An ordinary link to a template does not carry your recording.

This chapter covers the stage editor. Use [the 2D game editor](game-editor.md) for a board game, an arcade game or another Veyra program with its own controls and graphics. The [runtime API](game-runtime.md) also works without the editor.

Open [Orchard run](https://veyra-lang.github.io/engine/studio/index.html#orchard). Choose **Show a run** below the scene. The robot collects three lights and reaches the gate in 366 simulation ticks. The score is 500. You can take control at any point by moving.

## Give the first light a bonus with an agent

> In Orchard run, give only OBJ_first a 37-point bonus. Keep the three original pickups and the respawn penalty. Replay the original inputs and verify a score of 137 at tick 45 and 537 at the gate. Save the edited scene and its regression test.

## Change the first jump

1. Stop the run. Pick **Pip** in the scene tree. On a narrow display choose **Scene**, then tap Pip.
2. In **Inspect**, set **Jump** to 6. Press **Play**. Move right with D and hold Space near the first edge. On a touchscreen use the pad and **Jump** together.
3. Pause after your attempt. Move the timeline to just before the jump. Resume and try a different takeoff point. If an input changes after a rewind, the new branch replaces the later part of the recording.
4. To change the course, stop play. Select **Spring quay** and move it closer to the left bank. Its platform, checkpoint, light and spring move together. Undo restores the previous scene.
5. Under **Export**, choose **Play offline**. Open the downloaded `index.html` in another browser. The file includes the renderer and compiled WebAssembly. It does not need an editor or a server.

The recorded solution still works after a lighting, background or camera change. After a course or rule edit, reopen the template from the project menu to restore **Show a run**.

## Draw a route without writing code

Choose **Draw a level** in the project menu to paint a voxel map. The editor can test a route using the same movement and jump inputs as the player. Save the map before changing individual platforms in 3D. A test recording also works in the [timing study](playtesting.md).

## Start a level

The project name at the top opens the project menu. **New stage** starts with a player, floor and goal. **Signal crossing** has a lever that opens a gate across water. **Night ferry** uses a moving parent in a side view. Each example uses the same fixed-step controller.

| Control | Effect |
| --- | --- |
| Select and drag | In 3D, move along the ground plane. In 2D, move horizontally and vertically. |
| Shift and drag in 3D | Change elevation. You can type coordinates on any device. |
| Drag the background | Orbit a WebGL scene. The pan tool translates the camera. |
| F or double-click a name | Frame an object. Use the framing button to return to the whole level. |
| Wheel, pinch or zoom controls | Change the editor camera scale. **View width** changes the project setting. |
| Snap | Round movement to the nearest quarter metre. |
| A / D | Move left or right. Use W / S for depth in a 3D level. |
| Space | Jump. The default script shortens a jump when you let go. |
| P, R, Escape | Play or pause, restart, return to editing. |
| Ctrl or Command with D, Z, S | Duplicate, undo, save a scene. |
| F1 in code | Explain a keyword under the text cursor. |

## Keep two projects open

Open the project menu and choose **Save a copy**. Edit the new project. The original remains under **On this device**. A template gets a separate draft on its first edit. Loading a template from a guide leaves the saved project alone.

Local drafts use IndexedDB. A link containing `#draft/` identifies a project in that browser profile. Send a downloaded scene file to another person. If two tabs edit the same saved revision, Studio saves the later edit under a separate ID and shows a notice. A pending edit to `rules.vey` stays separate from the last working code until you apply or discard it.

Download a copy before clearing site data or working in a private window. If the browser runs out of storage, choose **Export** and **Working copy with draft** to preserve the scene and unfinished code together. Undo retains up to 90 revisions within a size limit. Opening another project starts a fresh undo history. Closing the tab ends a live recording.

## Reuse a group

Select a branch in the scene tree and choose **Components**. A [linked component](prefabs.md) lets you place copies of a hill, update every tree in the group and keep one special tree taller.

## Group objects

A node is one entry in the scene. Select a platform and add a light. Give the light the platform as its parent. Its coordinates become relative to the parent. Now change the platform's **Motion** axis to Y. Choose a range of 1 metre and a cycle of 4 seconds. The surface carries the player up and down and the light follows the platform.

Parent transforms are translations. A scene supports up to 512 nodes and 16 levels of parents. It needs one player. The floor's Y coordinate marks its top surface. Other objects use the centre of their base. **Add** places a new object close to the selection. **Keep group** saves a copy of the selected subtree and rules that refer only to this subtree. Open **Saved groups** to place another copy. Up to twenty groups fit in the list. Large groups can remain available only in the current tab.

## Try the same movement in two dimensions

Select **Spring quay**. Under **Motion**, set **Axis** to **Z**. Scroll to **Scene** and switch **View** to **2D**. The platform stays still. Change its colour, export the editable scene and open that file. Select the same platform. **Switch to 3D to edit** restores the original movement and keeps the new colour.

The XY projection retains depth coordinates, periods and keyframes in the project. During play the compiler omits motion along Z. If a curve uses X, Y and Z, the first two channels still run. Edit a path that includes depth in 3D so all its keys remain visible. Objects at different depths can overlap in a side view. Replay the route before publishing it.

The JavaScript helper returns a separate scene. The original stays editable.

```js
import { withStageView } from '@veyra-lang/engine/scene'

const side = withStageView(original, '2d')
const restored = withStageView(side, '3d')
```

A side view with retained depth motion has `projection: 'xy'` in the scene file. A file that declares itself flat without that flag still rejects Z animation.

## Give the player your own artwork

Stop play, select Pip and choose **Use PNG, GLB or glTF** in **Inspect**. Choose **Try an animated hero** to run with the harbour tern, or load your own sprite or model. The inspector lets you rotate or scale the artwork while keeping the same collision box. Use **Edit animation** to choose different clips for running and jumping. Open **Artwork** to place scenery or replace a file across all copies.

Choose **Export** and **Snapshot** to keep the current view as a PNG. **Editable scene**, **Play offline** and **Complete project** all carry the attached artwork. See [Use your own artwork](assets.md) for file preparation, supported model features, size limits and a Node example.

## Save the game's camera

1. Stop play and choose **Background and camera** in **Inspect**. Drag the background to orbit a 3D scene, or drag with the pan tool to shift the view. Adjust the zoom with a wheel, a pinch or the zoom buttons.
2. Choose **Use current view**. With **Fixed** tracking, the game keeps this centre during play. Check that the entire route fits. Choose **Follow** to move with the player using the saved angle and zoom.
3. For an exact view, enter the centre coordinates, yaw, pitch and zoom. Yaw and pitch are in degrees. The software 3D view keeps its fixed projection. The WebGL view uses your saved angles.
4. To explore the scene without changing the saved camera, pan or orbit again. **Restore view** returns to the saved composition. **Update from view** replaces it. **Default** removes the saved camera. The frame button beside the zoom controls temporarily shows the whole scene.
5. Play the course and try **Export** and **Play offline**. The saved shot is part of the scene and travels with the game. A narrow or very wide display can change which parts of the scene fit in the frame.

## Change the background

Under **Background**, choose the harbour or valley, a city skyline, a drafting table, a solid colour or transparency. The skyline is a painted panorama. Its crop follows the camera. The drafting table places a fine grid and construction drawings behind the level. These settings leave collision geometry and scoring intact.

Try **Linen**, **Lagoon** or **Violet**, then adjust individual colours. A custom swatch overrides the corresponding colour in the lighting theme. Choose **Use theme colours** to remove the overrides. For a sprite sheet or a composited image, set the background to **Transparent** and export a **Snapshot**. The checkerboard appears only in the editor. The saved PNG carries an alpha channel.

In `scene.json`, the optional `shot` object records `mode`, `x`, `y`, `z`, `yaw`, `pitch` and `zoom`. The optional `appearance` object selects a `backdrop` and can override `sky`, `horizon`, `sun`, `shade`, `surface` and `accent` with six-digit colours. Old scenes use their existing defaults.

## Draw a moving platform

1. Open **Orchard run**, select **Spring quay** in the scene tree and choose **Animate**. The pick list on the preview names the object you are editing. Select a different one there before making any changes.
2. Choose **Arc**. The first point stays attached to the group. The middle point raises it by 2.4 metres. Pick **Y** and drag the orange point down, either in the scene or on the graph. The readout shows the height and vertical speed at the selected time.
3. Scrub to the space between two points and choose **Add key**. Type an exact time and displacement. The times round to 1/120 of a second. Choose **Smooth** for a segment that comes to rest. **Hold** waits, then jumps to the new value.
4. Choose **Out and back** and press the preview play button. The path reverses at the far end. **Loop** jumps back to the beginning instead. Match the first and last positions to avoid that jump. **Once** stays at the end.
5. Choose **See Veyra** to inspect and save the generated [curves](motion.md). The path contains a separate function for each axis that moves. **Cancel** discards all the changes in the preview.
6. Apply the edit and play the game. The flag, light and spring travel with the group. Your character has to catch the moving deck. Use **Undo** to recover the original, static course.

The preview evaluates movement in a copy of the scene. Gameplay input, contact resolution, event rules and custom callbacks run when you play. A jump between two positions can carry a passenger through another object, so test fast movements in the game as well.

Each object can use a simple oscillation or an editable path. Applying a path replaces the oscillation. The first key is an offset of zero. Drag the object in the main scene to move the whole path. Paths accept up to 64 keys, 180 seconds per one-way trip and offsets of up to 160 metres per axis. The editor stores integer ticks and exports an ordinary Veyra module. The compiler counts each moving axis separately toward its 4,096-key budget.

## Make a rule without typing

Open **Rules**. Select **Light collected**, choose a specific light and set **Add points** to 50. Add the rule. The Veyra code below the controls shows the condition and the state change. Play that level and collect the light. The default script grants 100 points, so that light is now worth 150.

Rules can award points, open a numbered channel, launch a player, change running speed or gravity, and enable or disable selected colliders. A switch opens every door on its channel. Channels run from 0 to 15. Use a checkpoint to change the return position after a fall. Collected lights stay collected.

## Refer to one object in a rule

In Orchard run select **First light** and read **In code**. The field shows `OBJ_first`. In **Code**, replace the existing `onEvent` function with the one below. To pick an object without typing its ID, place the cursor in your code and choose **Insert object reference**.

```veyra game=orchard
fn onEvent(event: int, object: int) {
    if event == COLLECTED {
        score += 100
        if object == OBJ_first {
            score += 37
        }
    }
    if event == RESPAWNED {
        score = max(0, score - 10)
    }
}
```

In **Code**, keep `onStart` and `onStep`. Replace just `onEvent`. **Test edit** checks the rule before you apply it.

Apply the rule and move right. The first light grants 137 points. Stop, remove the decorative Apricot tree and try again. The bonus still works. The engine resolves the light by its saved ID each time it generates `level.vey`. Its current row can change when a parent moves in the tree. Renaming the visible label preserves the ID. A duplicate receives a new one.

Use `item[OBJ_first].x` to read the current position. Only referenced names generate integer constants. Reserve the prefix `OBJ_` for Studio. If a target is missing, the builder reports `G1001` with the source file, line and column. Inside Studio a failed deletion leaves the project and its history unchanged. To remove an object intentionally, first update the references in **Code** and apply that edit.

JavaScript callers can import `objectRef(id)` and `objectRefId(name)` from `@veyra-lang/engine/scene` or `@veyra-lang/engine/play`. These helpers convert the spelling. The project builder checks that the target exists. A dash becomes `_h` and an underscore becomes `__`. This keeps `wind-mill` and `wind_mill` distinct as `OBJ_wind_hmill` and `OBJ_wind__mill`.

## Change a running script

Open **Code**. The editor calls three functions in `rules.vey`.

| Function | Timing |
| --- | --- |
| `onStart()` | Once when the initial scene has been placed |
| `onStep()` | Every tick, after input and before collision resolution |
| `onEvent(event: int, object: int)` | Immediately after the matching visual rules |

Change `score += 100` to `score += 250`. Press **Apply** while paused. Previous points stay intact. The next light follows the new rule. A syntax error leaves the previous program active. A runtime fault in a replacement restores the last valid tick and switches back to the previous script when possible.

Live replacement requires compatible state. Changing a field type or shrinking a buffer can require stopping the run. Applying a script mid-run starts a new timeline at that moment. Restart from the beginning with the new rules before exporting a test.

**Ask an agent** prepares a request with the current script, recent events and the selected changes. Review it before copying. The editor sends no prompts. Paste a complete replacement into **Code**, apply it and play the result.

## Find the tick that changed the result

Click a marker on the timeline to return to a collision, jump or checkpoint. **Trace next tick** copies the current fixed-size state and runs the next input in two isolated debug instances. It never advances the live game. Plot `playerY` or `vy`. Select a different event, pin the comparison, then move to the end of the tick. See [Trace a running program](https://veyra-lang.github.io/veyra/guide/trace.html).

The controller advances at 120 ticks per second. It gives the player a short grace period after leaving a ledge and buffers a jump pressed shortly before landing. Static arrays hold transforms and contacts. The engine saves a checkpoint every 30 ticks and replays intervening inputs when you drag the timeline. The default history holds up to 3,600 recent ticks, subject to a 2 MiB checkpoint budget. A separate input ring retains 36,000 one-byte commands for a stage. The status shows memory for the recording separately from the module's allocated pages.

## Follow a moving wall

A wall can push a stationary player. A platform carries its rider across all three axes. For each tick the controller checks where the player started relative to each face, then uses the new face positions to bound movement. If two opposing faces leave less room than the player needs, one fall is recorded. When the checkpoint itself is blocked, the character waits until there is space. The input, moving surfaces and recovery repeat on replay.

These are axis-aligned collision shapes. A rotated prop still needs a suitable wall or floor collider. A path with a discontinuity can move across an entire stage in a tick. Test such paths with a [pinned recording](compare.md).

## Take a test home

Complete Orchard run. Use **Export** and choose **Make a regression test**. The file contains the controller, object placement, the exact rule functions, the compact sequence of inputs and assertions. You can reproduce the run in a terminal.

```sh
npx veyra test playthrough.vey --both
npx veyra build playthrough.vey --native -o verify-game
./verify-game
```

The native executable prints the score. The embedded test checks tick, score, lights, jumps, falls, win state and final coordinates. The command above checks the simulation without drawing a window. To play the level in a macOS window, follow [Ship a desktop game](desktop.md).

The **Recording** option writes the scene and input sequence to JSON. Import it from the project menu. The editor compares the final state to the recording. Only runs that started with the current script and fit the command buffer can be exported as a recording. The source test accepts up to 36,000 input ticks, including a different command every tick.

The generator preserves any existing declaration called `main`. In that case the opening comment of the exported file names a separate recording function. For example, use `npx veyra run playthrough.vey stageRecording` if that is the name shown. Pass the same name to `--entry` on a native build. The generated test calls the right function automatically. In JavaScript, `standaloneProgram(scene, inputs, state)` from `@veyra-lang/engine/scene` returns the complete text in `source` and the function name in `entry`.

## What comes in a project

| File | What to edit |
| --- | --- |
| `index.html` | Ready-to-play game. Open it directly. |
| `scene.json` | Nodes and settings. Open it in Studio. |
| `rules.vey` | Custom callbacks. The included Node build reads this file first. |
| `generated/stage.vey` | A readable copy of the controller compiled for this scene. |
| `generated/level.vey` | Node placement and rules generated from the scene. |
| `game.vey` and `game.wasm` | Complete simulation source and compiled browser module. |
| `inputs.mjs` and `player.mjs` | Input handling, the frame clock and the player interface. |
| `engine/` | Renderer, geometry, scene reader and source templates. |
| `assets/` | Original PNG and GLB files, named by ID. A replacement under the same ID and format updates every attached object. |
| `TASK.md` and `AGENTS.md` | A first exercise for this level and instructions for editing and checking the project. |
| `vendor/` | The Veyra compiler and a subset of the geometry and compression libraries for local builds. |
| `desktop/` | C11 simulation, verification driver, Mac player and baked geometry for the [desktop build](desktop.md). |
| `build.mjs` and `package.json` | From the exported folder, run `npm test`, `npm run preview` or `npm run build:desktop` before installing dependencies. |
| `replay.json` and `playthrough.vey` | Included for eligible recordings. |

### Check a change

Edit `rules.vey` or `scene.json` in the project folder. Add a Veyra test in `rules.vey`, then run `npm test`. This compiles and starts the current level and runs the tests in debug and optimized builds. If `replay.json` exists, the command feeds its inputs to the edited level and compares every recorded final value. A changed score or a different landing position appears in the failure report. Preserve the recording when investigating the difference.

Run `npm run preview` to produce `dist/index.html` with the original player and your new game. Open `dist/stage.json` in Studio to continue from the merged scene, artwork and rules. Use `npm run build:desktop` to update the C11 game and Metal geometry. These commands use the bundled compiler and work offline with Node.js 22.18 or newer.

For changes to the player code, run `npm install --ignore-scripts` followed by `npm run build`. The project resolves Veyra from `file:vendor/veyra`. The project includes Veyra and its rendering modules. A full web rebuild needs esbuild and compression helpers. The preview and simulation checks use the bundled files.

## Run Studio locally

In an engine checkout with Node.js 22.18 or newer, run the following commands. Open the local address printed by the last command.

```sh
npm ci
node web/studio/build.mjs
node --import ./tools/lib/studio-source.mjs packages/studio/cli.mjs --port 0
```

If the matching Studio, Veyra and engine packages are installed in your project, stop the server with Ctrl-C before building a saved scene.

```sh
npx veyra-studio
npx veyra-studio build scene.json -o game.html
```

The local server opens the project chooser and accepts no uploads. The build command writes a new file. Pick a different name if that output already exists.

On macOS, build a local application from the same checkout with `node --import ./tools/lib/studio-source.mjs packages/studio/cli.mjs app -o "Veyra Studio.app"`. Open it in Finder. Command-O opens a project, Command-S saves a copy and Command-B builds the active game. Use a new destination name.

## Try a network game

Choose **Network game** from the project chooser. In Lantern Circuit, use Space to switch rings and Shift to dash. **See a late move** compares a prediction with the state after a delayed input arrives. Try the counter-dash, then save the short recording. You can practise against the computer without a network.

## Export for another device

Open **Export → Choose platforms**. Select Web and your desktop target. Download the project, unzip it and run `npm run build:ports` followed by `npm run check:ports`. The [platform guide](ports.md) covers desktop tools, mobile projects, Steam staging and Unreal integration. Build outputs use the editable rules in the archive.

## Use the runtime alone

```js
import { Stage, sampleScene, controls } from '@veyra-lang/engine'

const game = new Stage(sampleScene('empty'))
for (let i = 0; i < 180 && !game.won; i++) {
  game.step(controls.right)
}

const replay = game.replay()
const verified = Stage.fromReplay(replay)
console.log(verified.won)
game.seek(40)
game.step(controls.right | controls.jump)
console.log(game.state.playerY)
verified.dispose()
game.dispose()
```

For a pursuit game, a board or another genre, see [Build a game from a Veyra program](game-runtime.md). For a minimal clock, use `TickLoop` with your own Veyra program. The program needs one function taking an integer input. This one makes each input worth two points.

```veyra
state points = 0

pub fn advance(input: int) {
    points += input * 2
}

test "three pickups" {
    repeat 3 {
        advance(1)
    }
    assert points == 6
}
```

In the following host code, `source` is the Veyra text above.

```js
import { TickLoop } from '@veyra-lang/engine/runtime'

const loop = new TickLoop(source, { init: null })
loop.advance(1 / 60, 1)
console.log(loop.vm.exports.points.value) // 4
loop.seek(1)
console.log(loop.vm.exports.points.value) // 2
loop.dispose()
```

## Choosing a tool

The shortest path here is from a recorded input to a source-level test. A single simulation drives the preview, exported game and headless test. In the browser, Veyra draws boards with Canvas 2D and stages through its WebGL 2 renderer. A software view covers a missing WebGL context. It has simpler lighting and no free orbit.

The editor focuses on small scenes, a kinematic character and axis-aligned contacts. Use the terrain adapter for a sculpted landscape and the engine's particle solver for deformable 2D structures. Studio's paths animate object positions. For a Mac with Metal, use [native stage export](desktop.md). The browser supports imported skeletal clips. Choose a [held pose](assets.md#choose-a-model-animation) before baking fixed native geometry.
