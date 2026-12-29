# Use your own artwork

Start with a PNG of a character on a transparent background. Pick a small one with the feet close to its bottom edge. Open [Orchard run](https://veyra-lang.github.io/engine/studio/index.html#orchard) and stop play.

1. Select **Pip** in the scene tree. On a phone, open **Scene** first.
2. In **Inspect** choose **Use PNG, GLB or glTF**, then choose the file button with the same label. Pick a local PNG. Pip keeps the same controls, jump height and collision box.
3. Choose **Play** and run to the first light. If the feet appear above the ground, crop transparent padding from the image. Use **Artwork** and **Replace** to try the revised file.
4. Choose **Export** and **Snapshot** for a PNG of this view, or **Play offline** for the game. Open the saved HTML file with the network disconnected. The character travels with the level.
5. Choose **Editable scene** to keep building. **Restore original** in the inspector returns just the selected object to its built-in appearance.

## Replace the player artwork with an agent

> Give Pip the supplied PNG in Orchard run. Keep the collision box, controls and jump height. Replay all 366 ticks and verify three lights and 500 points. Save a frame of the jump and the editable scene.

## Try an animated hero

Open [Orchard run](https://veyra-lang.github.io/engine/studio/index.html#orchard) in the scene editor. You can try the built-in character without preparing any art.

1. Select **Pip** and choose **Use PNG, GLB or glTF**, then **Try an animated hero**. A harbour tern appears with a canvas satchel, scarf and four movements.
2. Select **Idle**, **Run** and **Air** in the preview. Use **Play** to start a paused preview. Drag the time slider to inspect a pose. **Turn** changes only the preview angle.
3. Choose **Use as hero** and press **Play** in Studio. Move right with D or the on-screen arrows. Hold jump near the first gap. The bird switches from **Lookout** to **Run** on the ground and **Glide** in the air. Its collision box and jump rules match Pip's.
4. Pause and move Studio's timeline back across the jump. The wings return to their earlier pose. Stop play, reopen **Edit animation** and try **Signal** as the default. The other movements stay assigned to running and jumping.
5. Choose **Save GLB** in the animation inspector to download the character with its skeleton and all four clips. **Export → Play offline** saves a complete browser game with the model inside.

A clip is a set of movements stored in the model. A skeleton is a group of joints that move the mesh. Each weight controls how much one joint moves a particular vertex. The tern uses 14 joints, including moving feet, wings, a head and a scarf. Its downloadable file goes through the same importer as your own work.

## Place a model

Open **Artwork** and choose **Import PNG, GLB or glTF**. You can also drop one file onto the canvas. A new item enters the scene as scenery. The player can walk through it. To give a platform a new surface, select the platform first and use **Apply to selection** on a file in **Artwork**.

Studio preserves the original proportions. It fits the unrotated model inside the object's dimensions and applies the **Scale** multiplier. A scale of 1 uses the fitted size. A larger multiplier can extend beyond the collision box. Rotation keeps that size. The inspector uses degrees, from −360° to 360°, and accepts scales from 0.05 to 12.

The position of a platform marks its top. Its artwork hangs below that surface. Other objects rest on their base. A side view uses one angle for a flat PNG. A GLB has three axes of rotation. When you select artwork on the canvas, empty pixels in a transparent sprite let you reach objects behind it. The game still resolves contact against the node's original bounds.

Pick **Animate** to move an object along a path. You can also put a model and a label in the same group, then animate their parent. A group has no appearance of its own. See [moving platforms](studio.md#draw-a-moving-platform).

## Choose a model animation

When an imported file contains clips, Studio opens a preview before adding the model. **Apply** places it with the chosen settings. **Use still** places it in its original resting shape. **Cancel** leaves the scene alone. You can also use **Edit animation** or **Enable animation** later.

| Setting                      | What changes                                                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Default clip                 | Select the movement used whenever another player action is not assigned.                                                                                |
| Running and In the air       | Player only. Choose a clip for each state or leave it at **Use default**. The first frame always shows the default clip before the first contact check. |
| Face the direction of travel | Turn the player's local positive Z direction toward horizontal motion. At rest the model uses its authored orientation.                                 |
| Loop                         | Repeat from the beginning.                                                                                                                              |
| Out and back                 | Reverse at each end.                                                                                                                                    |
| Once                         | Play once, then keep the last frame.                                                                                                                    |
| Hold pose                    | Keep the selected frame for the whole game. A held pose works in the native build too.                                                                  |
| Speed                        | Scale playback from 0.1 to 4 times normal speed.                                                                                                        |
| Set start                    | Use the moment selected on the slider as an offset in seconds. **Reset** clears the offset.                                                             |
| Disable                      | Keep the imported artwork in its original resting shape.                                                                                                |

The editor preview has its own clock. During play each clip uses the simulation clock at 120 ticks per second. A switch between actions takes the target clip's phase at the current game time. It does not restart at every footstep. This also means a late switch to a short clip set to **Once** can show its last frame immediately. A clip changes the visual mesh. To change where a platform carries the player, give the platform a movement path.

The browser game and the editable archive preserve live animation. The Metal player uses fixed model geometry. Pause at a suitable frame and select **Export → Desktop project with fixed poses**. Studio makes a separate desktop archive with the sampled poses listed in `desktop/POSES.json`. Its models keep their authored orientation. The character still runs and jumps under the same game rules. Your original project stays animated. A full web archive for a live clip includes a native build note in `desktop/BUILD-NOTE.txt`. Choose **Hold pose** or disable motion on all imported models before running a native build directly.

## Manage shared files

| Action             | Result                                                                                                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Place              | Add a new scenery object that uses the file.                                                                                                                                                                                         |
| Apply to selection | Keep the selected object's behaviour and give it this appearance.                                                                                                                                                                    |
| Duplicate          | Make an independent object with a reference to the same file.                                                                                                                                                                        |
| Replace            | Update all objects that refer to this file. The inspector retains each object's rotation and scale. Animated files reconnect uniquely named clips if their order changes. Keep anonymous or repeated clip names at the same indices. |
| Restore original   | Remove the appearance override on one object. Keep the file available.                                                                                                                                                               |
| Remove file        | After confirmation, restore every attached object to its built-in appearance and remove the file from this scene. Undo can recover the change while it remains in history.                                                           |
| Save original file | Retrieve the imported PNG or GLB bytes, including embedded metadata. A text glTF is available as the packed GLB.                                                                                                                     |

A [linked component](prefabs.md) carries the artwork, clip selections and event bindings for its parts. Clip settings travel together with the artwork and fitting angles when you update another copy. A saved group carries the files its objects use. Pasting into another scene reuses matching artwork and gives unrelated files distinct IDs. Up to 20 groups fit in the list. Large groups may remain available only in the current tab. The editor warns you when a group could not be saved to browser storage. Download an editable scene before closing the tab.

Undo and redo share a limit of 90 revisions. The editor also discards distant revisions when the estimated metadata reaches 4 MiB or unique archived file strings reach 12 MiB. Moving a tree or duplicating a sign reuses the file contents. Local draft recovery depends on the browser's available storage.

## Prepare a file

For sprites, export a static, non-interlaced PNG with eight bits per channel. RGB, grayscale, indexed colours and transparency are supported. Indexed and grayscale images also accept one, two or four bits. Flatten animated PNGs to a single frame.

For models, export a self-contained glTF 2.0 file. A binary `.glb` stores its geometry and PNG textures in the binary chunk. In a text `.gltf`, embed every binary buffer and PNG image as base64 data. Studio packs that document into a GLB locally. A model referencing separate `.bin` files, external images or remote addresses is rejected.

Triangulate the geometry and include a default scene containing all the joints and animated nodes. Studio supports a subset of [Khronos glTF 2.0](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#animations). You can animate translation, rotation and scale using step, linear or cubic spline interpolation. Quaternion rotation follows the shortest arc for linear tracks. Each track needs strictly increasing non-negative timestamps in seconds, with bounds on the time accessor. Use up to two sets of four joint indices and weights per vertex. A vertex's positive weights must point at distinct joints and sum to one. Keep the joint order consistent with the inverse bind matrices. Morph targets, sparse accessors and compression extensions are unsupported.

The 3D view uses vertex colours, normals, tangents, the first two UV sets, base colour, metallic and roughness values, emission, normal and occlusion maps, alpha modes and double-sided materials. It accepts `KHR_materials_unlit` and `KHR_texture_transform`. External references, script fields and other extensions are rejected. The software view uses simpler lighting and displays a depth-tested projection. Transparent layers and surface reflections can look different there.

| Limit                                    | Amount                                                                                                                            |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Original file                            | 6 MiB                                                                                                                             |
| Files per scene                          | 16, up to 10 MiB of original data and 2 MiB after packing                                                                         |
| Plain scene                              | 6 MiB                                                                                                                             |
| Studio project with linked components    | 8 MiB                                                                                                                             |
| PNG dimensions, including model textures | 2,048 pixels per side, 4,194,304 pixels across the scene                                                                          |
| One GLB                                  | 160,000 vertices, 100,000 triangles, 256 parts and 128 materials                                                                  |
| Model metadata                           | 512 KiB after packing embedded resources. Up to 256 nodes and 32 hierarchy levels                                                 |
| Text glTF                                | Up to 32 embedded buffers and 16 PNG images                                                                                       |
| Skinning                                 | 16 skins per file, 128 joints per skin and 8 weights per vertex                                                                   |
| Animation                                | 32 clips of up to one hour, 512 channels and 65,536 keys per file                                                                 |
| Placed model clips and held poses        | 64 objects, 160,000 vertices, 100,000 triangles, 4,096 nodes and joint transforms, 4,096 active tracks and 12 MiB of pose buffers |
| All stored models                        | 300,000 vertices and 24 MiB of decoded geometry                                                                                   |
| Placed objects, counting duplicates      | 400,000 triangles and 1,024 mesh parts                                                                                            |

The **Packed into scene** meter tracks compressed bytes. A small compressed file can still exceed the pixel or triangle limit. Resize textures, simplify geometry, remove unused files or share one file between copies. The importer checks declared dimensions and storage sizes before decoding. It stops a compressed stream if it exceeds the expected output.

## Use files in code

The scene holds an optional `assets` array. The object's `asset` is a stable ID. A scene without artwork needs neither property. Each file stores its ID, original name, kind, byte count and compressed data. No path or download is required to restore the file.

```js
import { readFile } from 'node:fs/promises'
import { sampleScene, Stage } from '@veyra-lang/engine'
import { assetBytes, assetInfo, importAsset } from '@veyra-lang/engine/assets'

const level = sampleScene('empty')
const sprite = importAsset(await readFile('skipper.png'), {
  id: 'skipper',
  name: 'skipper.png',
})
level.assets = [sprite]
const player = level.nodes.find(node => node.kind === 'player')
player.asset = sprite.id
player.scale = 1.1

const game = new Stage(level)
console.log(assetInfo(sprite).width, assetBytes(sprite).length)
console.log(game.level.nodes.find(node => node.kind === 'player').asset)
game.dispose()
```

## Control clips from code

Download the tern from the example above. This example starts a game, samples its running pose and keeps a fixed copy of that pose for reuse. Animated files use zero-based clip indices. A text `.gltf` input needs its original filename in the import options so the importer can pack the embedded data.

```js
import { readFile } from 'node:fs/promises'
import { sampleScene, Stage } from '@veyra-lang/engine'
import {
  importAsset,
  assetInfo,
  decodeAsset,
  createPose,
  modelFrame,
  frozenClip,
} from '@veyra-lang/engine/assets'

const file = importAsset(await readFile('harbour-tern.glb'), {
  id: 'tern',
  name: 'harbour-tern.glb',
})
const info = assetInfo(file)
console.table(info.clips)

const level = sampleScene('orchard')
level.assets = [file]
const actor = level.nodes.find(n => n.kind === 'player')
actor.asset = file.id
actor.clip = { index: 0, moving: 1, airborne: 2, face: true }
const game = new Stage(level)
for (let i = 0; i < 30; i++) game.step(2)

const state = game.state
const frame = modelFrame(info, actor.clip, state.tick, state)
const model = decodeAsset(file)
if (model.kind === 'glb') {
  const pose = createPose(model)
  pose.seek(frame.index, frame.seconds)
  console.log(pose.parts[0].attrs.POSITION.slice(0, 3))
}
const held = frozenClip(info, actor.clip, state.tick, state)
console.log(held)
game.dispose()
```

`createPose` allocates reusable arrays for one independently playing model. A later `seek` overwrites its position, normal, tangent and triangle order arrays. Copy those arrays to preserve an earlier frame. UVs, colours and materials are shared and should be treated as read-only. `pose.rest()` restores the imported resting shape.

For a temporary change during play, call `view.setClip(actor.id, { index: 3, mode: 'pingpong' })` on a configured `StageView`. Call `view.setClip(actor.id, null)` to disable motion. Calling `view.setup(game)` again restores the scene's saved settings. These view changes leave the simulation and its recorded inputs untouched. Store a clip on the scene node before creating a new stage when it should survive a save or replay.

When you replace a file in your own tools, use `remapClip(node.clip, assetInfo(oldFile), assetInfo(newFile))` to match uniquely named movements even if their order changed at export. Keep the old scene until you have validated all its references. The editor and the downloaded project build use this check automatically.

## Rebuild with local files

In an exported project, `assets/skipper.png` is an editable copy. Keep the ID and extension when replacing a file there. The Node build reads the loose file first and falls back to the embedded copy when it is absent. Run `npm test` and `npm run build`, then open `dist/stage.json` in Studio for the merged result. A file you share may include embedded source metadata. Remove private metadata before import.
