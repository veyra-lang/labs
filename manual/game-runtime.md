# Build a game from a Veyra program

The `Game` runtime advances a Veyra program one recorded input at a time. The program can describe a boat, a board, a machine or any other fixed-size simulation. A project describes its controls, score readouts, objects, drawing layers and effects. The renderer gets a frame of numbers and shapes. It needs no knowledge of the rules.

## Replay a course without a browser with an agent

> Run Tidepost with its built-in inputs. Save the replay and its Veyra test. Move reef1 to (280, 90), replay the same commands and report the first tick where position, hull or mail changes. Keep both versions.

## Try a complete game

The Tidepost boat carries letters between reefs. Steer with WASD, arrows or by holding a point on the water. Use Space to boost through red patrols. Each letter shortens the cooldown. Every fourth letter repairs one point of hull damage. Reach the mail target and stay afloat until the countdown ends.

```js
import { writeFile } from 'node:fs/promises'
import { Game, arenaProject, arenaRun } from '@veyra-lang/engine/play'

const game = new Game(arenaProject())
for (const command of arenaRun()) {
  if (!game.step(command)) break
}
console.log(game.state.won, game.tick, game.state.mail)
await writeFile('run.json', JSON.stringify(game.replay()))
await writeFile('run.vey', game.testSource())
game.dispose()
```

The example supplies ordinary pointer and boost inputs for one minute. Its unchanged course finishes on tick 7,200. The JSON recording includes the editable project, commands and final observations. The Veyra file contains the simulation, a function that replays those inputs, and assertions. Run `npx veyra test run.vey --both` to check the recording in two builds.

Try moving a reef in the same project. Its position changes both the visible obstacle and the area the boat must avoid. Compare two routes by feeding each version the same commands.

```js
import { Game, arenaProject, arenaRun } from '@veyra-lang/engine/play'
import { compareRuns } from '@veyra-lang/engine/compare'

const original = arenaProject()
const edited = arenaProject()
const reef = edited.objects.find(o => o.id === 'reef1')
reef.x = 280
reef.y = 90

const diff = compareRuns(
  arenaRun(),
  () => new Game(original),
  () => new Game(edited),
  { fields: ['boatX', 'boatY', 'hearts', 'mail'] },
)
console.log(
  diff.first,
  diff.tracks.map(t => [t.key, t.first]),
)
```

A comparison samples only the requested values. A difference in a field that the project does not expose can remain invisible.

## Start with one action

This small game asks for three separate presses. Holding the button counts once. The JavaScript sets up the document and supplies input. The Veyra functions decide when a press counts and when the game ends.

```js
import { Game, encodeInput, readGame } from '@veyra-lang/engine/play'

const project = readGame({
  format: 'veyra.game.1',
  name: 'Third bell',
  width: 320,
  height: 180,
  hz: 60,
  actions: [{ id: 'ring', label: 'Ring', keys: ['Space'] }],
  values: [{ id: 'bells', label: 'Bells' }],
  outcome: { read: 'finished' },
  graphics: [
    {
      id: 'clapper',
      kind: 'disc',
      x: { read: 'bells', scale: 72, offset: 48 },
      y: 90,
      radius: 21,
      color: '#ffc34a',
    },
  ],
  events: [{ id: 'strike', effect: 'ring', color: '#ffdd60' }],
  source: `
state bells = 0
state held = false
state finished = false

fn start() {
    bells = 0
    held = false
    finished = false
}

fn advance(command: int) {
    let ringing = playHeld(command, ACT_ring)
    if ringing && !held {
        bells += 1
        playEmit(EVT_strike, 48.0 + real(bells) * 72.0, 90.0)
    }
    held = ringing
    finished = bells == 3
}
`,
})

const game = new Game(project)
const press = encodeInput(project, { actions: ['ring'] })
for (const command of [press, press, 0, press, 0, press]) game.step(command)
console.log(game.result, game.frame().graphics[0].x) // won 264
game.seek(3)
game.step(0) // Branch here, before the second press.
console.log(game.state.bells, game.loop.latest) // 1 4
game.dispose()
```

Call `readGame` on a plain object or a JSON string. It returns fresh data with defaults. The game validates the source and checks that bindings exist. A failed edit leaves the previous game intact. Keep the validated project and VM together when drawing.

## Connect an existing game

Put the original Veyra files in `modules`, each with a distinct `name` ending in `.vey` and a `source` string. Add the controls and presentation in a short adapter. The following adapter assumes an existing kernel with `init()`, `rotate()` and `step(dt: real)`.

```js
const adapter = {
  modules: [{ name: 'machine.vey', source: originalText }],
  actions: [{ id: 'turn', label: 'Turn', keys: ['Space'] }],
  entry: { start: 'beginMachine', advance: 'driveMachine' },
  source: `
state wasTurning = false

fn beginMachine() {
    init()
    wasTurning = false
}

fn driveMachine(command: int) {
    let down = playHeld(command, ACT_turn)
    if down && !wasTurning { rotate() }
    wasTurning = down
    step(PLAY_DT)
}
`,
}
```

Without `entry`, use `fn start()` and `fn advance(command: int)`. The engine generates `bindings.vey`, then includes the modules and `rules.vey`. The two entries can call any kernel function in those files. The engine reserves the names `bindings.vey`, `rules.vey` and `recording.vey` for generated or editable content. The [Glass puzzle](https://veyra-lang.github.io/engine/studio/play.html#prism) is an example of a board whose ray simulation can be reused through an adapter.

## Choose the data

| Project property | Meaning |
| --- | --- |
| `name`, `goal`, `instructions` | Plain labels. Use a single caption for each field. Existing saved labels retain their stored data. |
| `width`, `height`, `hz` | World dimensions and simulation steps per second. The upper left is (0, 0). X increases to the right and Y downwards. |
| `parameters` | Each `id` becomes a Veyra constant. Supply `type` as `int` or `real`, `min`, `max`, `value` and an optional `step`. Restart after a parameter edit. |
| `objects` | Placements with an ID, X and Y. Each generates one row of `playObject`. Use a numeric tag to give objects a role in your program. |
| `portrait` | Use `fit` to keep the original orientation. Set `rotate` to allow a quarter turn on tall screens when it makes the playable field larger. Recorded coordinates remain in the original world. |
| `grid` | Optional snapping spacing `size` and origin `x` and `y` in world units for editing object placement. |
| `actions` | A stable ID, keyboard codes and an optional `touch` placement. Choose `left`, `right`, `up`, `down`, `button` or `none`. |
| `values` | Each `read` names a global state, defaulting to the ID. `digits` and `unit` control display. A hidden value remains available in comparisons and tests. |
| `outcome` | Name an integer or boolean state in `read`. Values `win` and `lose` default to 1 and 2. Omit the outcome for an open-ended project. |
| `graphics`, `assets` | Shapes in drawing order and optional embedded [PNG sprites](assets.md). |
| `events` | Named effects with colour, duration in seconds and particle count. |
| `background`, `surface` | A six-digit colour and the surface `plain`, `paper`, `slate` or `water`. |

IDs used in the document start with an ASCII letter or underscore, followed by letters, digits or underscores. IDs are unique inside each list. Use distinct names for generated constants and your own declarations. The observable state always contains `tick`, `won` and `lost`. Additional IDs name numeric values, including boolean states read as 0 or 1. Add `hidden: true`, `axis: 'x'` and `trace: 'boat'` to a coordinate and pair it with the corresponding Y coordinate for trajectory comparisons.

A placed object stores `tag` as an integer and `x`, `y`, `width`, `height`, `radius`, `angle`, `value` as real numbers. Read rows from zero up to `playObjects` exclusive. Width and height default to one. The other optional numbers default to zero. Positions can be edited without changing source. The program decides what an object does.

## Follow a specific object

In Five sparks, select **Stud 2**. The **In code** field shows `OBJ_lamp2`. Open **Code** and replace `pointAt(0)` in `start` with `pointAt(OBJ_lamp2)`. Use **Insert object reference** to pick the object by its visible label. Play the game and check the initial ring. Delete Stud 1 and run again. The ring still surrounds Stud 2.

You can also read a property such as `playObject[OBJ_lamp2].x` in a module or in `rules.vey`. Studio generates integer constants in `bindings.vey` for the names in use. Reordering objects or changing their labels keeps these references valid. Changing an ID means changing the code that uses it. A missing target gives error `G1001` at the original reference in both the editor and an offline project build.

Reserve the prefix `OBJ_` for these constants. For a tool generating rules, import `objectRef` and `objectRefId` from `@veyra-lang/engine/play`. The ID `post_2` maps to `OBJ_post__2`. An underscore becomes `__`. The [scene editor](studio.md) uses the same helpers and also permits a dash encoded as `_h`. The returned name identifies the object across builds. Its numeric row is valid for one build.

## Read the controls

The generated constants are `PLAY_WIDTH`, `PLAY_HEIGHT`, `PLAY_HZ` and `PLAY_DT`. The state `playTick` starts at zero and advances before each call. Every action makes a mask named `ACT_` followed by its exact ID. `playHeld(command, ACT_turn)` checks the current input. Store the previous value if your action should fire once per press.

```js
const command = encodeInput(project, {
  actions: ['dash'],
  pointer: { x: 0.75, y: 0.5, down: true },
})
```

Give the pointer normalized coordinates in the closed interval 0 to 1. In Veyra, `playPointer(command)` tests for a position and `playDown(command)` tests for contact. Read the world location with `playX(command)` and `playY(command)`. A button press can accompany the pointer.

The recording stores one signed 32-bit integer per step. Bits 0 to 9 hold the actions in declaration order. Bits 10 and 11 mark pointer presence and contact. Bits 12 to 21 hold X and bits 22 to 31 hold Y, each quantized to 0 through 1023. Reordering actions changes the meaning of recorded commands. Keep their order when testing a revision.

## Draw without coupling rules to graphics

The `graphics` list supports `disc`, `rect`, `kite`, `ring`, `line`, `sprite`, `text`, `polygon` and `path`. Use world units and angles in radians, with zero pointing right. Shapes are centred at `x`, `y`. A line connects that point to `x2`, `y2`. A path has 3 to 64 pairs of coordinates between −1 and 1, scaled by half its width and height.

A numeric property can be a literal number, a parameter or state name, a lane such as `patrol.x`, or a binding with `read`, `scale` and `offset`. A field repeats the layer for each row, optionally capped by `limit`. Parallel lanes must have equal capacity. An `active` value of zero skips a shape. Use `when: { read: 'playObject.tag', equals: 1 }` to draw a particular tag. The `playObject` field includes only placed rows, each marked with its source ID as `object` on the output shape.

Use `color` and an optional `palette` indexed by `tint`. Choose `flat`, `glass`, `enamel`, `metal`, `stone` or `glow` for the finish. Text can include `{value}`. A PNG asset ID can supply the image of a shape. A call such as `playEmit(EVT_hit, x, y, 1.0, vx, vy)` stores a timestamped effect. The final three arguments are optional. Effects are `burst`, `ring`, `spark`, `trail`, `pulse` and `label`. The last 128 events remain in simulation memory. The frame includes only effects still within their duration.

For an offline host, compile `gameSources(project)` with metadata, a 1 MiB memory limit and fuel enabled. Instantiate it, set `vm.exports.$fuel.value = 300000` before each call and call `playReset` once. Call `playStep(command)` at the project's tick rate and pass `readFrame(project, vm)` to the painter. Start from a fresh instance when restarting an imported kernel that relies on initial global values.

## Rewind, replace and verify

- `game.seek(tick)` moves inside the range from `game.loop.earliest` to `game.loop.latest`. Seeking preserves later input. The first new step after a seek discards that future and starts a branch.
- `game.replace(source)` changes the editable rules and keeps compatible state. This begins a new history at the current tick. `game.undoScript()` switches back to the preceding version if it remains available. A failed call restores the last valid tick if the state still fits the old layout. After an existing buffer grows, undo or a failed step returns the entire game to the tick where the edit was applied. `game.loop.undoInfo` describes this in advance. `game.loop.lastRollback` records what happened. Check `game.tick` before drawing the next frame. The Studio editors keep the failing text in Code as an editable draft. Use `game.reset()` to make a recording that starts with the new rules. See [live changes](studio.md#change-a-running-script) for a runnable example.
- `game.replay()` includes the project, compressed inputs and final observed state. `Game.fromReplay(record)` checks the result on a fresh instance. `expandCommands(record.commands)` returns a new signed integer array. `gameTestSource(project, inputs, state)` generates a standalone test against your saved expectations.
- `game.project`, `game.state` and `game.frame()` return copies for editing, comparison and rendering. Treat `game.vm` and `game.loop` as live internals. External writes can invalidate a recording.

To run an exported simulation by name, call `gameTestProgram(project, inputs, state)` from `@veyra-lang/engine/play`. It returns `{ source, entry }`. The generated function resets the game, applies the inputs and returns the final tick. When your own code uses `main`, the generator picks a separate function name for the replay and leaves your declaration intact. Use the actual `entry` in the host or follow the first comment in `playthrough.vey`.

## Limits

| Resource | Limit |
| --- | --- |
| Dimensions and rate | 1 to 8,192 per axis, 1 to 240 ticks per second |
| User code | 16 modules plus editable rules, 196,608 characters combined |
| Parameters, objects and actions | 64, 128 and 10 respectively |
| Numeric observations and event types | 60 observations and 64 event types |
| Graphics | 128 layers, up to 8,192 candidate shapes and 1,024 sprite instances |
| Game memory | Fixed capacities, at most 1 MiB of simulation storage, 300,000 units of execution fuel per call |
| Default rewind | Up to 60 seconds, limited by a 6 MiB checkpoint budget |
| Recording | Up to 36,000 input steps, or five minutes at 120 Hz |

A recording that has overwritten its first input cannot be recovered by seeking back. Reset to begin a complete one. For long simulations, store representative runs before reaching the limit. Test the target platform separately if the program depends on floating-point math supplied by the host.
