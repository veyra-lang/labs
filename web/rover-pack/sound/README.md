# Sound Lab

Open **Settings → Audio**, press the version label 15 times, then choose
**Sound lab** in Diagnostics. Press **Play** to listen. The lab
uses its own volume setting so a preview can play even if you muted the race.
**Stop**, closing the window or leaving the browser tab silences the preview.

## Listen and compare

- Pick **Grandstand** for the V8, **Gravel pass** for the petrol four,
  **Deep mud** for the diesel six or **Snow drift** for the electric rover.
- Use **A → B** to copy a sound into B. Tweak one setting and switch back
  and forth. Both drafts belong to the active driver. A device transfer includes both
  drafts and any tones applied to the seven engine types.
- **Undo** restores the overwritten slot for five seconds after a copy or
  reset. Ctrl+Z or Command+Z works inside the lab. Starting another edit
  on that slot ends the earlier undo window.
- Try **Rally V6** for two compact three-port banks, **Formula V10** for
  ten short headers or **Touring V12** for twelve longer runners. Each has
  its own valve timings, resonances, gearing and four tuning stages.
- **Drive cycle** accelerates, shifts, coasts and brakes. **Steady** holds
  speed. **Pass by** and **Orbit** move the source around your listening point.
- Under **Engine**, try lifting off under load, a turbine burst or a worn
  engine. **Road** has nine surfaces, wheel slip, water, weather and an environment.
- On **Space**, try a pass with and without **Doppler**. With headphones,
  turn on **Headphones** for binaural positioning. Drag the dot to move the
  source by hand, or focus the display and use the arrow keys.
- **Mix** lets you tune the sound and balance the preview. **Use tone** saves
  the timbre for that engine in the garage and in races for this driver.
  **Stock tone** restores the original sound. The lab leaves vehicle
  performance, the garage inventory, credits and online ratings unchanged.

## Hear the space

Pick **Portal drive** and keep the throttle and speed steady. The eight-second
loop leaves open air, passes along a street, enters a tunnel and comes back out.
**Workshop** plays the engine in the smaller service bay.

In **Space**, choose open air, a street, a covered gallery, a tunnel, a hangar
or the garage. **Lane offset** moves toward one wall while keeping the direct
source position intact. **Impact** and **Horn** let you hear the room ring
after a short event. The readout shows the expected first reflection in
milliseconds and the nominal decay in seconds. Absorption makes treble fade
sooner. **Dry** temporarily cuts the return and restores the previous
reflection level when pressed again. A and B each keep their own scene.

## Save a sound

**Export JSON** saves the selected slot. **Import** replaces the active
slot with a valid Rover Rally preset of up to 4 KB. Use **Record 4s** to
capture a short take. You can change the controls during recording.
Press **Save WAV** when the take is ready. The file contains 16-bit stereo
PCM at the browser's sample rate. Only the lab's output reaches the
recorder. It needs no microphone permissions. Version 2 presets retain the
room, lane offset and reflection mix. The old tunnel switch migrates to
Open air or Tunnel for both files and stored slots.

## Implementation and checks

`motors.vey` generates a motor and a separate tire signal per nearby rover.
The seven racing slots share one AudioWorklet. A phone uses at most four
active racing voices, or three with battery saver. A separate preview slot
lets the garage play a motor without taking a rival's place. The game
keeps its original sample fallback if a browser lacks AudioWorklet.
For the full lab use HTTPS or a loopback preview.

A foreground combustion rover uses a matching starter, a single rise in
RPM and a quiet looping idle. Thumbnails, electric vehicles and parked
neighbours remain silent. A worklet follows a short precomputed control
curve and then holds the idle without a timer on the main thread.
A decoded recording stays only for the current engine. A stale decode
cannot attach to another rover. The six 93,068-byte MP3 files load on
demand. The optional offline cache stores all six. The exhaust layer in
a race and in replay export shares one 96 KiB PCM table of paired textures.
The dry source is independent of the two reflected paths down the garage.

[Source recordings and edits](recordings.md).

`road.mjs` mixes the six contact patches according to wheel load, reads
the simulation's weather deposits and triggers surface transitions.
`spatial.mjs` projects each source onto the camera axes. The motor reaches
the ear through a variable sample delay. The road and short sounds use
relative velocity, so only one Doppler shift applies to each voice.
`bench.mjs` drives the same modules on an isolated output graph.

The chamber is one stereo send, independent of music and UI. `locations.mjs`
uses the rendered road edges, solid barriers, bridges, tunnel spans, the
driver's position and the camera. Wall and ceiling returns start after
the direct ray. A damped delay network in `files/room.js` runs on the audio
thread with four paths, or two on Low and mobile. Its fixed storage is
58,960 or 43,280 bytes at 48 kHz. The map uses twelve bytes per track node.
The direct path continues if a worklet fails, with two filtered taps on
browsers that support native stereo delay. The room file ships as source
and is independent of the generated motor files.

After changing Veyra, the worklet or the one-shot effects, rebuild the
generated files from the root of the Labs checkout.

```sh
node web/rover-pack/sound/make.mjs --veyra="$PWD/src/cli.mjs"
node --test tests/rover-sound*.test.mjs tests/rover-weather.test.mjs tests/rover-acoustics.test.mjs
```

For the end-to-end checks, point `--from` to the unpacked site described
in the [pack guide](../README.md). They use a temporary local race server,
measure a real stereo WAV export, import the preset, and run 31 rovers
with the saver budget. Pass `--shots=directory` to save interface views.

```sh
node tools/rover-sound-test.mjs --from=site
node tools/rover-sound-test.mjs --from=site --webkit
node tools/rover-room-test.mjs --from=site --shots=room-check
node tools/rover-room-test.mjs --from=site --webkit --shots=room-check-apple
node tools/rover-engine-test.mjs --from=site --desktop --audio --shots=engine-check
```
