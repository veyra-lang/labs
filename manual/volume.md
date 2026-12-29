# Sculpt a 3D surface

Drag to turn the arch. Select **Carve**, then tap the rock to take a bite out of it. **Build** puts stone back. Watch how many chunks Veyra rebuilds after each touch.

An arch has water at the bottom, air above it and rock overhead. A single height for each map coordinate cannot describe those three layers. A Veyra `volume` stores a sample at every lattice point instead.

[Open North Head](https://veyra-lang.github.io/veyra/d/islet/). Choose **Carve** and cut a hole in the cliff. Rotate the coast with **Orbit** and look through the hole. Switch to **Blocks** and then **Low poly**. The editor keeps the samples you changed. It extracts a different surface from them.

## Cut a tunnel

```veyra
volume Reef[48, 32, 32] chunk 8 { air, limestone, moss }

pub fn main() -> int {
    Reef.clear()
    Reef.ball(23.0, 14.0, 16.0, 13.0, Reef.limestone)
    Reef.tunnel(23.0, 10.0, 0.0, 23.0, 10.0, 31.0, 7.0)
    Reef.paint(23.0, 27.0, 16.0, 6.0, Reef.moss)

    var triangles = 0
    for part in Reef.dirty {
        triangles += Reef.mesh(part, Reef.smooth)
    }
    return triangles
}
```

The unedited arch has **7,328 triangles**. Selecting **Reset** above restores this exact program. The download next to the sculpture includes your brush strokes. Running the code below always builds the original arch. Each iteration rewrites a small mesh buffer. The program adds up triangle counts. A renderer should consume or copy each mesh before requesting the next one.

The [complete example](https://github.com/veyra-lang/labs/blob/main/examples/arch.vey) includes two rays. One travels horizontally through the tunnel. A second travels upwards from the middle and hits the roof. Run it in the [playground](https://veyra-lang.github.io/veyra/lab/#arch).

## Choose the representation

| What you need | Start with | Reason |
| --- | --- | --- |
| A block game with destructible walls | `world` | One byte per cell. The [greedy mesher](voxels.md) merges coplanar faces with the same material. |
| Caves, snow banks or scans | `volume` | One single-precision density and one material byte per sample. The surface can pass between lattice points. |
| A distant rocky ridge | `Reef.detail(2)` and `Reef.faceted` | Sample every second lattice point and snap vertices inside each cell. Small features can disappear. |
| A continuous surface for lighting | `Reef.smooth` | Use interpolated edge crossings and the density gradient for vertex normals. |
| A block view of a sculpture | `Reef.block` | Place vertices at cell centres. This path keeps adjacent faces separate. |

Veyra Engine uploads the geometry, applies the materials, casts shadows and renders the water. Veyra generates the terrain, applies brushes, marks changed chunks and extracts the positions, normals, material IDs and indices. The GPU and browser allocate their own memory.

## Values and bounds

The declaration gives width, height, depth and a power-of-two chunk edge of 4, 8, 16 or 32. Each dimension is in 1 through 2,048. A volume cannot exceed 67,108,864 samples and the complete program must fit the compiler's byte limit. The palette starts with `air` and has 1 through 255 more entries.

A sample is solid when its density reaches 0.5. Initially all samples are zero. `Reef[x, y, z]` reads a `real` in [0, 1]. Writing a positive solid density through brackets selects the first solid material. Use `set` to specify another material. Positions use integer sample coordinates. Distances use lattice spacings. The X coordinate is contiguous, then Z, then Y.

| Operation | Behaviour |
| --- | --- |
| `inside(x, y, z)`, `index(x, y, z)`, `chunkId(x, y, z)` | Check bounds, compute a linear index or get the chunk number. `index` assumes valid coordinates. `chunkId` returns −1 outside. |
| `get(x, y, z)`, `material(x, y, z)` | Return zero outside the volume. |
| `set(x, y, z, value, id)` | Return true only if a sample changed. Reject invalid density, coordinates and palette entries. Omit `id` to use 1. |
| `sample(x, y, z)` | Trilinear interpolation at a continuous position. Outside samples contribute zero. |
| `ball(x, y, z, radius, id)`, `carve(x, y, z, radius)` | Add or remove a sphere. The outermost cells have fractional coverage. |
| `stroke(x, y, z, u, v, w, radius, id)`, `tunnel(x, y, z, u, v, w, radius)` | Sweep a sphere between two points, adding or removing matter. |
| `paint(x, y, z, radius, id)` | Recolour the occupied samples inside a sphere. |
| `ray(x, y, z, dx, dy, dz, limit)` | Return true on a density crossing. Read `hitX`, `hitY`, `hitZ` and `distance` on success. A miss sets `distance` to −1. |
| `detail(step)` | Choose a uniform power-of-two spacing between 1 and the chunk edge. Invalid values return false. A change marks every chunk. |
| `clear()`, `markAll()` | Empty the field, or invalidate all meshes while preserving the field. |
| `mesh(part, style)` | Return a triangle count or −1 on invalid input. The default style is `smooth`. |

Brush operations return the number of changed samples. A zero result also covers invalid arguments. The brush visits its clipped bounding box. Keep the centre and endpoints strictly between −8,192 and 8,192 and the radius in (0, 4,096]. For a paint stroke on the same spot, the first application can change many samples while the second changes none.

A ray advances by 0.25 units and refines the first sign change with ten bisections. The maximum query length is 8,192. A ray that just grazes a thin surface can miss it. Use [block traversal](voxels.md) when every occupied cell must count.

## Read the mesh in a web app

Pass the Veyra module above as `source`. Attach the editable terrain to a Veyra Engine scene and limit each update to four chunks.

```js
import { load, densityVolume } from '@veyra-lang/veyra'
import { TerrainView } from '@veyra-lang/engine/terrain'
import { Scene } from '@veyra-lang/engine/render'

const scene = new Scene()
const vm = load(source)
vm.call('main')
const reef = densityVolume(vm, 'Reef')
const terrain = new TerrainView(reef)
scene.add(terrain.group)

reef.carve(30, 21, 17, 3)
const work = terrain.update(4)
console.log(work.processed, work.pending)
```

Pass a positive budget to `update` and use `pending` to schedule remaining chunks on later frames. Omit the budget to finish all pending work immediately. `terrain.setStyle(1, 2)` switches to the faceted surface and two-unit spacing. `await terrain.glb()` exports the selected geometry with vertex colours. `terrain.dispose()` releases the view's mesh resources.

For another renderer, call `reef.mesh(part, 2, true)`. The last argument requests an owned copy. Omitting it borrows views into the current extraction buffers. `positions` and `normals` contain three 32-bit floats per vertex. `materials` holds a palette index per vertex. `indices` holds three signed 32-bit vertex indices per triangle. All indices are non-negative. Block and faceted renderers can compute a normal per triangle. Consume the sample buffers as read-only views. Direct host writes bypass invalidation and occupancy accounting.

## Why a border edit affects more than one chunk

A surface vertex depends on the eight density samples at a cube's corners. Adjacent chunks derive a shared vertex from the same samples in the same order. Only one chunk emits a given pair of triangles. A change in the interior at step 1 marks one chunk. At a shared corner it can mark eight. The dependency radius grows when the sample spacing grows.

The implementation uses a [surface nets approach](https://docs.rs/fast-surface-nets/latest/fast_surface_nets/fn.surface_nets.html). It averages edge crossings inside a cell. It uses no iterative relaxation or feature reconstruction. One vertex per cell cannot preserve every sharp corner or ambiguous topology. A uniform step avoids seams between different resolutions. Independently mixing levels on adjacent chunks requires an additional transition scheme.

For a chunk edge `s`, the scratch space has at most `(s + 1)³` vertices and `18 × (s + 1) × s²` indices. Inspect the exact payload, alignment and page count with `veyra inspect`. The [Veyra implementation](https://github.com/veyra-lang/labs/blob/main/src/standard/volume.vey) and [boundary tests](https://github.com/veyra-lang/labs/blob/main/tests/volume.test.mjs) cover partial chunks, outward winding, full and empty borders, holes, rewinds and re-extraction after an interrupted build.
