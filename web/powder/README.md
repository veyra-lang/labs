# Last Light

Open **index.html** in a browser with WebGL. This project runs offline. Choose **Ride** to carry Sola’s first letter through the six gates of Fir Hollow. Follow the turn arrow and release the turn as it disappears. Tuck on the straights to build speed.

## Deliver the mail

The five mountain ranges have ten trails each. Press M at the lodge to open the map. Use the arrow keys to follow the numbered trails. Page Up and Page Down switch ranges. Open a trail’s postage stamp to see the position and action of every gate. Later trails ask you to jump for bells, duck under branches or cross a mark with the brake held.

Finish a delivery to open the next trail. You can earn one star after a rewind, two for a clean run without rewinds and three for also crossing at least three quarters of the gates near the centre. Press J at the lodge to check your progress, O to try on eight outfits and V to toggle sound. Outfits do not change the ride.

Choose **Classic slopes** to scout a mountain, practise with a fixed sun or race the sunset. The pilot has the same board and controls.

Hold A and D or the arrow keys to carve. Release early to straighten. W tucks, S brakes, Space jumps. Drag the slope with a mouse or finger to steer while tucked. The five input buttons work together on touchscreens. Press C to change the view. Press Esc or P to pause.

Press R to go back three seconds. Move the recording slider to inspect a turn. **Ride from here** starts a branch and keeps the previous route in blue. Press G to hide or show it. **Watch** follows the recorded commands without changing the ending. The help panel explains the same controls in the game.

Select **Veyra code** or open **index.html#code** for a replay of the first gate. Compare your speed just before and after the crossing. Choose a different topic to inspect the exact function that runs on the slope.

## Race Fox Pass

Select **Fox**, or open **index.html?slope=fox**. The 900-metre descent has three forks. The round orange signs lead to grippy snow. Blue diamonds lead to faster ice. Start turning earlier on ice and let go sooner. The middle fork swaps the sides. Choose either trail by steering through its entrance.

**Scout** jumps to Pines, Glacier and Lanterns. Each timer starts at the last common gate and stops at the merge. Pause after a split and select its time to return to the entrance. **Ride from here** saves the previous line in blue. The time difference at the merge compares just that section. A negative time means the new line was faster.

Each section colors four strokes of the postcard. Clear all twelve gates, use snow and ice, and avoid collisions, the pilot and rewinds in a single race to earn the two-tone fox.

## Ride the Night mail

Choose the blue stamp, or open **index.html?rush=1**. The slope lets go behind Sola and the snow follows her down. The board tucks by itself. Steer with A and D, jump with Space and throw a letter with E, F, W or the Up arrow. A ring closes around the next mailbox and turns gold when a letter thrown now would land.

Every delivery holds the snow back and adds to the chain, which multiplies the postage up to five times. A lost letter, a missed box or a fall ends the chain. Golden boxes have a smaller window. Owls take letters only from the air, and any letter thrown from a jump pays twice. After each leg, take one of three kits. The night ends when the snow catches up.

**Daily post** is four legs with the same boxes for everyone on that day.

**night-mail.vey** holds these rules and draws the boxes, the letters and the avalanche. It joins **last-light.vey** in one module, and a test checks that the recordings of the trails stay the same. **night.mjs** and **night.css** are the page. **rounds.mjs** sets the medals, measured with the three test riders in **couriers.mjs**.

## Work on the game

Use Node.js 22.12 or later in this folder. The compiler and its WebAssembly module are included. No package installation is required.

```sh
node build.mjs --test
node build.mjs
```

The first command checks the current **last-light.vey** in fresh WebAssembly instances. The second runs the checks and rebuilds the offline page. If you have the POSIX Veyra compiler installed, `veyra test last-light.vey` checks the same rules through generated C.

- **last-light.vey** builds the mountain and rider, advances the board in fixed steps, handles scoring, constructs the illuminated track and stores the command history. Coordinates use metres, with positive Z downhill. The live view interpolates two recorded poses. Seeking and scoring use exact steps.
- **almanac.mjs** defines the 50 gate sequences. **journey.mjs** handles the map, journal and outfits. **postal-art.mjs** and **ridge-map.mjs** draw the paper tickets and maps. **snow-audio.mjs** mixes wind and snow with the short recordings in **snow-takes.mjs**.
- **runtime.mjs** reads the exported buffer layout. **view.mjs** and **shaders.mjs** project and shade the triangle stream. **app.mjs** owns browser events and the interface, with labels in **labels.mjs**. **record.mjs** validates portable inputs.
- **screen.html** and **style.css** define the layout. **build.mjs** joins the named browser modules in a fixed order. Keep any local imports on one line, importing from earlier files only.
- **TASK.md** has a small development exercise.

A recording includes the rule file digest. The previous edition’s digest is accepted on all 50 trails and four classic slopes. Older classic recordings are limited to the slopes that existed in each edition. Every recording must reproduce the claimed final state with the same controls on a fresh instance. This catches accidental corruption and many incompatible edits. A recording carries no trusted proof of who played it. Different browsers can round trigonometric functions differently, in which case validation refuses a mismatched result.

The browser saves your best times, deliveries, stars, outfit and sound setting locally when storage is available. If storage is blocked, you can still play for the session. Use **Save run** to keep an input recording after the page closes. Importing a recording does not unlock a trail. Practice has no sunset but ends after 135 seconds of recorded motion.

This is a fictional simulation. It does not model real snow safety or equipment. See **LICENSE** and **NOTICES.txt** for distribution terms.
