# Cala Luma

Cala Luma builds a small island from an editable plan. Run it in Node to design a layout or test whether a cat can cross a new canal. The browser project in `web/island` gives the same plan a native Veyra renderer, a drag editor, a walk and a camera.

## Draw a bridge

```js
import { load } from '@veyra-lang/veyra'
import { bindIsland, islandSource } from '@veyra-lang/engine/island'

const town = bindIsland(load(islandSource()))
town.clear()
town.stroke('river', [24, 0], [24, 39], 1)
town.bridge([20, 20], [28, 20])
town.home(15, 15, 4, 4, 1)
console.log(town.api.planRoute(-5, 0, 5, 0)) // 15 steps
```

A cell is 0.68 metres wide. The island has 48 columns and 40 rows, numbered from zero. Brushes and construction take cells. Walking, the camera and path searches take metres. Convert a cell with `town.api.center(column)` and `town.api.middle(row)`. Up is positive Y. The harbour faces positive Z.

## Write the edit in Veyra

```js
const village = bindIsland(load(islandSource(`
pub fn canal() {
    village()
    beginEdit()
    paintLine(15, 21, 31, 22, CANAL, 1)
    paintLine(31, 22, 30, 30, CANAL, 1)
    addBridge(24, 18, 24, 25)
    commit()
    setSun(14.1)
}
`)))
village.api.canal()
console.log(village.s.spans) // 3
```

The two lines and bridge form one undo step. `village.undo()` returns the village to two bridges. The clock stays at 14.1 hours. The full editor shows this program under **Cala Luma → Build with Veyra**.

## Use the parts separately

- `islandSource(extra)` appends Veyra source to the kernel. `bindIsland` accepts a loaded VM, a compiled WebAssembly module with metadata, or its bytes. In TypeScript, `bindIsland<{ canal(): void }>(vm)` also types a custom entry point.
- `clear(seed)` starts with bare land and the fixed harbour landmarks. `reset()` populates the original village. Both start a fresh history. `restore(bytes)` applies a saved plan as a single edit.
- `home(u, v, width, depth, style)` accepts sides of 2 to 10 cells. Styles 0 to 3 select Marina, Azzurro, Limone and Rosato. `bridge(start, end)` takes two dry cells. Both return a slot index or −1 on a blocked placement.
- `stroke(tool, from, to, radius)` draws between cells and returns the number of changes. Omit the last two arguments to paint one cell. The exported `brushes` list grass, path, river, flowers, lemon, cypress, olive, stone, planter and erase.
- `edit(api => { … })` groups direct editing calls such as `api.addHouse` and `api.paintLine`. Keep it synchronous. An exception rolls back an unfinished transaction. For pointer drags, use `beginEdit`, `preview`, then `commit` or `cancelEdit` on `api`.
- `api.startWalk()` checks the current ground and places the walker and cat on open land. Advance with `api.stepWalk(dx, dz, jump, sprint)` at 60 ticks per second. `api.actionNear()` returns 1 for the cat, 2 for the lighthouse and 0 otherwise. `api.interact()` performs that action.
- `api.buildVillage()` refreshes the static primitives and the light field. Call once after a change to `s.revision`. `api.animate(seconds)` writes the moving rows after `s.fixedCount` and returns the total count. Read the typed arrays in `a.part` until that count. See [the declarations](index.d.mts) for all columns.

Each plan stores 3,544 bytes of seed, brush data, house dimensions and bridge endpoints. The live instance keeps the latest 47 undo steps, 36 house slots, 16 bridge slots and a 24,576-row geometry buffer. `s.overflow` reports a full geometry buffer. Save with `save()` and check the boolean result of `restore(bytes)`. Camera, clock, history and quest progress live outside these bytes.

In the engine checkout, edit the eight named Veyra sources and run `node tools/island-source.mjs` to update `source.mjs`. The [walkthrough](https://veyra-lang.github.io/engine/guide/island.html) covers controls, the iframe protocol and local verification.
