# Fizz Riot

[Play](https://veyra-lang.github.io/veyra/games/fizz-riot/) · [Warehouse](https://veyra-lang.github.io/veyra/games/fizz-riot/?map=4&mode=7&play=1) · [Assault at dusk](https://veyra-lang.github.io/veyra/games/fizz-riot/?map=5&mode=7&play=1)

Grab a soda blaster and race for the fountain. Play offline against bots, compete in two tabs or host a room on a local network. The browser needs WebGL 2 and WebAssembly. A single `docs/arcade/index.html` contains the game, its six maps, fonts, source file and licences.

A new match starts on **Easy** with six participants. Only one bot deliberately aims at a beginner at once. The bot takes at least 49 simulation steps to react, fires short bursts and saves thrown cans for other targets. Crossfire and splash damage still count. Open **Settings** or the mode picker to change difficulty.

## Change a rule

Give a new player a moment to find cover. At 60 steps per second, the first branch gives a bot 92 steps of protection. The last line gives a beginner 3.5 seconds and players on other levels 128 steps.

```veyra
fn protectionFrames(human: bool, level: int) -> int {
    if !human {
        return 92
    }
    return level == 0 ? 3 * HZ + HZ / 2 : 128
}
```

**Try with an agent**

> Give beginners four seconds of protection after spawning in Fizz Riot. End protection on the first shot or throw. Keep bots and other levels unchanged. Test the timeout and both ways to cancel it.

The change starts in [modes.vey](modes.vey). [battle.vey](battle.vey) clears protection on the first shot or throw. A [test](tests.vey) checks the last protected tick. The in-game **Veyra source** panel extracts its example from the same file at build time.

## Controls

| Action                                | Keyboard and mouse           |
| ------------------------------------- | ---------------------------- |
| Move, sprint, dash                    | W A S D, X, Shift            |
| Look                                  | Mouse, drag or arrow keys    |
| Jump, crouch                          | Space, C or Ctrl             |
| Fire, aim                             | Left mouse or Z, right mouse |
| Reload, switch blaster                | R, 1–6 or scroll             |
| Throw a can, use the fountain         | Q, hold E without firing     |
| Celebrate, toggle sound, score, pause | F, M, Tab, Esc or P          |

On touch screens, drag the left pad to move and swipe the right side to turn. Slide on the fire control to turn while firing. Walk towards a ladder to climb. Crouch to enter low vents. Settings include sensitivity, touch assist and reduced motion. Five of the ten characters start unlocked. Progress, best scores, eight challenges and preferences stay in your browser profile.

**Auto** starts from the physical size of the canvas within the device budget. Sustained slow frames first reduce shadow detail. Resolution can then step down and recover when headroom returns. **Sharp** keeps the display resolution within hardware and allocation limits. **Fast** caps the long edge at 1,280 pixels. The settings panel shows the actual frame size.

## Arenas and modes

Share `?map=0&mode=6&play=1` to jump straight into a match. Omit `play` to open the lobby. Other options include `count` (2–12), `level` (0–2), `seconds` (60–480), `gun` (0–5), `quality` (0–2) and `touch=1`.

| Map | Arena          | Route                                                         |
| --: | -------------- | ------------------------------------------------------------- |
|   0 | Cap Works      | Bottling sheds, containers, pads and a bridge                 |
|   1 | Lime Bay       | A pier market and two upper routes                            |
|   2 | Neon Noodles   | Midnight stalls with rooftop exits                            |
|   3 | Waffle Gulch   | Layered cliffs and a timber bridge                            |
|   4 | de_assault     | Adapted warehouse geometry with new lighting and tiles        |
|   5 | Assault · Dusk | A separate freight terminal, loading dock and security office |
|   6 | Shuffle        | Pick one of the six layouts before each match                 |

| Mode | How to win                                                                                                              |
| ---: | ----------------------------------------------------------------------------------------------------------------------- |
|    0 | Score 26 team pops.                                                                                                     |
|    1 | Reach 13 individual pops.                                                                                               |
|    2 | Capture three flags while your own flag is home.                                                                        |
|    3 | Control taps A, B and C. Contested taps stop scoring.                                                                   |
|    4 | Switch blaster after every pop. Complete two circuits.                                                                  |
|    5 | Survive five waves with a teammate or a bot.                                                                            |
|    6 | Carry a can through new milestones, deliver it for three more points and reach 12. Repeating a milestone earns nothing. |
|    7 | Mint needs two seconds to start the fountain. Mango has 22 seconds to hold it for 2.5 seconds and shut it down.         |

**After dark** is a separate run for one player. It has no time limit and works on maps 0–3. Three neon signs stand in the street. Stand by one to fill it. Each lit sign multiplies the coins of a pop, burns for half a minute and heals whoever stands under it. A popped fizzler bursts and can pop the next one. A chomper eats signs behind a steel plate, a corker throws from afar, and a keg sends a wave you have to jump over. Pick one of three syrups between waves. `?rush=1` opens an endless night and `?daily=1` the four waves of the day, which are the same for everyone.

The rules are in [night.vey](night.vey) and the street is in [gloom.mjs](gloom.mjs). [owls.mjs](owls.mjs) holds three test players. They press the same keys as a person and set the medals in [shifts.mjs](shifts.mjs).

## Build and play locally

From the repository root with dependencies installed, run the following commands.

```sh
node --input-type=module -e "import {buildArcade} from './web/arcade/build.mjs'; await buildArcade()"
node --test tests/arcade.test.mjs
node web/arcade/server.mjs
```

Open [the local game](http://127.0.0.1:8188/arcade/). For a same-profile match, choose **Friends**, use the tabs option, create a room and enter its code in a second tab. The owner starts the match and must keep the simulating tab open. Background tabs can be throttled.

For a trusted local network, start the server with `--host=YOUR_LAN_IP --port=8188`. Both players open the same server address and select the server transport. The host steps the Veyra simulation at 60 Hz. Clients send compact input packets. The host publishes the authoritative state, including late arrivals and seat changes. A public static site cannot host the room server. This development host has no public identity service or account system. Stop it with Ctrl+C.

## Source and verification

[compile.mjs](compile.mjs) assembles the modules in dependency order. [build.mjs](build.mjs) runs the embedded tests and checks that the bundle resolves [Veyra Engine](../../packages/engine/render). The browser sends the renderer’s generated geometry, scene transforms and visibility data to WebGL 2. The [level importer](../goldsrc/README.md) explains the packed map, original materials and collision data.

| Source                                                                                         | Responsibility                                                       |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| [state](state.vey), [terrain](terrain.vey), [maps](maps.vey)                                   | Shared state, height intervals, ray queries and four procedural maps |
| [move](move.vey), [battle](battle.vey), [pilot](pilot.vey)                                     | Input, movement, damage, pathfinding and targeting                   |
| [modes](modes.vey), [profile](profile.vey), [tests](tests.vey)                                 | Objectives, progress, packets and regression tests                   |
| [runtime](runtime.mjs), [room](room.mjs), [network](network.mjs), [server](server.mjs)         | Hosts for local, tab and server play                                 |
| [view](view.mjs), [town](town.mjs), [cast](cast.mjs), [blocks](blocks.mjs)                     | Cameras, buildings, characters and mesh batches                      |
| [app](app.mjs), [controls](controls.mjs), [hud](hud.mjs), [menu](menu.mjs), [audio](audio.mjs) | Browser input, game screens and sound effects                        |

```sh
node tools/arcade-replay.mjs run
node tools/arcade-replay.mjs record match.json map=5 mode=7 seed=710
node tools/arcade-replay.mjs verify match.json
node tools/arcade-sim.mjs 710 > matches-710.json
node tools/arcade-browser.mjs
node tools/arcade-preview.mjs
```

[Replay](../../tools/arcade-replay.mjs) checks the result of a recorded input sequence. [Simulation](../../tools/arcade-sim.mjs) exercises 48 combinations of arenas and modes. [Browser checks](../../tools/arcade-browser.mjs) cover controls, mobile layouts, saved progress, two real clients and a local room. [Previews](../../tools/arcade-preview.mjs) render the game at 1920 × 1080.

## Rights

Veyra’s original work uses [MITNC-1.0](../../LICENSE). The supplier authorised distribution of the converted de_assault geometry. Its underlying rights remain separate. The original archive, video, textures and sky assets are excluded. The build includes the notices for fflate, Manrope, Press Start 2P and Russo One.
