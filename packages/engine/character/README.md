# Kite Post

A third-person pilot for Veyra 3D scenes. The pilot has an upright collision capsule, a camera arm, a glider and an articulated pose. A clockwork bird flies ahead to the next pickup. The controller runs without a browser at 120 ticks per second.

## Put the controller in a page

Set the CSS width and height of a canvas. In a bundled browser module, start with the mountain course.

```js
import { mountCharacter } from '@veyra-lang/engine/character/view'

const flight = mountCharacter(document.querySelector('canvas'))
```

The character motor expects axis-aligned scenery with its own floor rise controls. Use the Stage controller for scenes with node rotation and scale.

Pass a Studio 3D scene as `{ scene }` to use your own layout. Call `flight.dispose()` when removing the view. A focused canvas accepts WASD, Shift to run, C to crouch, Space to jump and hold for flight, Q to face the next destination and a drag to look. The left side of a touch canvas controls motion. You can also bind your own buttons through `flight.input.set('Space', pressed)`.

## Test the movement before drawing it

```js
import { createCharacter } from '@veyra-lang/engine/character'

const pilot = createCharacter()
for (let i = 0; i < 960 && !pilot.state.victory; i++) {
  const z = pilot.state.pz
  pilot.step({ forward: 1, crouch: z < 2.1 && z > -0.7, glide: true })
}
console.log(pilot.state.collected, pilot.state.victory) // 3, 883
```

The same run without the glider falls into the gorge. `pilot.preview({ forward: 1, jump: true }, 240)` samples the next two seconds in a separate instance. It preserves the current simulation and the command history.

- `pilot.point()` gives the world position, heading, ground contact and current pose. `pilot.camera()` gives the eye, target, distance, field of view and ID of the wall along the requested arm.
- Use `{ x, z }` for movement in world coordinates or `{ right, forward }` for movement relative to the camera. `turn` and `pitch` are input deltas in radians. The initial camera settings use degrees. The positive Y axis points up.
- `pilot.a.leg` gives knee, foot, elbow and hand coordinates in local units relative to standing height. `pilot.a.ribbon` holds the nine scarf points in world space. A separate showcase instance can call `showPose('glide')` to sample poses in place.
- `pilot.route()` lists the remaining waypoints of the flying guide. It tries clear lines before looking for a route around nearby obstacles. Inspect `state.routeFailed` and `state.routeClipped` for the result of a bounded search.

## Inspect the camera

Open `character/?lesson=camera`. The pilot backs towards a wall. The camera moves from 5.2 metres to about 1.62 metres from the target and springs back as the pilot leaves. Switch between a side view and the pilot's camera, take control or restart the lesson.

```js
import { createCharacter, sampleCharacter } from '@veyra-lang/engine/character'

const rig = createCharacter(sampleCharacter('camera'))
for (let i = 0; i < 261; i++) rig.step({ forward: rig.api.cameraInput(i) })
console.log(rig.camera().distance.toFixed(2), rig.camera().obstacle) // 1.62, screen
```

The [lens kernel](lens.vey) tests an expanded obstacle against a segment. It shortens the arm immediately and eases the extension. The lesson keeps the angle fixed. In ordinary play, optional shoulder offsets let the camera turn around a corner.

## Edit and replay rules

```js
import { load } from '@veyra-lang/veyra'
import {
  bindCharacter, characterSource, sampleCharacter, replayCharacter, standaloneCharacter,
} from '@veyra-lang/engine/character'

const project = sampleCharacter()
project.program = 'fn onControl() { impulse = 10.8 }'
const program = load(characterSource(project.program), { fuel: 1200000 })
const pilot = bindCharacter(program, project)
pilot.step({ jump: true })
const take = pilot.recording()
const copy = replayCharacter(take, { module: program.module })
const source = standaloneCharacter(take)
console.log(copy.state.jumps, load(source).call('performTake')) // 1, 1
```

The default adapter only runs the bundled controller. Review changes to `project.program` and explicitly compile them to activate a custom rule. A Studio file passes through `readScene`. Its group positions, floors, walls, switches, doors, pickups, checkpoints, moving objects and tracks supply layout data. Kite Post supplies the pilot and interactions. The Studio script and event rules remain stored in the scene. The importer accepts 3D scenes with up to 512 nodes and 4,096 motion keys.

A character project keeps the scene, outfit, movement settings, slopes and Veyra rules. `toStudio(project)` returns a Studio document, where custom slopes appear as ordinary horizontal decks. A take stores the project and run lengths of input commands for up to five minutes. A standalone source listing includes control logic, numeric geometry and optional recorded commands. It omits images, character art and the browser interface.

## Source and verification

[world.vey](world.vey) evaluates group motion and floors. [body.vey](body.vey) handles capsule contacts, steps, moving platforms and gliding. [guide.vey](guide.vey) searches the visibility graph. [pose.vey](pose.vey) computes limb positions, movement blends and scarf constraints. [step.vey](step.vey) advances one tick. [rules.vey](rules.vey) is the default control callback.

Run `node tools/character-source.mjs` after an edit. The packaged runtime includes a compiled module, so mounting a controller does not need a compiler. The offline editor includes its own local compiler for the code panel. See [the headless API](index.d.mts) and [the browser API](view.d.mts) for available settings.
