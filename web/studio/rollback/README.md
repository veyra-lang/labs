# Lantern Circuit

Open index.html to play a 20-second race against simulated peers. Use Space to move between the two orbits. Hold Shift to trigger a dash, then release it before the next dash. Collect sparks. A dash through a moth on the same orbit transfers one spark.

Choose Multiplayer to connect tabs from the same site, or pair nearby devices by exchanging one invitation and answer per guest. Invite only trusted players. A local network invitation contains temporary addressing information. The page has no external server and requests no camera or microphone access.

## Try changing the rules

Open lantern.vey and change sprint from 42 to 50. Only start(players) and advance(a, b, c, d) connect the simulation to the match clock. Each input is an integer from 0 to 255. In this example bit 0 changes orbit and bit 1 starts a dash. The renderer reads the moth and spark fields.

The compiler and engine for these two commands are in the archive. Run with Node.js 22.18 or newer.

```sh
npm test
npm run preview
```

Open dist/index.html. The preview uses the existing player and the edited rules. Keep the original index.html. If recording.json exists, npm test also verifies the saved inputs against their exact rules. Move that recording aside when testing an intentionally different game.

For changes to the renderer or controls, the full rebuild uses esbuild, Three.js and fflate. Install the dependencies from your registry or local cache first.

```sh
npm install --ignore-scripts
npm run build
```

## Bring another game

The public module is @veyra-lang/engine/rollback. This project carries its local equivalent in engine/rollback. Create a Rollback for each seat, send the packet returned by step(input) to every other seat and pass incoming bytes to receive(bytes, assignedSeat). Send a heartbeat while waiting. The match handles predictions, late inputs, repeated packets, state checksums and the confirmed recording.

Store discrete state in Veyra. Use integer physics and the built-in seeded generators. Do not rely on wall time or renderer state for scoring. The checksum detects disagreements. It is not authentication or an anti-cheat service.
