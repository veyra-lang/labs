# Animation curves

A lift takes half a second to rise two metres. It waits at the top for half a second, then retraces the same path. A character can jump off while it rises. You need the height and velocity at the instant of the jump.

[Try the lift in the playground](https://veyra-lang.github.io/veyra/lab/#lift). Run `main` at 0.25 and 1.75. Both calls return 1 metre. Select `Lift_velocity` and repeat. The lift moves up at 6 metres per second on the first pass and down at 6 on the return.

```veyra
curve Lift pingpong {
    0s: 0.0,
    500ms: 2.0 smooth,
    1s: 2.0 hold
}

pub fn main(t: real = 250ms) -> real = Lift.at(t)

test "on the way back" {
    assert main(1.75s) == 1.0
    assert Lift.velocity(1.75s) == -6.0
}
```

A key records a time and a value. The word after the value describes how to reach that key from the previous one. Omit it for constant speed. The first key has no incoming segment.

## Animate a lift with an agent

> Move the platform up two metres in half a second, hold it for half a second and reverse the path. Check that the heights agree at 0.25 and 1.75 seconds, with opposite velocities. Keep the player attached while standing on it.

## Pick a clock

| Mode | Before zero | After the last key |
| --- | --- | --- |
| `once` or no mode | First value | Last value |
| `loop` | Wrap into the previous cycle | Start at zero again |
| `pingpong` | Travel back along the same path | Reverse and return |

`Lift.duration` is the time of the last key, 1 second. `Lift.period` is the time of a full cycle, 2 seconds here. In the other two modes the period equals the duration. `Lift.keys` is the integer 3.

Use the simulation clock for a platform that carries a player. A replay jumps to a stored tick and computes the same position directly. For a menu animation, elapsed wall time may be a better choice. The curve has no internal clock to restart.

## Choose a segment

| Easing | Motion |
| --- | --- |
| `linear` | Constant velocity |
| `hold` | Stay at the old value until the destination key |
| `easeIn` | Start at rest and accelerate |
| `easeOut` | Slow to a stop |
| `smooth` | Start and finish at rest |
| `smoother` | Also make acceleration zero at both ends |

`velocity(t)` evaluates the derivative in units per second. It uses the interval starting at the sampled key in forward curve time. On the way back its sign reverses. A held segment returns zero even at a discontinuity. A one-way curve stops at its last key. A ping-pong curve reports zero at each reversal. Use matching first and last values to avoid a visible jump in a loop.

## Change a rendering parameter

A colour, a camera distance and an audio gain are all numbers. This program mixes two light levels every four seconds.

```veyra
curve Daylight loop {
    0s: 0.2,
    2s: 1.0 smoother,
    4s: 0.2 smoother
}

pub fn main(second: real = 2.0) -> real = Daylight.at(second)

test "repeat the cycle" {
    assert main(6s) == main(2s)
    assert Daylight.keys == 3
    assert Daylight.duration == 4s
}
```

A JavaScript host reads the exported sampler directly.

```js
import { load } from '@veyra-lang/veyra'

const vm = load(source)
const sample = vm.exports.Daylight_at
console.log(sample(2), sample(6)) // 1 1
```

## Cost and limits

The compiler emits one function for the value and one for the velocity. A balanced set of comparisons selects an interval. Constants live in the program, so a curve alone reserves no linear memory. More keys mean a larger executable. In a project with several animated objects you can reuse the same curve with different start times.

The first time must be zero. Supply 2 to 256 keys per curve and up to 4,096 per module. Key times and values must be finite constants representable as `real`. Times must still increase after conversion to that type. Excessive slopes are rejected. For long-running simulations, keep the time argument close to the active cycle. A 32-bit floating-point clock loses fine timing as its value grows.

The same Veyra source can drive both a native executable and a WebAssembly host.
