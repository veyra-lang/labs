# Rally pack

New rules, menus, light and sound for [Rover Rally](https://veyra-lang.github.io/veyra/rover/).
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
- **Tables.** Fastest laps per circuit and per day, when the server has them. Else the
  pages show the own laps and say so.
- **Turbo.** Slipstream, slides, jumps, overtakes, bags of food and kefir fill a tank.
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
- **Motors.** Every engine of the garage has its own sound, computed on the audio thread:
  cylinders in their firing order, pipes, muffler, intake, block. Revs follow the wheels,
  gears and jumps. The electric motor and the turbines are made the same way.
- **Effects.** Bags, bottles, bells and horns are worked out from how such things ring.
- **Sound.** One song per island, made in the browser. It follows the race.
- **Replay.** Television cameras and a photo mode.
- **Ride.** The camera follows hills and ignores bumps.
- **Body.** The lid falls towards the back, so the rear wall is lower.

## Files

| File                                    | Job                                                                                                                           |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `race.mjs`                              | Turbo, pickups and the rules of the daily challenge. Its state travels with the race snapshot, so replays repeat exactly.     |
| `moves.mjs`                             | Counts drifts, jumps, overtakes and crashes of the player                                                                     |
| `attack.mjs`                            | Medals, split times, own laps, the choice of a ghost. Only numbers                                                            |
| `calendar.mjs`                          | Days and the daily challenge. A server reads the same file                                                                    |
| `achievements.mjs`, `decals.mjs`        | What achievements ask for, and how they and the medals are drawn                                                              |
| `driver.mjs`                            | Profile, levels, rewards, looks                                                                                               |
| `duel.mjs`                              | Laps as links                                                                                                                 |
| `menus.mjs`                             | Glue of the menus: which page stands, tables, ghosts, restart, rooms                                                          |
| `pages.mjs`                             | The pages as HTML. They only show what they are given                                                                         |
| `rooms.mjs`                             | One shape for the old and the new server                                                                                      |
| `splits.mjs`, `gates.mjs`               | The display of Time attack and the marks on the road                                                                          |
| `focus.mjs`                             | Arrow keys and controllers in menus                                                                                           |
| `upgrades.mjs`                          | All parts, engines and tires: names, effects, prices. `spec(build)` gives the numbers of the simulation. A server can read it |
| `shop.mjs`                              | Buying, equipping, one garage per rover, old saves, the nearest parts of the old game                                         |
| `figures.mjs`, `gains.mjs`              | The bars of the garage, and what each part saves, written by `measure.mjs`                                                    |
| `measure.mjs`, `dyno.mjs`, `lab.mjs`    | `node web/rover-pack/measure.mjs --site=site` drives every part in the simulation and writes `gains.mjs` again                |
| `rivals.mjs`                            | What bots wear                                                                                                                |
| `garage.mjs`, `bench.mjs`, `repair.mjs` | The garage of the player, its screens, what is broken                                                                         |
| `pit.mjs`, `whip.mjs`, `treads.mjs`     | Camera and light of the garage, the pennant, small drawings of tires                                                          |
| `skies.mjs`, `post.mjs`, `scenery.mjs`  | Light, finishing pass, effects                                                                                                |
| `sound.mjs`                             | Motors in the race: which rover sounds from where, the desk where all sound meets, the limiter                                |
| `sound/motors.vey`, `sound/worklet.js`  | The motors themselves, for the audio thread. `sound/make.mjs` turns them into `files/motors.wasm` and `files/motors.js`       |
| `sound/engines.mjs`, `sound/crank.mjs`  | What each engine is made of, and what its crank does between two frames                                                       |
| `sound/rack.mjs`, `sound/preview.mjs`   | Voices of the rovers near the ear, and the short run of an engine in the garage                                               |
| `sound/things.mjs`, `sound/cues.mjs`    | Short sounds of real things, and which event plays which. `sound/make.mjs` writes `files/things.js` for a worker              |
| `sound/studio.mjs`                      | The motors without a browser, for tests and measuring                                                                         |
| `radio.mjs`                             | The volume of the effects                                                                                                     |
| `director.mjs`                          | Opening flight, television and photo cameras                                                                                  |
| `hud.mjs`, `screens.mjs`, `pack.css`    | Race display and looks of the rover                                                                                           |
| `ride.mjs`, `hull.mjs`                  | The steady camera and the lower back of the rover                                                                             |
| `version.mjs`                           | The version that players see in the menu                                                                                      |
| `pack.mjs`                              | Glue. `create(host)` returns the hooks that the game calls.                                                                   |
| `places.mjs`, `places/`                 | Every place in the game that changes, by name, one file per area                                                              |
| `styles/`                               | Styles, one file per area                                                                                                     |
| `files/`                                | New pictures and models. The build copies them to `pack/` beside the page.                                                    |
| `build.mjs`                             | Applies the places, adds the code and renews the CSP hash                                                                     |

If the published game changes, the build stops and names the place it cannot
find. To move the pack into the sources of the game, make the changes listed in
`places.mjs` by hand and pass the real modules to `create`.

## Tests

```sh
node --test tests/rover-pack.test.mjs tests/rover-menus.test.mjs
VEYRA_SITE=site node --test tests/rover-pack.test.mjs   # also checks every place
```
