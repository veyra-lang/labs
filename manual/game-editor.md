# Make a 2D game in Studio

Open [Studio](https://veyra-lang.github.io/engine/studio/start.html#sparks). Pick **Five sparks**. The preview plays a recorded solution. Pause, drag the timeline to the left and choose **Take control**. Light two studs. Choose **Inspect my run**. Studio opens a copy of the game at the tick you selected, with your input history intact. Choose **Stop and edit** to start changing the board.

## Add a sixth light with an agent

> In Five sparks, add one stud at X 235, Y 305. Keep the original five studs and the existing hit radius. Record a win with six separate presses. Return the editable board and a test that replays those inputs.

## Place a sixth light

1. Open **Scene** on a phone. Choose **Stud 2** in the object list. Choose **Duplicate** in the inspector.
2. Drag the new stud below the others. If you have a keyboard, you can also type X 235 and Y 305 in **Inspect**.
3. Choose **Play**. The goal now reads 6. Light the six studs in any order. Space lights the selected stud and the arrow keys change the selection.
4. Save the finished run. Choose **Export** and **Complete project**. The downloaded folder contains the exact source, a playable page and your recorded commands.

To play the same project in a macOS window or embed it in a native program, follow [Ship a desktop game](desktop.md).

Each object is one row of `playObject`. Four layers draw the board, the sockets, the lights and the current selection. The Veyra code reads `playObjects` for the number of placements. You can move the pieces or change their number without editing a loop bound.

## Objects and layers

**Objects** are data available to your code. Select the list and drag a marker. When several graphics overlap, Studio looks for a placed object under the cursor first. An object can have a tag, a position, dimensions, a radius, an angle and a value. A game decides what they mean. Tidepost reads a reef's radius for collisions. A coloured circle painted over the water has no collision until a rule uses it.

**Layers** draw the objects. The first entry in the list is closest to the viewer. Choose **Backward** or **Forward** to change the order. Literal coordinates can be dragged. A coordinate such as `boatX` comes from a state variable. Moving the boat requires changing the variable or its initial placement. To link several drawings to a variable, put that name in each X or Y field.

Choose **Import PNG** to add a local sprite. Studio copies the image into the project. Set its dimensions and change its X and Y bindings. A boat graphic bound to `boatX` and `boatY` follows the same motion as the hull. The [drawing guide](game-drawing.md) lists the available effects, surface styles, coordinates and shape properties.

Use **Game** to edit the parameters, world dimensions, colour and tick rate. Parameters compile to constants in `bindings.vey`. To add or remove a parameter, edit the `parameters` array in the downloaded game JSON and reopen it. The game checks every numeric range before accepting the change.

## Compare two voyages

1. Open [Tidepost](https://veyra-lang.github.io/engine/studio/play.html#tidepost). Choose **Show a run**. The boat follows an existing input sequence. You can take over with the arrow keys, WASD, a held pointer or the on-screen controls.
2. After the boat rounds the first reef, pause. Choose **Pin run**. Stop the game and change **Cruise speed** under **Game**.
3. Choose **Compare**. On a phone, open **Code** and choose **Compare runs**. Pick the boat route in the field menu. Move the slider to compare the two boat positions at the same tick.
4. Select **Hull** or **Mail** in the list of observations. If the trajectories differ but these values still match, try a longer recording or move a reef into the original path.

A comparison input is independent of the display resolution. **Tall screens** can rotate a wide playfield by a quarter turn when the available area increases. The host converts touches and directions back to the original coordinates before recording them. Saved PNGs keep the project's dimensions and orientation.

## Design a light puzzle

Open [Prism Foundry](https://veyra-lang.github.io/engine/studio/play.html#prism). Rooms 1 through 9 are available under the project name. Move one mirror on the grid, then try the earlier inputs. Play the edited board yourself if the recording misses a receiver. The editor cannot guarantee that your new layout has a solution.

The project includes three source files. `glass.vey` computes paths and colour matches. `optics.vey` translates board positions into drawing data. `rules.vey` handles the controls and score. Rooms 8 and 9 add timed impulses. Change one delay at a time and send a pulse to see when it arrives.

## Connect a new action

Choose **Input**, then **Add an action**. Enter `brake`. Select its key control and press B. Look in the generated `bindings.vey` for `ACT_brake`. Add the following condition to a game that already declares the variable `velocity`. The snippet shows the action inside a complete, small program.

```veyra
const ACT_brake = 32

state velocity = 24.0

fn playHeld(command: int, action: int) -> bool =
    (command & action) != 0

pub fn advance(command: int) {
    if playHeld(command, ACT_brake) {
        velocity *= 0.75
    }
}

test "brake reduces speed by a quarter" {
    advance(ACT_brake)
    assert velocity == 18.0
}
```

In Studio the action constant and `playHeld` already exist. Copy just the condition into your update function and use its actual velocity variable. The generated bit depends on the action order. Reassigning a key leaves previous input words valid. Reordering the actions can change their meaning.

## Change rules with an assistant

Open **Code** and choose **AI task**. Describe a small change. Review the displayed text before copying it. The task includes object positions, parameters, the latest observed state, diagnostics and the current script. The other modules are named separately. Provide the relevant files yourself if the proposed change needs their internals.

Paste the result in `rules.vey`. **Test edit** assembles the current bindings and modules and runs reference tests and proposed tests in a worker. It also checks that the first frame can be read. **Compare runs** can reveal an untested change before you apply it. See [the comparison guide](compare.md) for what a match proves.

**Apply** accepts an edit while paused when the storage layouts are compatible. The new rules start a timeline at the current tick. Restart to record a complete replay with the updated script. If the browser can save local data it also remembers unapplied code, separately from the active game. Use **Discard changes** to remove a draft. If you have unfinished code, the download button offers **Working copy with draft**. Open the saved file on another device to recover the active project and the uncompiled text separately.

## Prepare a copy for another device

Choose **Export → Choose platforms**. Select Web or a desktop target. The downloaded project includes a compiler, the current game files and a build command. Follow [the export guide](ports.md) for Android, iOS, Steam staging or Unreal.

## Save a copy

| Choose | Result |
| --- | --- |
| Play offline | A single HTML file with the artwork, player and WebAssembly module. Open it without a server. |
| Complete project | A ZIP with source, bindings, renderer, tests, build instructions and the working page. A complete run adds a recording and replay test. |
| Editable project | The current game JSON. Use **Open file** to edit it on another device. |
| Snapshot | A PNG of the whole playfield with effects, without the editor grid, camera zoom or selection. |
| Veyra source | The combined bindings and game code. The optional host draws each frame. |
| WebAssembly | Compiled game logic. To host it yourself, see [the runtime API](game-runtime.md). |
| Recording | The project, commands through the selected tick and expected state. Import it from the project menu. |
| Save a regression test | A Veyra program that replays those commands and checks the final observations. |

The editor keeps up to 36,000 input words. That gives five minutes at 120 Hz. The rewind window can be shorter because snapshots have a separate memory budget. After the initial input rolls out of the ring, the export menu still offers the editable game. A new complete recording needs a restart.

Unzip a complete project and read `README.md`. With Node.js 22.18 or newer, `npm test` checks the current `rules.vey` and modules, then replays `recording.json` when present. `npm run preview` writes a new game to `dist/index.html` with the original player and an editable copy to `dist/game.json`. `npm run build:desktop` refreshes the C11 game. The included compiler lets you run all three commands offline before installing dependencies.

After editing the JavaScript player, run `npm install --ignore-scripts` and `npm run build` for a full web rebuild. The included `playthrough.vey` remains a snapshot of the original attempt. When your code defines `main`, the file starts with instructions for calling the separate recording function.
