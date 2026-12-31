# Rally pack

New rules, menus, light and sound for [Rover Rally](https://veyra-lang.github.io/veyra/games/rover-rally/).
The sources of the game are not in this repository, so the pack patches the
published page. It does not change the Wasm simulation.

```sh
git clone --filter=blob:none --no-checkout --branch gh-pages https://github.com/veyra-lang/veyra site
git -C site checkout 41ff2db -- rover
node web/rover-pack/build.mjs --from=site --out=docs/rover
```

The build needs the game without the pack. Commit 41ff2db of the site is the
last one that holds it: the page after it already has the pack inside.

`docs/rover` then holds a complete page with its assets.

## What it adds

- **Online.** Find a race or race with friends by a code. Without a connection the
  same button starts a race with bots and says so.
- **Time attack.** Every circuit is open. A medal follows the lap of a clean bot
  (the author time). A ghost to chase, split times against it, one key to restart
  without loading. A lap fits in a link of about 700 characters.
- **Daily challenge.** One circuit, one rover and one rule a day, from the date
  alone. Every circuit appears once before one returns. One missed day a week does
  not end the row of days.
- **My circuits.** An editor: draw the road with a finger or drag its points, put jumps
  and other elements on it, paint its surface, lift it in a side view, and drive it at
  once from any place. The whole circuit fits in a link of 150 to 300 letters. The lap
  of its author makes the medals.
- **Survival.** A rule for races against rovers, on some Saturdays of the daily
  challenge, in one of four races with bots and in private rooms. The road closes in
  with every lap of the leader and the last rover of each lap is out, until one is left.
- **Tables.** Fastest laps per circuit and per day, when the server has them. Else the
  pages show the own laps and say so.
- **Turbo.** Slipstream, slides, jumps, overtakes and coins fill a tank.
  Shift, RB or the orange pedal burns it. Rivals use it too. Throttle on the
  green light gives a perfect start.
- **Garage.** A rover starts without a turbo. Turbines, engines, tires, springs, wings
  and more are bought with credits, each step for a price that follows the time it
  saves. The bars before and after come from the numbers of the simulation. Every
  kind of rover has its own upgrades. Style, repair and the pennant with its swing
  live here too.
- **Player.** Levels, 35 achievements drawn as race decals, trails, underglow, horns.
- **Light.** Golden hour, night, storm, mist and northern lights on top of the ten
  skies of the game, with bloom, light shafts and speed blur.
- **Weather.** Rain, storms, fog, dust, snow and wind come and go during a race. The
  forecast before the start helps to choose tires, and a small sign says what comes
  next. A wet road has less grip, collects water in hollows and dries on the racing
  line first. Circuit, seed and race clock decide everything, so a replay and a
  server see the same drops. Every lap of a time attack finds the same road.
- **Motors.** Every engine of the garage has its own sound, computed on the audio thread:
  cylinders in their firing order, pipes, muffler, intake, block. Revs follow the wheels,
  gears and jumps. The electric motor and the turbines are made the same way.
- **Effects.** Coins, a gong, bells and horns are worked out from how such things ring.
- **Sound.** One song per island, made in the browser. It follows the race.
- **Replay.** Television cameras and a photo mode.
- **Ride.** The camera follows hills and ignores bumps.
- **Paint.** Liveries cover all five sides. 100 stickers, own pictures and own
  stickers go anywhere on the body and around its edges.

## Files

| File                                    | Job                                                                                                                              |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `race.mjs`                              | Turbo, pickups, knockout and parcel rules. Its state travels with the race snapshot, so replays repeat exactly.                  |
| `flow.mjs`                              | Style chain and grades                                                                                                           |
| `calendar.mjs`                          | Daily circuit, medals, cups, tour, orders                                                                                        |
| `driver.mjs`                            | Profile, levels, goals, stickers, unlocks                                                                                        |
| `duel.mjs`                              | Laps as links                                                                                                                    |
| `skies.mjs`, `post.mjs`, `scenery.mjs`  | Light, finishing pass, effects                                                                                                   |
| `light.mjs`, `light/`                   | How rovers stand on the ground, time of day, headlights, mirror of wet roads, soft shadows, corners                              |
| `ground.mjs`                            | Tracks, snow, mud, spray and confetti: joins the files of the next lines to the game                                             |
| `treads.mjs`, `prints.mjs`              | What every wheel presses into the road, and the two maps that show it                                                            |
| `paving.mjs`                            | The shader of the road                                                                                                           |
| `snow.mjs`, `snowfield.mjs`             | Snow as a material, and how deep it lies                                                                                         |
| `spray.mjs`, `paper.mjs`                | What the wheels throw up, and paper from the cannons at the finish                                                               |
| `forecast.mjs`                          | What the weather does, second by second, and the grip it leaves. No browser code.                                                |
| `weather.mjs`                           | Glue for the weather: the race, the stage, the sign on the display                                                               |
| `overcast.mjs`, `rainfall.mjs`          | Clouds, dark light and lightning; rain, snow, dust, mist and the front of a storm                                                |
| `wetroad.mjs`, `weathersound.mjs`       | Water, snow and sand in the shaders; rain, wind and thunder made in the browser                                                  |
| `radio.mjs`                             | Music and cues                                                                                                                   |
| `director.mjs`                          | Opening flight, television and photo cameras                                                                                     |
| `hud.mjs`, `screens.mjs`, `pack.css`    | Display and menus                                                                                                                |
| `props.mjs`, `yard.mjs`                 | Things on the road that break: where they stand, how they fall (small rigid bodies, the same on every computer)                  |
| `stock.mjs`, `wares.mjs`, `flecks.mjs`  | How they look: one mesh for all, their models, splinters and leaves                                                              |
| `groups.mjs`                            | More things to break on the circuits of the game: groups that fit the place, in the longest empty stretches                      |
| `blots.mjs`                             | The dark place under things that stand or lie on the road                                                                        |
| `wreck.mjs`, `damage.mjs`               | Damage of a rover: the shared rules, and dents, scratches and lost parts on the model                                            |
| `smash.mjs`, `bangs.mjs`, `sketch.mjs`  | Glue for all this, sounds of materials, the small picture in the race display                                                    |
| `parts.mjs`, `parts/`                   | Models of every upgrade, tire, wheel and leg, and what a rover wears. `parts/mounts.mjs` says where they sit.                    |
| `blaze.mjs`, `fire.mjs`, `air.mjs`      | Turbines at work: the jet, smoke, sparks and the light on the road                                                               |
| `exhaust.mjs`                           | Engines at work: shaking, hot pipes, gas and pops                                                                                |
| `veil.mjs`                              | A rival between the chase camera and your rover dissolves into points                                                            |
| `ride.mjs`                              | The steady camera                                                                                                                |
| `version.mjs`                           | The version that players see in the menu                                                                                         |
| `pack.mjs`                              | Glue. `create(host)` returns the hooks that the game calls.                                                                      |
| `places.mjs`, `places/`                 | Every place in the game that changes, by name, one file per area                                                                 |
| `styles/`                               | Styles, one file per area                                                                                                        |
| `files/`                                | New pictures and models. The build copies them to `pack/` beside the page.                                                       |
| `build.mjs`                             | Applies the places, adds the code and renews the CSP hash                                                                        |
| File                                    | Job                                                                                                                              |
| --------------------------------------  | -------------------------------------------------------------------------------------------------------------------------------- |
| `race.mjs`                              | Turbo, pickups, knockout and parcel rules. Its state travels with the race snapshot, so replays repeat exactly.                  |
| `flow.mjs`                              | Style chain and grades                                                                                                           |
| `calendar.mjs`                          | Daily circuit, medals, cups, tour, orders                                                                                        |
| `driver.mjs`                            | Profile, levels, goals, stickers, unlocks                                                                                        |
| `duel.mjs`                              | Laps as links                                                                                                                    |
| `skies.mjs`, `post.mjs`, `scenery.mjs`  | Light, finishing pass, effects                                                                                                   |
| `radio.mjs`                             | Music and cues                                                                                                                   |
| `director.mjs`                          | Opening flight, television and photo cameras                                                                                     |
| `hud.mjs`, `screens.mjs`, `pack.css`    | Display and menus                                                                                                                |
| `ride.mjs`                              | The steady camera                                                                                                                |
| `paint.mjs`, `paint/`                   | One texture per rover with all sides, the paint shop and the sticker maker. `paint/art.mjs` is the format, without browser code. |
| `version.mjs`                           | The version that players see in the menu                                                                                         |
| `pack.mjs`                              | Glue. `create(host)` returns the hooks that the game calls.                                                                      |
| `places.mjs`, `places/`                 | Every place in the game that changes, by name, one file per area                                                                 |
| `styles/`                               | Styles, one file per area                                                                                                        |
| `files/`                                | New pictures and models. The build copies them to `pack/` beside the page.                                                       |
| `build.mjs`                             | Applies the places, adds the code and renews the CSP hash                                                                        |
| File                                    | Job                                                                                                                              |
| --------------------------------------- | -----------------------------------------------------------------------------------------------------------------------------    |
| `race.mjs`                              | Turbo, pickups and the rules of the daily challenge. Its state travels with the race snapshot, so replays repeat exactly.        |
| `moves.mjs`                             | Counts drifts, jumps, overtakes and crashes of the player                                                                        |
| `attack.mjs`                            | Medals, split times, own laps, the choice of a ghost. Only numbers                                                               |
| `calendar.mjs`                          | Days and the daily challenge. A server reads the same file                                                                       |
| `achievements.mjs`, `decals.mjs`        | What achievements ask for, and how they and the medals are drawn                                                                 |
| `driver.mjs`                            | Profile, levels, rewards, looks                                                                                                  |
| `duel.mjs`                              | Laps as links                                                                                                                    |
| `menus.mjs`                             | Glue of the menus: which page stands, tables, ghosts, restart, rooms                                                             |
| `pages.mjs`                             | The pages as HTML. They only show what they are given                                                                            |
| `rooms.mjs`                             | One shape for the old and the new server                                                                                         |
| `splits.mjs`, `gates.mjs`               | The display of Time attack and the marks on the road                                                                             |
| `focus.mjs`                             | Arrow keys and controllers in menus                                                                                              |
| `upgrades.mjs`                          | All parts, engines and tires: names, effects, prices. `spec(build)` gives the numbers of the simulation. A server can read it    |
| `shop.mjs`                              | Buying, equipping, one garage per rover, old saves, the nearest parts of the old game                                            |
| `figures.mjs`, `gains.mjs`              | The bars of the garage, and what each part saves, written by `measure.mjs`                                                       |
| `measure.mjs`, `dyno.mjs`, `lab.mjs`    | `node web/rover-pack/measure.mjs` drives every part in the simulation and writes `gains.mjs` again                               |
| `rivals.mjs`                            | What bots wear                                                                                                                   |
| `scout.mjs`                             | What the lidar tells the driver: who is beside and behind, the next corner, the line. Hints only, each with a switch             |
| `parts/front.mjs`, `parts/scope.mjs`    | The noses and lamps, and the lidar on top. The body shells are a shader: `SKIN` in `parts/shade.mjs`                             |
| `light/heads.mjs`                       | The beams of the lamps. `barFor` turns the metres that the garage promises into a beam                                           |
| `garage.mjs`, `bench.mjs`, `repair.mjs` | The garage of the player, its screens, what is broken                                                                            |
| `pit.mjs`, `whip.mjs`, `tire-art.mjs`   | Camera and light of the garage, the mast that swings, small drawings of tires                                                    |
| `flag.mjs`, `flag/`, `places/flag.mjs`  | The pennant: its data (shared with the server), beat, shapes, shader, glow, and the page Style > Flag                            |
| `skies.mjs`, `post.mjs`, `scenery.mjs`  | Light, finishing pass, effects                                                                                                   |
| `sound.mjs`                             | Motors in the race: which rover sounds from where, the desk where all sound meets, the limiter                                   |
| `sound/motors.vey`, `sound/worklet.js`  | The motors themselves, for the audio thread. `sound/make.mjs` turns them into `files/motors.wasm` and `files/motors.js`          |
| `sound/engines.mjs`, `sound/crank.mjs`  | What each engine is made of, and what its crank does between two frames                                                          |
| `sound/rack.mjs`, `sound/preview.mjs`   | Voices of the rovers near the ear, and the short run of an engine in the garage                                                  |
| `sound/things.mjs`, `sound/cues.mjs`    | Short sounds of real things, and which event plays which. `sound/make.mjs` writes `files/things.js` for a worker                 |
| `sound/studio.mjs`                      | The motors without a browser, for tests and measuring                                                                            |
| `radio.mjs`                             | The volume of the effects                                                                                                        |
| `director.mjs`                          | Opening flight, television and photo cameras                                                                                     |
| `hud.mjs`, `screens.mjs`, `pack.css`    | Race display and looks of the rover                                                                                              |
| `survival.mjs`, `survival/`             | The survival rule: how a road closes, the rule, the barriers, the display. `survival/pick.mjs` writes its list of circuits       |
| `ride.mjs`                              | The steady camera                                                                                                                |
| `version.mjs`                           | The version that players see in the menu                                                                                         |
| `pack.mjs`                              | Glue. `create(host)` returns the hooks that the game calls.                                                                      |
| `places.mjs`, `places/`                 | Every place in the game that changes, by name, one file per area                                                                 |
| `styles/`                               | Styles, one file per area                                                                                                        |
| `files/`                                | New pictures and models. The build copies them to `pack/` beside the page.                                                       |
| `build.mjs`                             | Applies the places, adds the code and renews the CSP hash                                                                        |
| File                                    | Job                                                                                                                              |
| --------------------------------------  | ---------------------------------------------------------------------------------------------------------------                  |
| `race.mjs`                              | Turbo, pickups, knockout and parcel rules. Its state travels with the race snapshot, so replays repeat exactly.                  |
| `flow.mjs`                              | Style chain and grades                                                                                                           |
| `calendar.mjs`                          | Daily circuit, medals, cups, tour, orders                                                                                        |
| `driver.mjs`                            | Profile, levels, goals, stickers, unlocks                                                                                        |
| `duel.mjs`                              | Laps as links                                                                                                                    |
| `skies.mjs`, `post.mjs`, `scenery.mjs`  | Light, finishing pass, effects                                                                                                   |
| `radio.mjs`                             | Cues                                                                                                                             |
| `music.mjs`, `music/`                   | The songs and the band that follows the race, see below                                                                          |
| `director.mjs`                          | Opening flight, television and photo cameras                                                                                     |
| `hud.mjs`, `screens.mjs`, `pack.css`    | Display and menus                                                                                                                |
| `ride.mjs`                              | The steady camera                                                                                                                |
| `version.mjs`                           | The version that players see in the menu                                                                                         |
| `pack.mjs`                              | Glue. `create(host)` returns the hooks that the game calls.                                                                      |
| `places.mjs`, `places/`                 | Every place in the game that changes, by name, one file per area                                                                 |
| `styles/`                               | Styles, one file per area                                                                                                        |
| `files/`                                | New pictures and models. The build copies them to `pack/` beside the page.                                                       |
| `build.mjs`                             | Applies the places, adds the code and renews the CSP hash                                                                        |

If the published game changes, the build stops and names the place it cannot
find. To move the pack into the sources of the game, make the changes listed in
`places.mjs` by hand and pass the real modules to `create`.

## Circuits

A circuit is a note of plain data in `course/plans/`, one file per island: corners, height,
width, ground and a list of elements. The same builder makes them for the page, the server,
the editor and the tests.

- `course/kinds.mjs` is the vocabulary: every element with its numbers and what it needs.
- `course/build.mjs` makes the road, `course/shapes.mjs` the form of each element, and
  `course/check.mjs` says what cannot be driven.
- `course/live.mjs` wraps a race: walls inside the road, things that move by the race clock,
  water, falls. `course/pilot.mjs` drives rovers without a player.
- `works.mjs` draws all of it. `tracks.mjs` joins it to the game and keeps best times with the
  version of the road they were driven on.
- After a change: `node web/rover-pack/course/time.mjs` writes new target times,
  `node web/rover-pack/survival/pick.mjs` the list of the survival rule, and
  `node --test tests/rover-tracks.test.mjs` proves the rest (`LONG=1` races on all fifty).

## The editor

A circuit of a player starts as a sketch: points of a closed curve, elements and paint at
places of that curve. `planOf` in `editor-sketch.mjs` turns it into the same kind of note as
those in `course/plans/`, and the builder above makes the road. There is no second builder.

- `editor-line.mjs` is the curve: from a stroke of a finger to a smooth road that touches
  itself nowhere, bridges where it crosses itself, height.
- `editor-sketch.mjs` holds limits and defaults of a sketch, `editor-edits.mjs` every change
  of one (a new sketch, or the reason why not), `editor-shapes.mjs` and `editor-starts.mjs`
  what a new circuit begins with. No browser code.
- `editor-link.mjs` packs a sketch into a link. Links come from strangers: the decoder checks
  every number and gives up instead of guessing. Old formats must open for ever.
- `editor-map.mjs` draws the island from above, `editor-desk.mjs` is the page where one
  builds, `editor-pages.mjs` the other pages, `editor-drive.mjs` the race and the bot that
  tries a circuit, `editor-shelf.mjs` the saved circuits.
- With a server a circuit can be published. The server drives the author's lap again and
  keeps the plan as it is; `#world=1000` opens it. The sketch travels inside the plan, so a
  copy of it is exact.
- `node --test tests/rover-editor.test.mjs` changes a circuit 200 times at random, then
  builds, checks, packs and unpacks every step and lets the bot drive.

## Kinds of rovers

`loadout.kind` says which rover a player drives; missing or unknown is the rover of the game.

- `kinds.mjs` holds the numbers: where wheels, lid, lamps, plate, pennant and exhaust are, the
  painted box, and mass, height of the mass, turning and springs for the simulation.
- `kinds/<kind>.mjs` draws one body with the tools in `kinds/tools.mjs`: `tub`, `lid`, `rim`, `leg`.
  `kinds/faces.mjs` is the shader of the eyes, `kinds/belt.mjs` the line of a track.
- `types.mjs` builds them in the game. Bots and rivals get theirs from `rivalKinds`, by the seed
  of the race.

A new kind: numbers in `kinds.mjs`, a file in `kinds/`, its name in `kinds/models.mjs`. The tests in
`tests/rover-types.test.mjs` say what is missing or out of place. It has to be as fast as the others
over many circuits: change its mass and the height of its mass, not its power.

## Tests

```sh
node --test tests/rover-pack.test.mjs tests/rover-menus.test.mjs
node --test tests/rover-survival*.test.mjs   # LONG=1 drives every circuit of the rule
node --test tests/rover-pack.test.mjs
node --test tests/rover-weather.test.mjs
node --test tests/rover-pack.test.mjs tests/rover-paint.test.mjs
VEYRA_SITE=site node --test tests/rover-pack.test.mjs   # also checks every place
```

## Music

Every island has one song, the New Year circuit has its own. No recordings: `music/studio.mjs`
computes every string, drum and pipe once per song in a worker, `music/band.mjs` plays the results
with native audio nodes at exact times.

- `music/songs/*.mjs` hold notes, rhythms and the order of the sections. The writing is explained
  at the top of `music/score.mjs`. A bar that does not add up throws.
- `music/conductor.mjs` walks through the form (grid, road, last lap, win, podium, lost, calm) and
  gives every note a human place in time.
- `music/mood.mjs` reads the race: speed, a rival within a second, air, crash, last lap, result.
- `music/live.mjs` turns that into music on the next beat or bar and never cuts a sound.
- `pack.music.duck(depth, seconds)` makes room for something that must be heard.

A new song: copy a file in `music/songs`, add it to `music/songs/index.mjs` in the order of the
regions and run `node --test tests/rover-music.test.mjs`. The tests ask for three minutes without a
passage of eight bars that returns note for note, and for long notes that rest on their chords.
