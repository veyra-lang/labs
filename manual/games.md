# Time, state and live changes

A simulation tick has one job. Given the previous state and the next input, produce the following state. Let the host decide when to draw it.

## A fixed step

The first file contains the simulation. Each call to `move` advances the position by one 120th of a second. `main` calls it 120 times and returns the position after one simulated second. Save the source as `motion.vey`.

```veyra
state x = 0.0
state speed = 0.0

pub fn move(axis: real) {
    speed = (speed + axis * 0.35) * 0.98
    x += speed / 120.0
}

pub fn main() -> real {
    repeat 120 {
        move(1.0)
    }
    return x
}
```

### Call the simulation from JavaScript

The compiler produces `motion.wasm`. The JavaScript below is a separate file you write. Save it as `host.mjs` next to `motion.vey`. This version calls `load` to compile the source in memory. To use the downloaded binary instead, use the binary loader in [WebAssembly and JavaScript](wasm.md).

The host owns the clock. It keeps the same instance across frames and limits catch-up time after the tab has been in the background.

```js
import { readFileSync } from 'node:fs'
import { load, Timeline } from '@veyra-lang/veyra'

const source = readFileSync('motion.vey', 'utf8')

const vm = load(source)
const history = new Timeline(vm, { steps: 600, maxBytes: 1024 * 1024 })
let carry = 0
function advance(seconds, axis) {
  carry += Math.min(seconds, 0.1)
  while (carry >= 1 / 120) {
    history.save()
    vm.call('move', axis)
    carry -= 1 / 120
  }
  return vm.exports.x.value
}

console.log(advance(1 / 120, 1)) // One step
```

Run `node host.mjs`. The first step moves the particle about 0.00286 units. The larger value from `main()` above represents 120 steps.

`history.rewind(30)` restores up to thirty saved ticks and returns the actual number restored. Saving after a rewind creates a new future. Once the ring fills, the oldest state is overwritten. `history.clear()` resets its cursor.

History stores the entire used array layout and eight bytes per captured scalar global. `$fuel` is excluded. Read `history.width` for the size of one new snapshot and `history.bytes` for the sum of retained snapshot sizes. This count excludes unused slots and host objects. `history.capacity` is the maximum frame count. A growing list can make each new frame larger. `history.effectiveCapacity` estimates how many copies of today's state would fit. A value of zero means that the next save will fail without evicting earlier frames. Keep large particle clouds and other disposable effects in a second instance.

### Exchange floating-point results

Two targets can return NaN from the same calculation with different signs or payloads. When a protocol needs identical bytes, call `canonicalFloatBytes` on the floating-point output before hashing or transmitting it. Both ends need to agree on the element type. The returned bytes are little-endian, with every NaN encoded as `0x7fc00000` for `real` or `0x7ff8000000000000` for `double`. Finite values, subnormals, both signs of zero and infinities keep every bit.

```js
import { canonicalFloatBytes } from '@veyra-lang/veyra'

const results = new Float32Array([0, -0, NaN])
const packet = canonicalFloatBytes(results)
console.log(packet.length) // 12
```

The function allocates a new byte array. The simulation and its rewind history stay unchanged. Send a raw byte copy when the payload itself is data. In Veyra code, `ReplayMath.canonicalBits` also provides a canonical 32-bit word for one `real` value.

## Edit a running function

```js
import { LiveModule } from '@veyra-lang/veyra'

const live = new LiveModule(
  'state x = 0 pub fn tick() -> int { x += 1 return x }',
  { budget: 5000 },
)
live.call('tick') // 1
live.replace('state x = 0 pub fn tick() -> int { x += 5 return x }')
live.call('tick') // 6
live.undo()
live.call('tick') // 7
```

Here the state still fits, so undo restores the old code with `x` at 6. The next tick adds one. A new variable or buffer can disappear on undo. Values that existed in both versions keep their current contents and logical collection capacities.

There is an important exception. Suppose your game stores one ship, then a live change doubles the ship buffer. A second ship spawns. Copying back only the first slot would leave a count of two beside a one-slot buffer. Even a zero in the last slot can represent a live ship. When an existing buffer, field column or mask grows, undo restores **the entire state from just before the edit**. This includes scores, random streams, decimal values, timers and collection contents. The same rule applies if a later call fails.

```js
const source = `state used = 0
buffer slots: int[1]

pub fn add(n: int) {
    slots[used] = n
    used += 1
}`
const run = new LiveModule(source)
run.call('add', 14)
run.replace(source.replace('[1]', '[2]'))
console.log(run.undoInfo.state) // before-edit
run.call('add', 0)
run.undo()
console.log(run.lastRollback.discardedCalls) // 1
console.log(run.vm.exports.used.value) // 1
```

`undoInfo` is null until a previous version is available. Otherwise it describes the expected state on undo and lists the resized columns with their old and new element counts. `undo()` returns a boolean. Inspect `lastRollback` after a successful undo or a failed call. It stays available until the next rollback or accepted edit.

| Reported state | What remains |
| --- | --- |
| `current` | Previous rules, with the most recent valid values for shared names |
| `before-edit` | Previous rules and the complete state saved when the edit was applied |
| `before-call` | Same rules and the state from the start of the failed call. There was no prior version to restore |

A failed transfer to the old storage also falls back to `before-edit` and records `transferError`. The report includes `trigger` (`call` or `undo`), `reverted` for the code change and `progressReverted` for a return to the edit checkpoint. `discardedCalls` counts accepted calls since that edit when progress is restored. Replaying a step or calling a query also counts. Use the game's tick to measure simulation time.

Code can give an existing integer a new meaning. No layout check can infer those relationships. Keep related fields together and check domain rules in your validator. Reacquire host handles from `live.vm` after a replacement or rollback.

A proposed edit compiles into its own instance. The runtime checks the original public functions, optional parameters, GPU entry kinds, chart identities and channels, global types and array layouts. Passing multiple named source files creates an immutable copy of the input list and file texts. State moves by name, so physical offsets may change. The optional `probe(vm)` runs against a separate copy. If the probe throws, the edit never goes live.

```js
import { readFileSync } from 'node:fs'
import { LiveModule } from '@veyra-lang/veyra'

const source = readFileSync('motion.vey', 'utf8')
const tuning = new LiveModule(source, {
  budget: 12000,
  probe(vm) {
    vm.call('move', 1)
  },
  validate(vm) {
    const x = vm.exports.x.value
    if (!Number.isFinite(x) || Math.abs(x) > 5000) {
      throw Error('Outside the playable area')
    }
  },
})
```

Both hooks must finish synchronously. Throw to reject a probe or validator. Returning a promise is an error. Keep external effects such as sending a score or saving a game outside these hooks.

Each `live.call` takes a checkpoint. A trap, a non-finite numeric return or a thrown validator restores the checkpoint and can revert the last edit. Catch `LiveCallError` to read `error.cause` and the structured `error.rollback` report. Supplying the wrong number of arguments throws a `TypeError` before execution and leaves a valid edit in place. Direct calls through `live.vm` bypass this transaction. It covers the module's state only. It cannot undo changes to browser storage, the network or other host objects.

## Three different ways to keep the past

| Demo | Stored state | Reason |
| --- | --- | --- |
| [Second Take](https://veyra-lang.github.io/veyra/case/echo.html) | Per-frame x and y tracks | Past actors must remain visible alongside the player |
| [Red Thread](https://veyra-lang.github.io/veyra/case/silk.html) | Bounded instance checkpoints | A changed release time needs the earlier rope state |
| [Skyloam](https://veyra-lang.github.io/veyra/case/islands.html) | Cells and game-specific metadata | A large world should survive a browser restart |

The examples have no automatic audio playback. Only the sequencer and audio restoration lab produce audio, and both require an explicit action.
