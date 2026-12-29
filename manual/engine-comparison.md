# Studio and Godot 4.8

Choose a task that could sink the project. If the task is debugging a jump that worked on Monday and failed on Tuesday, try the replay experiment below. If you need a vehicle with suspension, a level built from a navigation mesh or a console release, prove that workflow in the target engine before committing to a project architecture.

## Try a change that can break a game

1. Open [Orchard run](https://veyra-lang.github.io/veyra/studio/#orchard/en). Choose **Timing** and select the jump. Studio replays the same attempt across a grid of press and release times.
2. Shift both ends of the jump 30 ticks earlier. Try 45 ticks instead. The extra eighth of a second changes a successful crossing into a fall.
3. Choose **First difference** and compare the two states at the same tick. Keep a failing run as a regression case. [Timing](playtesting.md) describes the actual input changes and the limits of the search.
4. Save a recording of the original solution. [Build the native player](desktop.md) or [run it in Godot](godot.md). Check the tick, final score and positions. For the supplied Orchard recording the goal is tick 366, three lights, 500 points and no falls.

This workflow makes sense for a level designer, a programmer or a coding agent. They can all attach the same input sequence to a bug. A recording covers that sequence of actions. It cannot certify every path through a level.

## Compare features by workflow

The coverage below follows the main areas of the Godot 4.8 feature list. The middle column describes features that ship with Veyra. The last column names work that still belongs in a host or another engine. Installing the [Godot bridge](godot.md) does not turn a Godot feature into a built-in Studio feature.

| Area | What you can do with Veyra | When to use another tool |
| --- | --- | --- |
| Platforms | [Export a game](ports.md) to standalone HTML, C11 source or macOS, Linux and Windows players. Prepare a Steam depot. | Verify the actual GPU and input devices on each OS. Store submission, signing and console certification remain separate. |
| Editor | Start in a [browser](studio.md), keep an [offline copy](studio-offline.md) or use the [Mac editor](studio-app.md). Undo edits and inspect a saved run. | Godot has a broader editor plugin model and asset pipeline. |
| Scenes | Group objects and reuse [linked components](prefabs.md). Keep a local edit when the shared component changes. | Stage parent transforms use translation. Use a full scene graph for arbitrary inherited transforms and custom node types. |
| Rendering | Choose a 2D board, WebGL view, software fallback or Metal stage. [Capture frame timings](desktop.md#profile-a-recorded-game). | Choose the final renderer before judging shadows, antialiasing and colour. Pixel identity is not promised across these paths. |
| 2D graphics | Bind shapes, text, sprites and effects to [simulation fields](game-drawing.md). | A general 2D lighting system, deforming sprites or skeletal cutouts need a different renderer. |
| 2D authoring | Edit a game board, [paint a level](tiles.md), try an input and export a test. | Use a full tile-set editor for terrain rules and complex atlas workflows. |
| 2D physics | Run the stage controller or a [particle and constraint solver](bridge.md) for a bridge or cable. | Use a complete rigid-body system for arbitrary joints, contact manifolds and continuous collision detection. |
| 3D graphics | Build [voxel worlds](voxels.md), extract [smooth or faceted surfaces](volume.md), display lit meshes and import [character artwork](assets.md). | For a film-style scene, advanced global illumination, volumetric effects or large production assets, test the host renderer. |
| 3D tools | Set cameras, edit object positions, paint a map and [save editable Godot meshes](godot.md#edit-the-meshes). | Use a content creation tool for rigging, sculpting, UV editing and texture baking. |
| 3D physics | Play stages with moving platforms, jumps, checkpoints, triggers and gates. | This controller does not simulate arbitrary colliders, cars, cloth or ragdolls. |
| Shaders | Write checked [GPU calculations](gpu.md) or [fractals](fractals.md). | A visual material graph and a general shader pipeline still belong to the renderer. |
| Scripting | Compile the same logic to [WebAssembly](wasm.md) or [native code](native.md). Pass a recording to an automated test. | Use a host for files, system APIs, resource lifetimes and general application orchestration. |
| Audio | A host can map a simulation event to a sound supplied by the developer. | Studio has no multibus mixer, spatial audio editor or music sequencer. The example games are silent. |
| Import | Bring in supported PNG, GLB and self-contained glTF assets. [Review the limits](assets.md) before choosing a model. | External image references and full interoperability with DCC applications require a separate pipeline. |
| Input | Record actions, pointer coordinates and touch controls. [Standard browser gamepads](https://veyra-lang.github.io/engine/guide/gamepad.html) can control the rider or courier, with dead zones and pause on disconnect. | Test physical controllers on each browser. Unusual mappings, sensors and haptics need their own adapter. |
| Navigation | The [level pilot](tiles.md) searches for a route and plays it with ordinary movement controls. | Use dedicated navigation and avoidance tools for arbitrary surfaces and moving crowds. |
| Networking | Use [rollback and input prediction](rollback.md), [packet declarations](network.md), a browser host, peer channels or [RPC](relay.md). | The transport alone cannot provide matchmaking, a trusted authority, congestion control for a specific game or worldwide relays. |
| Localisation | Project labels are editable and support Unicode. | Translation catalogues, plural rules, bidirectional text and accessibility checks remain product responsibilities. |
| Windows and OS services | The Mac editor has native file panels, menus and a game builder. Browser projects use web APIs. | A general desktop window manager and platform services are outside the simulation runtime. |
| Mobile | Build [Android and iOS projects](ports.md) with a native C11 player or an offline web view. The Studio fixtures run in the iOS Simulator and an Android framework test. | Check thermal load, input latency, signing and store submission on the target hardware. |
| XR | A host can supply coordinates as input. | Studio has no built-in headset tracking, hand interaction or headset deployment workflow. |
| Interfaces | Keep menus in semantic HTML or [React](react.md) beside the canvas. | The engine has no general in-game widget designer. Provide focus order, accessible names and nonvisual information in the host. |
| Animation | Use [motion curves](motion.md) and supported skeletal clips. A replay can seek directly to a pose. | The native stage uses a fixed pose for an imported clip. Advanced animation trees, inverse kinematics and retargeting need a host. |
| File formats | Keep editable JSON, source files, a recording, a single HTML build or native C sources. | Imported data still has schema and size limits. Use versioned migrations for long-lived saves. |
| Automation and profiling | Export tests, compare two versions, capture the same frames, measure simulation and drawing separately. | Video editing, audio sync and general-purpose profiling need external tools. |

## Where the performance result applies

The [Godot study](https://veyra-lang.github.io/veyra/benchmarks/godot.html) runs two Veyra extensions and a typed GDScript implementation in one exported application. Use **One call per hit** to see how expensive a small native call can be. Switch to **All hits in one call** to keep the arithmetic in the same runtime as the inputs. The last row includes copying the input and result.

The [language benchmark](performance.md) measures different work. Its Rust column compares compiled loops. Neither chart measures an entire engine against another engine. For an actual game, replay a representative level, compare the cost of drawing with the cost of the rules, then repeat on the slowest device you intend to support.
