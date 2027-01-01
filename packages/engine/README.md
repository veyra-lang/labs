# Veyra Engine

[Open the scene editor](https://veyra-lang.github.io/engine/studio/) or [install the runtime](https://veyra-lang.github.io/veyra/install/#engine) in your own project. Use the root entry point for the browser. The simulation also runs headlessly in Node.

## Choose a runtime

The [project chooser](https://veyra-lang.github.io/engine/studio/start.html) runs six original games. `Stage` provides a character controller, collisions and a scene hierarchy. `Game` reads your own input actions, placements, state bindings, outcomes and Veyra source. Both use a fixed simulation step. Their inputs are independent of frame rate.

- [Create, playtest, film and export a game from the terminal](https://veyra-lang.github.io/engine/guide/command-line.html)
- [Build a project with your own controls](https://veyra-lang.github.io/engine/guide/game-runtime.html)
- [Add a gamepad to a character or another fixed-step game](gamepad/README.md)
- [Connect fields to drawing layers](https://veyra-lang.github.io/engine/guide/game-drawing.html)
- [Test a change against recorded inputs](https://veyra-lang.github.io/engine/guide/compare.html)

## Replay a level

```js
import { Stage, sampleScene, controls } from '@veyra-lang/engine'

const stage = new Stage(sampleScene('empty'))
for (let i = 0; i < 180 && !stage.won; i++) {
  stage.step(controls.right)
}

const copy = Stage.fromReplay(stage.replay())
console.log(stage.won, copy.won) // true true
copy.dispose()

stage.seek(40)
stage.step(controls.right | controls.jump)
console.log(stage.state.playerY)
stage.dispose()
```

A scene describes nodes, their parents, a camera and Veyra callbacks. A replay stores the scene and inputs. Seeking restores a checkpoint and replays intervening inputs. Stepping from an earlier tick starts a new branch. Use [the editor guide](https://veyra-lang.github.io/engine/guide/studio.html) to export a run as a Veyra test.

### Hear events

Set `level.sounds = stageSounds` before constructing a stage. Import `connectAudio` and `stageSounds` from `@veyra-lang/engine/audio`, call `const sound = connectAudio(game)` and use `await sound.resume()` in the Play button handler. Existing projects stay silent. The same API accepts a board `Game` and its own event IDs. `seek(tick)` is silent. `stepRecorded()` presents one saved step without truncating later inputs. The [event audio guide](https://veyra-lang.github.io/engine/guide/game-runtime.html#add-sound-to-a-simulation-step) includes a device-free test.

### Rotate a branch

Give a group `transform: { rotationY: 90, scaleX: 2 }`. A child at `x: 1` now sits two metres along negative world Z from the group origin. Child motion uses the same parent axes. The node's own position and motion remain relative to its parent.

Use degrees from −360 to 360 for `rotationX`, `rotationY` and `rotationZ`. Use `scale` for uniform scaling or `scaleX`, `scaleY` and `scaleZ` separately, each from 0.05 to 16. The reader expands uniform scale, omits identity settings and bounds the coefficients of both the combined matrix and its inverse to ±64. Scale acts first, then rotations about Z, Y and X. Parent matrices multiply from the left. The scene keeps shear from nested rotations and unequal scales.

`worldBases(level)` maps each transformed ID to a column-major 3 × 3 matrix. Missing IDs use identity. Pass a matrix and an offset to `worldVector` or `localVector` to change frames. Add the current origin from `item.x`, `item.y`, `item.z` to obtain a world point. The mesh exporter provides matching optional `bases` in ordered node order for native animation. The upright player inherits the spawn position only. Top-level artwork fitting properties remain independent of node transforms.

For different rules, import `TickLoop` from `@veyra-lang/engine/runtime`. Provide a module that implements a start function and a fixed step taking one integer command. Configure the tick rate, history budget and maximum commands in the constructor.

## Simulate a hanging mass

```js
import { load } from '@veyra-lang/veyra'
import { physicsSource, bindPhysics } from '@veyra-lang/engine/physics'

const source = physicsSource('', { particles: 8, joints: 8, contacts: 16 })
const world = bindPhysics(load(source))
world.reset()
world.configure({ gravityY: 9.8 })
const anchor = world.particle({ x: 0, y: 0, mass: 0 })
const bob = world.particle({ x: 1, y: 1, mass: 1 })
const line = world.joint(anchor, bob, { mode: 'rope' })
for (let i = 0; i < 120; i++) world.step()
console.log(world.point(bob).x, world.point(bob).y, world.link(line).active)
```

This two-dimensional solver supports bars, ropes and struts. Give a body zero mass to anchor it. An omitted rest length uses the initial distance. The fixed capacities determine the space available for particles, joints and contact records. Check `world.overflow` after a step. See [physics.vey](physics/physics.vey) for the numerical implementation and [the declarations](physics/index.d.mts) for available settings.

For solid bodies in three dimensions, use `@veyra-lang/engine/physics3`. The [3D physics page](https://veyra-lang.github.io/engine/guide/physics3.html) has examples, measurements and limits.

`@veyra-lang/engine/nav` plans paths and leads crowds over a grid, a set of boxes or a height field. See [Find a way and lead a crowd](https://veyra-lang.github.io/engine/guide/nav.html).

## Update a 3D surface

Use `TerrainView` to transfer changed pieces of a density volume to a Veyra scene. The numeric work lives in [volume.vey](https://github.com/veyra-lang/veyra/blob/main/library/volume.vey). The adapter retains the parts of the scene that an edit did not touch.

```js
import { Scene } from '@veyra-lang/engine/render'
import { load, densityVolume } from '@veyra-lang/veyra'
import { TerrainView } from '@veyra-lang/engine/terrain'

const scene = new Scene()
const vm = load('volume Bay[64, 32, 64] chunk 8 { air, clay }')
const bay = densityVolume(vm, 'Bay')
bay.ball(32, 14, 32, 12)
const terrain = new TerrainView(bay)
scene.add(terrain.group)
bay.carve(34, 24, 31, 3)
console.log(terrain.update())
```

Pass a positive chunk count to `update` to cap rebuild work per frame. Read `pending` to schedule the rest. `setStyle(0, 1)` gives blocks at unit spacing, `setStyle(1, 2)` gives flat triangles on a coarser grid and `setStyle(2, 1)` uses smooth normals at full resolution.

`await terrain.glb()` returns the terrain mesh as a binary glTF file in the browser. The terrain carries vertex colours. Lighting, cameras and other objects in the scene are outside this export. Call `terrain.dispose()` when removing the view.
