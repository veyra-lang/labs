# Use Veyra in Godot

Start with one calculation. Keep the scene, sounds, controls and menus in Godot. Veyra compiles a native class you can call from GDScript. If you already built a game in Studio, you can also bring across its simulation, artwork and a recording.

See [Studio and Godot 4.8](engine-comparison.md) for a feature comparison and a practical editing test.

## Build a function

Use a 64-bit Godot 4.8 editor, a C11 compiler available as `cc` and [Veyra Studio](https://veyra-lang.github.io/veyra/install/#studio). The builder calls the local editor to generate its own interface header and checks the expected method signatures. It never needs a copy of the Godot source tree.

Save the following program as `damage.vey`.

```veyra
buffer hits: int[4]

pub fn apply(armour: int) -> int {
    var total = 0
    for i in 0..hits.len {
        total += max(0, hits[i] - armour)
    }
    return total
}

test "armour absorbs weak hits" {
    hits[0] = 8
    hits[1] = 2
    hits[2] = 7
    hits[3] = 0
    assert apply(3) == 9
}
```

```sh
npx veyra test damage.vey
npx veyra-studio build damage.vey --godot godot --class Damage -o arena
```

Use a new output directory. Replace the second `godot` with the path to your editor executable if it is outside your command path. On a Mac the executable is usually inside the application.

```sh
npx veyra-studio build damage.vey --godot /Applications/Godot.app/Contents/MacOS/Godot --class Damage -o arena
```

Open `arena/project.godot`. Press F5 to see the generated function inspector. Fresh buffers contain zeroes. The test data belongs to the test and never becomes the starting state of the game.

## Call it from a scene

Add this script to an empty Node and run the scene. The four hits lose three points each, capped at zero. The first hit contributes five and the third contributes four.

```gdscript
extends Node

var damage := Damage.new()

func _ready() -> void:
    var hits := PackedFloat64Array([8, 2, 7, 0])
    if not damage.write_hits(hits):
        push_error("Could not load the four hits")
        return
    var lost := damage.vy_apply(3)
    if damage.status() != 0:
        push_error("Simulation stopped on line %d" % damage.error_line())
        return
    print(lost)
```

A project with several independent battles can create several instances. Each instance has its own buffers and globals. Use one owner per instance. Never step the same state concurrently from different threads.

To reuse the extension in an existing game, copy `veyra.gdextension` and its `bin` directory together into a new subdirectory of that game. The library path is relative to the extension file. Let the editor discover it. Keep the project's own extension list and scripts. Use a distinct class name for every module. Restart the editor after replacing a loaded library.

## Inspect data

The generated `source/api.json` lists the actual method names, parameter types, default values and channel lengths. Ordinary ASCII names keep their spelling. A dotted field or Unicode identifier gets an encoded method name alongside its original `source`.

| Method | Contract |
| --- | --- |
| `vy_NAME(...)` | Call a public Veyra function. Supply every argument. GDScript does not apply the Veyra defaults. |
| `state_NAME()` | Read a scalar state value. |
| `read_NAME()` | Copy a fixed buffer to a new PackedFloat64Array. A later call will not mutate this copy. |
| `write_NAME(data)` | Check the length and numeric range of the entire array before writing. A failed transfer leaves the buffer intact. |
| `status()` | Check the last call or input transfer. Zero means success. A zero return from a computation can also be a valid answer. |
| `error_line()` and `error_column()` | Locate a runtime fault. A bad argument in the host has no Veyra source location. |
| `restart()` | Restore the instance's initial values after an error or between matches. |

A `real` argument rounds to single precision. A `double` retains double precision. An integer must fit in the signed 32-bit range. Packed Boolean input uses zero and one. A variable-sized collection cannot be exported as a fixed channel. Put the data to exchange in bounded buffers.

For a real chart, build [traffic.vey](https://github.com/veyra-lang/labs/blob/main/examples/traffic.vey) as a second project. Enter `120 731`, click **Run** and select `recent`. The graph shows the two waves of requests. The output should be 38. Compare that with [the same run in the browser](scans.md).

## Keep the loop in one place

[One call or 4,096?](https://veyra-lang.github.io/veyra/benchmarks/godot.html) measures two ways of scoring the same batch. Compare the first two rows, then compare the last two to see the cost of copying data between the engine and a native module.

The default extension resets an execution budget of three million units at each public function call. The native compiler charges entries, loop steps and certain bulk operations. `--budget 0` removes metering for trusted kernels. Both builds retain bounds checks. Metering cannot isolate a native library from its host. Load only trusted projects and binaries.

## Move a complete game

Save [a Studio recording](desktop.md) as `play.json`. A saved stage, board or game with no recording works too. A recording carries expected final values as well as inputs, which makes the move easier to check.

```sh
npx veyra-studio build play.json --godot godot -o game
cd game
godot --headless --import
godot --headless --script verify.gd
```

Open `project.godot` and run the game. Choose **Replay**, pause at a jump and drag the timeline. **One tick** advances a single step. Press a movement key to take control from this point. **New run** clears this attempt. Resetting an instance leaves the saved recording intact.

The check plays individual commands in one instance and groups of 128 in another. It compares all the values, positions, visible shapes and active effects returned at the group boundaries. At the end it checks the saved observations from Studio. A mismatched recording fails even if the player reaches the goal.

## Edit the meshes

For a stage project run the next command in the new Godot project once.

```sh
godot --headless --script assemble.gd
```

Open `geometry.tscn`. A node named `Part0001` is a pivot controlled by the simulation. Select its mesh child to change its material or offset. The level loads the edited scene on its next start. Changes to a visual mesh do not update a collision box. Edit level geometry in Studio and rebuild when the playable surface changes. The assembler refuses to overwrite an existing geometry scene.

The generated player uses Godot materials, lights, shadow maps and a water shader. Its pixels can differ from WebGL or Metal. A skeletal clip needs a held pose in the native export. See [using your own artwork](assets.md). Board effects are drawn in GDScript. The exporter carries the game rules as a native library. It does not convert Veyra collision rules into editable Godot physics nodes.

## Ship a local build

The macOS builder writes a preset for the current processor. Install the matching [Godot export templates](https://godotengine.org/download/archive/4.8-stable/). From the game's directory, export a locally signed application and check its saved run without opening a window.

```sh
godot --headless --export-release macOS ../Garden.app
../Garden.app/Contents/MacOS/Veyra --headless -- --verify
```

An exported game uses the engine's bundled runtime and the native extension. It needs neither Node.js nor WebAssembly at launch. The supplied preset uses local signing. Before public distribution review [Godot's macOS export guide](https://docs.godotengine.org/en/4.8/tutorials/export/exporting_for_macos.html) and [licence requirements](https://docs.godotengine.org/en/4.8/about/complying_with_licenses.html). **Licences** shows the Veyra terms and the engine's licence and component notices. Add the notices for your own assets.

This integration was exercised on macOS ARM64. The builder chooses a host-specific filename for Linux and Windows, but these desktop exports have not been tested there. A library for one platform does not run on another. Browser games use the separate [WebAssembly export](studio.md).

## First import on a build server

New projects contain a small `.godot/extension_list.cfg` so the editor can see the class before scanning scripts. If a checkout omits this folder, open the editor normally once and allow the scan to finish. A fresh extension scan followed by immediate headless shutdown reproduced a crash in Godot 4.8. The symptoms match [Godot issue 111048](https://github.com/godotengine/godot/issues/111048). The generated list avoided the failure in the clean builds here.

For the native interface itself, see [Godot's GDExtension overview](https://docs.godotengine.org/en/4.8/engine_details/engine_api/gdextension/what_is_gdextension.html) and [the binding source](https://github.com/veyra-lang/labs/tree/main/packages/studio/godot).
