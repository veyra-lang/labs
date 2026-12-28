# Editing a Veyra game

Preserve the requested gameplay, the documented event order and stable object IDs unless the task changes them. Use the existing scene and rules before inventing a new controller.

## Find the editable inputs

- Change callbacks and add Veyra tests in `rules.vey`. This file takes precedence over the script saved inside `scene.json`.
- Change positions, object dimensions, parent links, animation keys and event actions in `scene.json`. The stage requires exactly one player. Its clock runs at 120 ticks per second.
- For existing artwork, replace `assets/<id>.glb` or `assets/<id>.png` under the same ID and format. The build uses the embedded copy when that file is absent. Shared IDs affect every attached instance. Keep the scene self-contained.
- Address a specific object by its generated name in rules. For a node with ID `first`, use `object == OBJ_first` or `item[OBJ_first].x`. Escape every underscore as `__` and every dash as `_h`. Studio reserves the `OBJ_` prefix. A missing object reports G1001. Moving a row changes its number.
- The built-in callbacks are `onStart()`, `onStep()` and `onEvent(event: int, object: int)`. They return no value. Visual event actions run before the corresponding script callback.
- The root `index.html`, `game.vey`, `game.wasm`, `generated/` and any `playthrough.vey` reflect the export. Editing them does not update the current build inputs. Read `README.md` for the file map.
- The `desktop/` folder holds generated C11 sources and the Mac window, renderer and mesh resources. Rebuild the generated files from the editable inputs. Keep `stage.metal` and `scene.zlib` beside the executable when testing the Mac player.
- A full `replay.json` includes the recorded level. Its compact companion `recording.json` includes only the input sequence and final observations. The project tests always run against the current editable inputs.

## Check the change

Run `npm test` before and after the edit. The command starts the current level and runs its Veyra tests. If `replay.json` exists it also applies those recorded inputs to the current level and compares every recorded final-state field. A score or position difference needs an explanation. Keep the original recording available. When a gameplay change intentionally invalidates it, document the difference and capture a fresh playthrough in Studio.

Use `npm run preview` to compile the current game with the original player and open `dist/index.html`. The tests, preview and desktop generation use the included compiler before any dependency installation. For player or renderer edits, install the pinned dependencies and run `npm run build`. Check the changed scene, relevant controls and at least one failure path. Open `dist/stage.json` in Studio for the merged scene, rules and artwork. Report concrete test results and any checks that could not run.

For a desktop change, run `npm run build:desktop` and `make -C desktop check`. To test a returned compact recording without replacing the original, use `npm test -- --recording returned.json` and `npm run build:desktop -- --recording returned.json`. On macOS, `make -C desktop game` builds the player. A recorded build can then run `./game --verify` from `desktop/`. A failed comparison identifies a difference to investigate before updating any reference.
