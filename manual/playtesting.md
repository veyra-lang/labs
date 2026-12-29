# How much timing can a player miss?

Try **Timing** in the Studio scene editor or game editor. The first example needs no code. Open Orchard run, start Timing and select Jump. The centre of the table is the recorded jump. Each column moves the moment you press the button. Each row moves the moment you release it. Negative numbers mean earlier, positive numbers mean later.

Orchard runs at 120 steps per second. A shift of 15 steps is one eighth of a second. Choose a cell that moves both ends of the jump 45 steps earlier. The character falls. Moving the same jump 30 steps earlier still reaches the gate. Use the first difference button and advance the two previews together to see the landing change.

## Measure jump timing with an agent

> Replay Orchard run, shift the first jump and release 30 ticks earlier, then 45 ticks earlier. Compare each attempt with the original. Report the first changed observation and save one failing jump as a regression case.

## Test your own run

1. Play from the start. Pause at the end of the sequence you want to test, or finish the level.
2. Open **Timing**. It uses a pinned run first, then your recorded input. The supplied examples also have a built-in solution. The dialog identifies which recording is being tested.
3. Pick an action and a numbered press. The search samples the recording and suggests actions where the outcome, the chosen value or the finish time changes. You can inspect a press the search did not sample.
4. Choose how many steps separate adjacent cells. Larger gaps cover a wider interval. Set the gap to one to inspect adjacent frames.
5. Pick a cell and compare the two runs. Use the time slider to see the same step on both sides. Closing the study leaves the editor, recording and code as they were when you opened it.

A press starts at the first step where its button is down. Its release is the first step where the button is up. A press at step 90 and a release at 190 holds for 100 steps. If a button stays down at the end of a 366-step recording, the release boundary is 367.

The study changes just that action. Other buttons keep their original values. A pointer gesture keeps its recorded positions and speed. A shorter hold omits the end of the path. A longer hold waits at its final point. The pointer can still hover where a press used to be. A cell is unavailable when the hold would be empty, cross either end of the recording or merge with another press of the same button.

## Read the result

- **Won** and **Lost** come from the game rules.
- **Open** means the recording ran out before a terminal result. A game with no end condition stays open. Check a value such as falls, score or any declared game measurement.
- **Error** means the changed input caused the rules to stop. Other cells start from a clean checkpoint.
- The two previews share a clock. A run that finishes early holds its last frame while the other continues. Its saved recording stops at its real final step.

The first input difference tells you when the commands changed. The first observed difference tells you when that change affected a recorded value. A delay between the two can explain why a mistimed button looks harmless until a later collision.

## Keep a useful case

The selected variation can be saved in three forms.

| File | What it checks |
| --- | --- |
| Replay JSON | Reopen the project in Studio with the selected commands and their actual result. |
| Result test | Reproduce the selected result as a standalone Veyra test. A recorded failure can be a passing regression test when it reproduces exactly. |
| Goal test | Ask the modified input to preserve a win. If the original run was unfinished or lost, require the original value of the selected measurement instead. |

A goal test that fails can serve as the starting point for changing a jump, collision, cooldown or other rule. Run the downloaded file locally with `veyra test timing-goal.vey`. A result test describes what happened. A goal test describes what you want to keep.

## Use the engine directly

```js
import { Playtest } from '@veyra-lang/engine/playtest'
import { sampleScene } from '@veyra-lang/engine/templates'
import { expandInputs } from '@veyra-lang/engine/scene'

const project = sampleScene('orchard')
const commands = expandInputs([
  [2, 89],
  [18, 100],
  [2, 177],
])

const study = new Playtest(project, commands)
try {
  const { rows } = study.scan({ step: 6 })
  const best = rows.find(row => row.example)
  if (best) {
    const { action, index } = best.window
    const grid = study.grid(action, index, { step: 6 })
    console.log(grid.cells.map(cell => cell.outcome))

    const change = best.example
    const field = study.fields[0].id
    const diff = study.compare(change, { fields: [field] })
    console.log(diff.first, diff.before.state[field], diff.after.state[field])

    const { replay, test, goal } = study.capture(change, { field })
    // Save these values to files in the host of your choice.
  }
} finally {
  study.dispose()
}
```

Pass a validated scene or game project and its original integer commands. A scene uses five button bits. A game uses its declared action order and can include a signed pointer command. Pass `stage.loop.commands()` or `game.loop.commands()` while the loop is replayable. Start a new recording after changing active code or losing the beginning of a long recording.

Window indices begin at zero in the JavaScript API. Commands begin at step one. `study.window(action, index)` returns the original press and release boundaries. Both `pressBy` and `releaseBy` are offsets from those boundaries. `study.commands(change)` returns a copy. `study.views(change, tick)` returns detached snapshots of both scenes or frames for both games.

## Work and privacy limits

Studio computes the variations in an isolated browser worker. Closing the dialog or pressing Cancel stops that worker even during compilation. The engine API is synchronous. In an interactive host, call it in a worker and impose a host deadline too.

The recording limit is 36,000 steps. Each batch allows up to one million replayed steps, 15 seconds and 64 MiB of simulation checkpoint storage. The step budget includes restoring the partial interval after a checkpoint. A grid normally contains 49 cells and becomes smaller for long recordings. The search tries at most 72 perturbations. Comparison traces include at most 16 numeric or Boolean values. The engine and the browser also need space for the project, generated code and rendering.

This is sampled evidence for one recording. It cannot prove that every possible input works or that a game is easy for a new player. Studio performs the checks locally. A downloaded project or test can contain your own assets, code and input history. Review it before sharing.
