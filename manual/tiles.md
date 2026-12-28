# Draw a level and test the crossing

Open [Draw a level](https://veyra-lang.github.io/veyra/studio/index.html#chart/en) or choose **Draw a level** under the project name in the stage editor. The map on the left is editable. The 3D view shows the platforms that will be in the game.

## Make the first bridge

1. Choose **Two shores** in the top menu. The robot and the gate are on separate islands. The pilot cannot find a route.
2. Select **Grass**, height 1 and a 1 × 1 brush. Start at the robot and draw a horizontal line of land to the gate. If you miss a tile, use **Undo** and try again. A whole stroke counts as one edit.
3. Choose **Watch the run**. The robot crosses the bridge. Press a movement key to take control. The editor keeps the input up to that point. On a touchscreen use the pad.
4. Return to the map from the project menu. Paint one water cell in the centre of your bridge. The robot can jump the gap. Erase a second adjacent cell. The pilot will no longer try that crossing.
5. Put a light off the direct route. The pilot has to collect it before the gate opens. Try putting spikes between the light and the bridge. The shortest route may now go around the obstacle.

You can also select a tool and use the arrow keys and Space on the map. Use the magnification selector for small targets. At 2× and 3×, turn on **Pan** to drag the view. Choose a brush to start painting again. Drag the 3D view to rotate it.

## What does a successful test prove?

The software first proposes a path. A breadth-first search picks a nearby uncollected light. With no lights left it heads for the gate. It can change elevation by one step and cross one water cell with a jump. The white line connects the planned cells.

A second pass runs the [stage controller](studio.md) at 120 ticks per second. A Veyra function reads the position, velocity and contact with the ground. It can only press the same five buttons as the player. A successful test means the pilot collected all the lights, reached the gate and never fell on that run.

A failed search does not prove a level is impossible. A human may find a longer jump or use a different order. The editor tests at most 12 lights and 18,000 ticks. It stops after 210 ticks without reaching the next waypoint. Choose **Edit in 3D** to play even when the pilot fails. Use [Timing](playtesting.md) to check how forgiving a particular jump is.

## Where the memory goes

The editable world has 24 columns across and 16 from front to back. Each column holds up to eight voxels. Its material and height determine the surface. The chart kernel for this release uses a single 64 KiB WebAssembly memory page including all the route buffers. Undo, the stage simulation, renderer and downloaded assets are separate.

A scan merges neighbouring columns of the same height and material. A solid rectangle of 384 tiles becomes one floor. The original **Pine stair** example uses 625 voxels in 129 columns. The scan turns them into ten floors. The game checks those floors for contact with the player. Rectangles cannot represent a cave under a bridge. For caves and overhangs, use a [voxel world](voxels.md) or a [density volume](volume.md).

## Keep an editable copy

| File | What it contains |
| --- | --- |
| **Save map** | A `chart.tiles.json` file with heights, materials, markers and lighting. Reopen it with **Open map**. |
| **Veyra source** | The same world and search code with a `main` function that rebuilds this chart and returns the floor count. |
| **Recording** | A full scene and the commands the pilot used. Open this file in the stage editor. Available when the trial reaches the simulation pass. |
| **Editable scene** in the 3D editor | An ordinary stage with separate platforms and objects you can move or animate independently. |

The editor remembers the last drawing in local storage when possible. Keep a file before replacing a map or clearing site data. Changes to a converted scene do not flow back into the map.

## Generate a map from code

Install the [engine package](https://veyra-lang.github.io/veyra/install/#engine) and save this as `road.mjs`.

```js
import { writeFileSync } from 'node:fs'
import { TileMap } from '@veyra-lang/engine/tiles'

const road = new TileMap()
for (let x = 1; x < 20; x++) {
  if (x !== 8) road.paint(x, 6, 1, 'grass')
}
road.place(2, 6, 'player')
road.place(12, 6, 'light')
road.place(18, 6, 'portal')

const result = road.verify()
if (result.status !== 'won') throw Error(result.status)
console.log(result.steps, result.replay.state.jumps)
writeFileSync('route.json', JSON.stringify(result.replay), { flag: 'wx' })
writeFileSync('chart.vey', road.program(), { flag: 'wx' })
```

Run `node road.mjs`. The files are created only if they do not already exist. The route contains one jump. Run `npx veyra run chart.vey` to count the two resulting floors.

`paint(x, z, height, material)` accepts heights 0 through 8 and materials `grass`, `sand`, `clay` and `slate`. Height zero removes the column and its marker. `place(x, z, kind)` accepts `player`, `portal`, `light`, `hazard`, `tree`, `flag` and `none`. A map holds up to 64 markers. Use `new TileMap(road.data())` for a separate copy. `stage()` converts the map, `route()` returns the proposed path and `verify()` runs the game.
