# Build a paper bridge

[Paper Bridge](https://veyra-lang.github.io/veyra/games/paper-bridge/) gives you a little mail train, a river and a limited supply of paper. Your job ends when the last wheel reaches the far bank. The five crossings use the same particle solver. The materials and failure limits are fictional.

## Find the first tear

1. At Mill Brook, press **Run train** before placing any supports. Let the train fall.
2. Select **Bend**. The centre of the track has dropped 0.12 game units at tick 19. The dashed line in the magnifier shows the original height.
3. Select **Tear**. The first rail breaks at tick 135. You can drag the timeline to watch the lead wheel load the joint. The blue curve shows sag. The gold curve follows the highest fraction of a breaking limit.
4. Choose **Build** and **Fold**. Tap F and then B. Connect F to C and F to D in the same way. Dragging between two points also works.
5. Press **Run train**. On this design all wheels reach the station at tick 483. Press **Next** to try suspending a track over the water.

A folded beam costs two sheets and resists both pushing and pulling. A one-sheet ribbon can carry tension. It goes slack when its endpoints move closer together. Try three ribbons below the first bridge and watch what happens when the train arrives.

Square points are fixed. Round points move with the structure. Strips connect at shared endpoints. Two strips crossing in the drawing can move independently. Tap a strip to recover the paper. **Undo** restores the previous edit. **Hints** suggests one possible connection at a time. At Gull Sound the suggested design uses six ribbons, but five can be enough.

| Input                 | Action                                     |
| --------------------- | ------------------------------------------ |
| A through M           | Pick a labelled point                      |
| Arrow keys, Enter     | Move through the points and select one     |
| 1 or 2                | Choose a fold or ribbon                    |
| Z or Backspace        | Undo the last edit                         |
| Space                 | Launch, pause or resume the train          |
| B or T during a trial | Inspect the first bend or tear             |
| [ or ]                | Move back or forward by one tick           |
| R or N during a trial | Return to building or continue after a win |
| P                     | Open the plan menu                         |

## Save a construction

**Plan and replay** downloads a JSON drawing. If you have started the train, the file includes the last recorded tick, your current position in the replay and the first marked events. **Open plan** rebuilds the construction in a separate instance. It checks every connection and reruns the trial before replacing the current drawing.

**Source with test** downloads a complete Veyra program. The exported function `playPlan()` rebuilds your drawing and returns the state at the saved tick. The included test also checks the outcome and the first bend and tear of a recorded run. A saved failure is a reproducible test case.

```sh
veyra test paper-bridge-1.vey --both
```

| Result | State                       |
| ------ | --------------------------- |
| 0      | Building                    |
| 1      | In the middle of a crossing |
| 2      | Failed trial                |
| 3      | All wheels across           |

## Use the solver in another game

The engine package exposes the Veyra source and a small JavaScript adapter. This example drops a ball onto a moving segment. The two endpoints receive part of the impulse in proportion to the contact position. The example uses no rendering library.

```js
import { load } from '@veyra-lang/veyra'
import { bindPhysics, physicsSource } from '@veyra-lang/engine/physics'

const vm = load(physicsSource('', { particles: 3, joints: 1, contacts: 4 }))
const world = bindPhysics(vm)
world.configure({ gravityY: 0, drag: 0, substeps: 1, iterations: 1 })

const left = world.particle({ x: 0, y: 0, mass: 2 })
const right = world.particle({ x: 2, y: 0, mass: 2 })
world.joint(left, right, { radius: 0.05, friction: 0 })
world.particle({ x: 1.5, y: 0.255, vy: -1.5, radius: 0.2 })
world.step()

console.log(world.contacts()[0].along) // 0.75
console.log(world.point(right).vy / world.point(left).vy) // about 3
```

To build a pendulum, give the top point a mass of zero. Connect the bob with a rope. A rest length of zero means the initial distance between the points. The clock advances by one tick each time you call `step()`.

```js
import { load } from '@veyra-lang/veyra'
import { bindPhysics, physicsSource } from '@veyra-lang/engine/physics'

const world = bindPhysics(load(physicsSource()))
const pin = world.particle({ x: 0, y: 0, mass: 0 })
const bob = world.particle({ x: 1, y: 0, mass: 1 })
const rope = world.joint(pin, bob, {
  mode: 'rope',
  compliance: 0.0001,
  tension: 0.06,
  delay: 3,
})
for (let i = 0; i < world.rate; i++) world.step()
console.log(world.point(bob), world.link(rope))
```

### Motion and contact

Positions use game units. Positive Y points up. Time is measured in seconds. By default the solver runs at 120 ticks per second with two substeps and eight constraint passes per substep. The default acceleration is −9.81 on Y and the drag coefficient is 0.08. Change them with `world.configure()`.

| Operation              | Effect                                                                 |
| ---------------------- | ---------------------------------------------------------------------- |
| `force(id, x, y)`      | Accumulate a force for all substeps of the next tick                   |
| `impulse(id, x, y)`    | Change velocity immediately according to mass                          |
| `velocity(id, x, y)`   | Set a moving point's velocity                                          |
| `move(id, x, y)`       | Place a point, including a fixed anchor, and clear velocity and forces |
| `joint(a, b, options)` | Return the index of a new bar, rope or strut                           |
| `cut(id)`              | Disable a joint explicitly                                             |
| `contacts()`           | Get a copy of the contact reports for the latest tick                  |
| `fractures()`          | Get IDs of joints that broke during the latest tick                    |
| `reset()`              | Clear the world and restore the default clock and gravity              |

A positive point radius enables a disc. A positive joint radius gives the segment rounded ends. A disc can touch another disc or a segment. Segments do not collide with each other. Each shape has a `layer` bit mask and an `accepts` mask. Both sides must accept the other's layer. The defaults are layer 1 and all 31 positive bits accepted. The default friction is 0.35 and restitution is zero.

A contact gives the disc index in `point`. For a segment hit, `link` identifies the joint and `along` runs from 0 at endpoint `a` to 1 at `b`. For a disc pair, `link` is −1 and `a` identifies the other disc. The normal points towards `point`. Each pair has at most one report per tick. The report retains the largest overlap, the highest closing speed and the summed normal impulse.

### Choose how a link fails

A bar constrains length in both directions. A rope resists extension and a strut resists shortening. Increasing `compliance` makes a link softer. The solver scales compliance by the inverse square of the substep duration. A zero value requests a rigid constraint. Accuracy still depends on the number of passes.

Set `tension` and `compression` to positive fractions of rest length. For example, `tension: 0.06` permits six percent extension. Zero disables a limit. A break requires the peak strain to exceed the limit for `delay` consecutive ticks. Inspect `world.link(id).stress` for the peak ratio to that limit and `brokenAt` for the tick of failure. Contact records and fracture lists are replaced on the next step.

### Record a branch

To keep all rules in Veyra, pass them to `physicsSource(logic, limits)`. It returns one source string containing the solver followed by the game. The prefix `p2` belongs to the kernel. A [fixed-step game](games.md) can wrap this source in `TickLoop`. Supply `start()` and `advance(input: int)` in the game code and match the loop rate to `p2Rate`.

```js
import { TickLoop } from '@veyra-lang/engine/runtime'
import { physicsSource, bindPhysics } from '@veyra-lang/engine/physics'

const source = physicsSource(
  `
pub fn start() {
    p2Reset()
    p2Particle(0.0, 0.0, 1.0)
}
pub fn advance(input: int) {
    if input != 0 { p2Impulse(0, real(input), 0.0) }
    p2Step()
}
`,
  { particles: 2, joints: 1, contacts: 1 },
)
const loop = new TickLoop(source)
loop.step(1)
loop.seek(0)
loop.step(-1)
console.log(bindPhysics(loop.vm).point(0).x < 0) // true
loop.dispose()
```

### Limits

The defaults reserve 96 points, 192 joints and 256 contact reports. Set capacities when creating the source. The supported ranges are 2–1,024 points, 1–2,048 joints and 1–4,096 contacts. A cut joint keeps its slot until reset. With a full contact table, position correction continues and `world.overflow` becomes true. Increase the contact capacity to cover all friction, restitution and reports.

This solver targets small game scenes. Pair checks grow with the number of enabled collision shapes. Very fast bodies can pass through a thin surface between substeps. Increase the substeps or lower the speed. Use local coordinates close to the origin for single-precision positions.

## Rebuild this example

In the repository, edit `packages/engine/physics/physics.vey` for shared behaviour and `gallery/bridge/puzzle.vey` for the level rules. The generator refreshes the browser module and a standalone `gallery/bridge/sim.vey` with reduced capacities.

```sh
node tools/bridge-source.mjs
node tools/bridge-source.mjs --check
node src/cli.mjs test gallery/bridge/sim.vey --both
node --test tests/bridge-*.test.mjs
node tools/gallery.mjs bridge
node tools/bridge-tour.mjs
node tools/bridge-tour.mjs --desktop --keys
```
