# Last Light

Open **index.html** in a browser with WebGL. This project runs offline. You can scout a slope, practise with a fixed sun or race the sunset. The pilot has the same board and controls.

Hold A and D or the arrow keys to carve. Release early to straighten. W tucks, S brakes, Space jumps. Drag the slope with a mouse or finger to steer while tucked. The five input buttons work together on touchscreens. Press C to change the view. Press Esc or P to pause.

Press R to go back three seconds. Move the recording slider to inspect a turn. **Ride from here** starts a branch and keeps the previous route in blue. Press G to hide or show it. **Watch** follows the recorded commands without changing the ending. The help panel explains the same controls in the game.

Select **Veyra code** or open **index.html#code** for a replay of the first gate. Compare your speed just before and after the crossing. Choose a different topic to inspect the exact function that runs on the slope.

## Work on the game

Use Node.js 22.12 or later in this folder. The compiler and its WebAssembly module are included. No package installation is required.

```sh
node build.mjs --test
node build.mjs
```

The first command checks the current **last-light.vey** in fresh WebAssembly instances. The second runs the checks and rebuilds the offline page. If you have the POSIX Veyra compiler installed, `veyra test last-light.vey` checks the same rules through generated C.

- **last-light.vey** builds the mountain and rider, advances the board in fixed steps, handles scoring, constructs the illuminated track and stores the command history. Coordinates use metres, with positive Z downhill.
- **runtime.mjs** reads the exported buffer layout. **view.mjs** and **shaders.mjs** project and shade the triangle stream. **app.mjs** owns browser events and the interface, with labels in **labels.mjs**. **record.mjs** validates portable inputs.
- **screen.html** and **style.css** define the layout. **build.mjs** joins the named browser modules in a fixed order. Keep any local imports on one line, importing from earlier files only.
- **TASK.md** has a small development exercise.

A recording includes the rule file digest. Even a change to a comment requires a new recording. The same controls must reach the claimed final state on a new instance. This catches accidental corruption and many incompatible edits. A recording carries no trusted proof of who played it. Different browsers can round trigonometric functions differently, in which case validation refuses a mismatched result. Local copies and best times disappear when the page closes. Practice has no sunset but ends after 135 seconds of recorded motion.

This is a fictional simulation. It does not model real snow safety or equipment. See **LICENSE** and **NOTICES.txt** for distribution terms.
