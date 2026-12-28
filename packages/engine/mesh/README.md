# Portable scene meshes

Bake Studio artwork into a native triangle stream in Node.js, a browser or a worker. The converter builds the same meshes as the WebGL scene view and reads their buffer attributes on the CPU. It never requests a graphics context or a document.

```js
import { sampleScene } from '@veyra-lang/engine'
import { bakeScene, vertexStride } from '@veyra-lang/engine/mesh'

const { vertices, parts, textures, palette } = bakeScene(sampleScene('orchard'))
console.log(vertices.byteLength / vertexStride / 3, parts.length) // 25128 28
console.log(textures.length, palette.backdrop) // 0 classic
```

Pass a valid `veyra.scene.1` document or its JSON string. The returned data is independent of the scene and of later bakes. Upload the vertices once. Update transforms and visibility from the simulation on each frame. The side-view template uses the same three-dimensional models in this export.

The native stream stores a single pose of imported GLB artwork. A live clip causes a descriptive error. Choose **Hold pose** in Studio or use `frozenClip` to sample a desktop copy of your scene. This leaves the original game animated.

```js
import { assetInfo, frozenClip } from '@veyra-lang/engine/assets'
import { bakeScene } from '@veyra-lang/engine/mesh'

function bakeFrame(game) {
    const level = game.level
    const state = game.state
    for (const node of level.nodes) {
        if (!node.clip) continue
        const file = level.assets.find(asset => asset.id === node.asset)
        node.clip = frozenClip(assetInfo(file), node.clip, state.tick, state)
    }
    return bakeScene(level)
}
```

A held pose preserves vertex movement at the sampled instant. The desktop game still moves the object through the scene and uses the model's authored orientation.

## Vertex stream

Vertices form a non-indexed triangle list in little-endian order. One record takes 40 bytes. A native host should read packed words by byte offset. A native vector type with four-word alignment can introduce unwanted padding.

| Byte offset | Encoding      | Meaning                                                                 |
| ----------- | ------------- | ----------------------------------------------------------------------- |
| 0           | Three float32 | Local position, X Y Z                                                   |
| 12          | Three float32 | Unit surface normal                                                     |
| 24          | Two float32   | Base colour UV after coordinate channel selection and texture transform |
| 32          | Four uint8    | sRGB red, green, blue and straight alpha                                |
| 36          | One uint32    | Index in `parts`                                                        |

The colour combines the linear material and vertex tints before sRGB encoding. If lighting in linear space, decode the tint and texture RGB before multiplying them. Alpha is linear. Untextured vertices have UV (0, 0). The exporter preserves winding and skips triangles that collapse to zero area in the stored coordinate precision. A part with no usable triangles fails.

## Draw ranges

Each entry in `parts` supplies `first` and `count` in vertices. `node` is the index in `ordered(level)`, matching the game arrays. An invisible group still occupies its usual node index. The geometry excludes the water surface, contact shadow, selection markers and editor grid. The native host draws these separately.

Begin with the position stored in the simulated node. For the player, use the live player position. A static `root` includes the fitted transforms of any imported model. Other roles have an `origin` in the local coordinates of their parent. Apply the origin once. The sample renderer in `render3.mjs` defines the frame poses.

| Role                             | Parent and animation                                                                                     |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `root`                           | Node. Includes static parts of objects with moving features.                                             |
| `body`                           | Player heading. Apply the changing vertical displacement and body tilt.                                  |
| `leftFoot`, `rightFoot`, `scarf` | Body. Feet retain their horizontal offsets and move in opposite phases. The scarf rotates at its collar. |
| `light`, `flag`                  | Node. The animated local height replaces the rest height.                                                |
| `portal`, `rotor`                | Node. Rotate about the saved pivot. Show the inner portal only after collecting the required lights.     |
| `shore`, `boats`                 | World, with node −1. Only included for the classic backdrop. The boats bob with the water.               |

A PNG or a GLB on a player uses a static `root` that follows the player position. Built-in articulated body parts are omitted for a custom appearance. The `palette` is the selected backdrop and six resolved scene colours. A city skyline or drafting table is a host-painted background.

## Materials and textures

`texture` is an index in `textures` or −1. Each texture has width, height, a top-row-first RGBA8 `pixels` array with sRGB colour and straight alpha, and two GL sampler constants. `wrapS` and `wrapT` use 33071 for clamp to edge, 33648 for mirrored repeat, or 10497 for repeat. Apply wrapping after interpolating UVs. Duplicate instances share the same texture index.

`unlit` selects the unlit shader. `metal` and `rough` are scalar factors. `emissive` contains linear RGB. `double` enables both sides. Test the final alpha against `cutoff` before applying `blend`. The current stream carries the base colour image. Additional glTF normal, metallic-roughness, occlusion and emission maps and sampler filtering choices remain outside this format.

## Limits

The converter checks the scene's normal file, geometry and texture budgets first. Expansion into non-indexed geometry has an additional ceiling of 400,000 input triangles across all copies and scenery, or 48,000,000 bytes of vertices. This includes the harbour when enabled. Up to 2,048 parts and 512 image and wrapping combinations fit, subject to a combined 4,194,304 RGBA pixels. Repeated textures share storage. If a level exceeds a limit, simplify meshes, reduce instance counts or choose a backdrop without harbour geometry.

Run `node --test tests/mesh-bake.test.mjs` from the repository root to verify vertex layout, character and prop poses, colour conversion, texture transforms, duplicated sprites, degenerate geometry and limits.
