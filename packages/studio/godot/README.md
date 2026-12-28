# VeyraBinding in Godot

Import `project.godot` in Godot 4.8 on the same OS and architecture used for the build. Press F6 on `main.tscn` or F5 to run. The extension is native code. Run only a build from a trusted source.

On a newly generated project, the builder has already listed the extension in `.godot/extension_list.cfg`. If your checkout excludes `.godot`, open the editor normally once and allow the initial scan to complete before using headless commands. Rapid editor shutdown during first discovery can interrupt [extension documentation generation](https://github.com/godotengine/godot/issues/111048). Keep the extension list of an existing project intact.

The `source` directory contains the project input, C11 emitted by Veyra, the generated method list in `api.json` and the C binding. The Godot header in this folder carries the Godot license. The other Veyra project files use the accompanying MITNC license. Project-specific artwork and code keep their original terms.

## Use a function

For a project built from a .vey file, put `var vm := VeyraBinding.new()` in a script. Call the public functions with the prefix `vy_` and pass all the arguments, including any with a Veyra default. Read `vm.status()` immediately afterwards. Zero means success. On failure check `vm.error_line()` and `vm.error_column()`, then call `vm.restart()`. A return value of zero alone cannot distinguish a valid answer from a failed call.

Use `read_NAME()` to get a copy of a fixed buffer. `write_NAME(data)` accepts a PackedFloat64Array with exactly the declared length. It validates the entire input before changing the first element. Fields and non-ASCII names use an encoded spelling shown in `api.json`.

## Run a game

A game project exposes `step(command)` and `frame()`. In the generated player press R to restart and P to pause. Space jumps in a stage. The first nine frame numbers give the tick, outcome, width, height, ticks per second and counts for values, nodes, shapes and events. Values follow, then five numbers per node, sixteen per shape and ten per event. See `source/methods.inc` for the exact order. The returned array belongs to Godot.

A 3D stage can use editable Godot meshes. Run `godot --headless --path . --script assemble.gd` after import, then open `geometry.tscn`. The top-level parts are simulation pivots. Move or recolour their children. Additional scenery can be added below the root. Keep the names of the pivots intact. A dynamic stage without that file builds the same meshes directly from `stage.vmesh` at startup.

For a recording, run `godot --headless --path . --script verify.gd` after the first import. It checks the original final values and compares groups of 128 commands against individual updates. The player script and scene are editable. A change to the way the game looks need not change its replay.

## Move or rebuild

Keep the extension and the `bin` directory together. Rebuild the extension on every target OS and CPU. For a release export, include `*.vdata` and `*.vmesh` in the non-resource file filter. Supply the correct native library and platform signing for your target. The generated library is for local development.
