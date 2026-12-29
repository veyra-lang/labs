# Find the first change in a game

If a playtester scores 500 points on Monday and 950 on Tuesday, it is tempting to blame the final bonus. In this example the gate pays exactly the same amount in both versions. The first difference happens in less than half a second.

## Locate a score change with an agent

> In a copy of Orchard run, change each pickup reward from 100 to 250. Compare both games on the same inputs. Prove the first score difference occurs at tick 45 and the final scores are 500 and 950.

## Try it in Studio

1. Open a fresh [Orchard run](https://veyra-lang.github.io/engine/studio/index.html#orchard) and select **Code**.
2. Choose **Try 250 points**. Studio runs the same 366 input ticks with two rewards per light, 100 and 250. Your open script stays intact.
3. At tick 45 the first light pays out. Choose **Previous tick**. Both scores read 0. Choose **First change** to return to the pickup.
4. Move the slider to the end. Three pickups add an extra 450 points to the second run. Switch the selected field to **Height**. Both curves still match.
5. On the score chart choose **First change** and **Save test for this tick**. Keep the downloaded file. Its code contains the new rule. Its assertion expects the original score.

Run the test with the [command line](https://veyra-lang.github.io/veyra/guide/cli.html).

```sh
npx veyra test compare-45.vey --both
```

The test fails. Look for `score += 250`, restore the original 100 and run it again. A deliberate balance change might instead call for a new expected score. Keep the original assertion until the design decision is settled.

## Compare your own change

Play a level from the start. Pause and open **Code**. Choose **Pin run**. That keeps the starting scene and the input through the selected tick. Edit a reward or a movement rule. Choose **Compare runs** before applying it.

You can also stop play, move a platform and compare again. The earlier inputs run against the new geometry. A difference in vertical speed can precede a missed landing by dozens of ticks. Select that field to jump to its first change. To see the individual operations on the current stage, pause the run one step earlier and choose **Trace next tick**.

The pinned input stays in this tab. The comparison runs in a disposable worker, with a ten-second timeout. Each game starts from a fresh instance. Comparisons keep the selected observations in memory. Rendering time, audio and input sampling speed are outside the comparison.

## Use the same operation in a test

In a checkout with the workspace packages installed, save this example as `check.mjs`. Run `node check.mjs` from the same directory.

```js
import { compareRuns, comparisonState } from '@veyra-lang/engine/compare'
import { Stage } from '@veyra-lang/engine/runtime'
import { expandInputs } from '@veyra-lang/engine/scene'
import { sampleScene } from '@veyra-lang/engine/templates'

const original = sampleScene('orchard')
const edited = {
  ...original,
  script: original.script.replace('score += 100', 'score += 250'),
}
const inputs = expandInputs([
  [2, 89],
  [18, 100],
  [2, 177],
])
const result = compareRuns(
  inputs,
  () => new Stage(original),
  () => new Stage(edited),
  { fields: ['score', 'playerY', 'won'] },
)

if (result.first !== null) {
  console.log(result.first)
  console.log(comparisonState(result, 'before', result.first))
  console.log(comparisonState(result, 'after', result.first))
}
```

The factories return independent sessions. The function disposes both on success and on error. Tick zero is the initial state, before the first command. If one session stops early, its final values remain visible while the other one continues. `stopA` and `stopB` record when a session first declined a command.

For a custom simulation, implement `step(input)` and supply `observe(session)` in the options. Return a flat object of finite numbers and booleans. Return `false` from `step` when the command was not consumed. At most 64 fields and 36,000 input ticks fit the API. The comparison buffers use `(ticks + 1) × (16 × fields + 1)` bytes, with a 16 MiB ceiling. Each simulation, the input and the host have their own memory costs.

## Scope of the result

An identical score does not prove that the two games are equivalent. A change to an invisible timer may affect the next run. Pin inputs that also cover a loss, a restart and an attempt close to the winning boundary. The platform controller compares the selected state fields exactly. A downloadable comparison test checks the original observations against the edited implementation, including the bit patterns of floating-point positions and velocities.
