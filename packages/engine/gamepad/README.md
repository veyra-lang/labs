# Add a controller to a game

Use `@veyra-lang/engine/gamepad` in a browser build. The [Veyra rules](gamepad.vey) handle stick drift, diagonals, trigger travel and button changes. The WebAssembly is included, so the player needs no compiler or network connection.

## Move a character

This example adds a standard controller to a focused game canvas. Keyboard and touch stay available. Press Menu to pause or continue.

```js
import { characterInput, mountCharacter } from '@veyra-lang/engine/character/view'
import { characterControls, Pad, watchGamepad } from '@veyra-lang/engine/gamepad'

const canvas = document.querySelector('canvas')
const keys = characterInput(canvas)
const pad = watchGamepad({
  deadzone: 0.18,
  onInput({ pressed }) {
    if (pressed & Pad.start) {
      pad.consumeButtons()
      if (game.paused) game.resume()
      else game.pause()
    }
  },
  onLost() {
    keys.reset()
    game.pause()
  },
})
const game = mountCharacter(canvas, {
  readInput: () => characterControls(pad.read(), keys.read()),
})
```

Connect a Continue button to `game.resume()` so a player can switch controls after unplugging. When leaving the scene call `pad.dispose()`, `keys.dispose()` and `game.dispose()`.

The left stick moves. The right stick looks around. Hold A, the lower face button, to jump and glide. B or LT crouches, RT or a left stick click runs, and Y turns towards the next destination. The camera mapping uses 120 simulation steps per second. A take stores the same movement, camera deltas and actions as keyboard play.

## Read your own controls

Read once for each fixed simulation step. A quick press and release between steps reaches the next step once. Combine `down` with `pressed` for a held action that also accepts taps.

```js
const input = pad.read()
const steer = input.leftX
const brake = input.leftTrigger
const jump = Boolean((input.down | input.pressed) & Pad.south)
```

- Both stick vectors have length at most one. Right and down are positive. The D-pad overrides the left stick. Each stick ignores a circular area around its centre, then uses the remaining travel up to full speed.
- `deadzone` defaults to 0.18 and `triggerZone` to 0.04. Each accepts 0 through 0.9. Change either setting on the reader. Both triggers return 0 through 1. Their button bits switch on at 0.56 and stay on until travel drops below 0.37 after calibration.
- `Pad.south`, `east`, `west` and `north` refer to the lower, right, left and upper face buttons. Use `pressed` for one action, `down` for a sustained action and `released` for its end. These are bit masks. `move` supplies single directional steps from the left stick and D-pad.
- The optional `onInput` handler sees the current display sample. Use it for menus that still work while the simulation is paused. Pass your menu and the sample to `navigateGamepad` for a single column of buttons, selectors, checkboxes and disclosures. After accepting a choice, `pad.consumeButtons()` prevents that same press from also jumping. Stick and trigger axes remain available.

## Connect, disconnect and replay

Focus the page and press a controller button. The browser must expose a standard mapping. Keyboard or pointer input also starts discovery. The first active slot takes control. A resting pad leaves the previous controls alone. `onUse` reports switches between methods. `onLost` reports an interrupted active pad, including loss of focus and a hidden tab. Release all controls before resuming. `reset()` on the browser reader also waits for neutral input.

Only button and axis values are needed for play. The reader keeps the active slot number in memory and never reads the device name. If the browser blocks controller input or returns an unsupported mapping, keep keyboard and touch enabled.

To manage polling yourself, create a `GamepadState`, call `sample(gamepad)` once per display update and `read()` once per simulation tick. Use `reset(true)` to ignore stale controls after an interruption. A plain `reset()` on this low-level state clears it immediately. Record the resulting game commands so replay can run without hardware.
