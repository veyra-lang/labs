import { put, pretty, template, license } from './common.mjs'

// A real UBT module ships the same C simulation as the standalone targets.
// The same host can feed Unreal actors directly or upload BGRA frames on demand.
export function unreal(dir, input, code, bundle) {
  const top = 'Plugins/VeyraGame/'
  const source = top + 'Source/VeyraGame/'
  const api = code.meta
  const actions = api.actions.map((a, i) => ({
    bit: 1 << i,
    name: a.id ?? ['left', 'right', 'up', 'down', 'jump'][i],
    keys: a.keys,
  }))
  const values = api.values.map((v, index) => ({ index, name: v.id }))
  const nodes = api.nodes?.map((node, index) => ({ index, id: node.id, kind: node.kind })) ?? []
  const layers = api.graphics?.map((g, index) => ({ index, id: g.id, kind: g.kind })) ?? []
  put(
    dir,
    top + 'VeyraGame.uplugin',
    pretty({
      FileVersion: 3,
      Version: 2,
      VersionName: '2.0',
      FriendlyName: 'Veyra Game',
      Description: 'Veyra simulation and Blueprint access for ' + input.name,
      Category: 'Gameplay',
      CanContainContent: false,
      Modules: [{ Name: 'VeyraGame', Type: 'Runtime', LoadingPhase: 'Default' }],
    }),
  )
  put(dir, source + 'VeyraGame.Build.cs', template('VeyraGame.Build.cs'))
  put(dir, source + 'Public/VeyraGameComponent.h', template('VeyraGameComponent.h'))
  put(
    dir,
    source + 'Private/VeyraGameComponent.cpp',
    template('VeyraGameComponent.cpp').replace(
      '@@PILOT@@',
      String(nodes.find(n => n.kind === 'player')?.index ?? -1),
    ),
  )
  put(
    dir,
    source + 'Private/VeyraGameModule.cpp',
    '#include "Modules/ModuleManager.h"\nIMPLEMENT_MODULE(FDefaultModuleImpl, VeyraGame)\n',
  )
  put(dir, source + 'Private/VeyraHost.h', template('VeyraHost.h'))
  for (const [name, data] of Object.entries(bundle.resources))
    put(dir, top + 'Content/' + name, data)
  for (const [name, data] of Object.entries(bundle.files))
    put(dir, source + 'Private/Generated/' + name, data)
  put(dir, top + 'LICENSE', license())
  put(
    dir,
    top + 'Bindings.json',
    pretty({
      name: input.name,
      projectSHA256: input.hash,
      abi: 65536,
      recordedTicks: input.recordedTicks,
      actions,
      values,
      nodes,
      layers,
      hz: api.hz,
      width: api.width,
      height: api.height,
    }),
  )
  put(dir, 'Tests/Host.cpp', template('UnrealTest.cpp'))
  put(dir, 'Tests/run.sh', template('unreal-check.sh'), true)
  const pilot = nodes.find(n => n.kind === 'player')
  const controls = input.stage ? 2 : (actions[0]?.bit ?? 0)
  const example = pilot
    ? `FVector Location;
bool bEnabled, bActive;
if (Game->ReadNode(${pilot.index}, Location, bEnabled, bActive) && bEnabled)
    SetActorLocation(Location);`
    : `double Value;
if (Game->ReadValue(0, Value))
    UE_LOG(LogTemp, Display, TEXT("First observation %g"), Value);`
  put(
    dir,
    'README.md',
    `# Unreal Engine integration

Use Unreal Engine 5.4 or newer. Copy Plugins/VeyraGame into your C++ project's Plugins directory. Enable Veyra Game, regenerate project files and rebuild the Editor target. Add "VeyraGame" to your game module's dependency list before calling it from C++. Add a Veyra Game Component to one actor. It owns one simulation and advances at ${api.hz} ticks per second.

Use Set Controls from Blueprint. The low bits map to actions in Plugins/VeyraGame/Bindings.json. A zero input releases the keys. Board pointers use a top-left origin and normalised coordinates. Use Read Value, Read Node and Read Shape to drive your own actors or widgets. The simulation owns the rules. Unreal supplies input and audio.

## Display the whole game on a surface

1. Add an Image to a Widget Blueprint. Keep the project's aspect ratio in a Scale Box. From Event Tick, call Update Game Texture on the component. When the returned texture is valid, use Set Brush From Texture on the image. Keep calling Update Game Texture to refresh the same object. Assigning the brush once per texture is enough. An unlit material with a texture parameter works for a mesh.
2. Use the visible image rectangle to map a pointer. Subtract the image origin and divide each coordinate by the corresponding displayed dimension. Set Has Pointer false in the letterbox margins. Set Pressed only while the pointer is held. Keyboard and gamepad inputs can use the same action bits.
3. Start Replay resets this component. Check Is Replay Match at the final tick, ${input.recordedTicks}. This check requires a saved recording. To keep the current run, call Save Checkpoint and store the byte array in a SaveGame object before starting playback. Load Checkpoint restores it paused. Use Set Simulation Paused with false to resume.
4. Read Event supplies an effect kind, serial, tick, position, velocity, age and value for each live event. Avoid retriggering a sound by remembering the tick and serial. Clear the set on reset or load.

The first texture request creates a transient sRGB BGRA8 texture. Two bounded staging buffers protect in-flight uploads. A busy renderer skips presentation until the next request while simulation ticks continue. A dedicated server can use the actor data without creating a texture. Keep Content/art.bin and Content/profile.json with the plugin. UnrealBuildTool stages both as runtime dependencies.

## Use your own Unreal actors

An actor with this component can include VeyraGameComponent.h and use the following in Tick.

\`\`\`cpp
auto* Game = FindComponentByClass<UVeyraGameComponent>();
if (!Game) return;
Game->SetControls(${controls}, false, false, FVector2D::ZeroVector);
${example}
\`\`\`

Run \`sh Tests/run.sh\` to exercise the exact C++ host used by the component. It checks two instances, replay, the BGRA frame supplied for upload, pause, independent restoration and rejection of a damaged save. For full integration, build the plugin with UnrealBuildTool and run a Play In Editor test. A C++ host check does not exercise reflection, the Blueprint compiler or Unreal’s renderer.

[Unreal modules](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-engine-modules) · [Runtime dependencies](https://dev.epicgames.com/documentation/en-us/unreal-engine/integrating-third-party-libraries-into-unreal-engine) · [Texture updates](https://dev.epicgames.com/documentation/en-us/unreal-engine/API/Runtime/Engine/UTexture2D)
`,
  )
  return {
    type: 'unreal',
    entry: top + 'VeyraGame.uplugin',
    simulation: 'C11',
    runtime: 'native',
    profile: 'unreal/' + top + 'Content/profile.json',
    texture: 'BGRA8',
    bindings: 'unreal/' + top + 'Bindings.json',
  }
}
