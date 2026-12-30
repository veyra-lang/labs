# Rally pack

New rules, modes, light and sound for [Rover Rally](https://veyra-lang.github.io/veyra/rover/).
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

- **Turbo.** Slipstream, slides, jumps, overtakes, bags of food and kefir fill a tank.
  Shift, RB or the orange pedal burns it. Rivals use it too. Throttle on the
  green light gives a perfect start. Time trials and online races stay as they were.
- **Style.** Moves join a chain with a multiplier. A crash loses the chain. Every
  race ends with a grade from D to S.
- **Daily Dash.** One circuit and one lap a day, the same for everyone, with four
  medals. Fifty circuits pass before one returns.
- **Cups.** Five cups of four races in three classes, and a tour that changes
  every week.
- **Knockout.** The last rover leaves after 20 seconds, then another every 10.
- **Express.** Eight regulars send parcels that break. Good deliveries open their
  letters.
- **Duels.** A lap fits in a link of about 700 characters. No server is involved.
- **Driver.** Levels, three goals a day, 36 stickers, 150 bottles of kefir, trails,
  underglow and horns. One missed day a week does not break the row of days.
- **Light.** Golden hour, night, storm, mist and northern lights on top of the ten
  skies of the game, with bloom, light shafts and speed blur.
- **Weather.** Rain, storms, fog, dust, snow and wind come and go during a race. The
  forecast before the start helps to choose tires, and a small sign says what comes
  next. A wet road has less grip, collects water in hollows and dries on the racing
  line first. Circuit, seed and race clock decide everything, so a replay and a
  server see the same drops. Every lap of a time attack finds the same road.
- **Sound.** One song per island, made in the browser. It follows the race.
- **Replay.** Television cameras and a photo mode.
- **Ride.** The camera follows hills and ignores bumps.
- **Body.** The lid falls towards the back, so the rear wall is lower.

## Files

| File                                   | Job                                                                                                             |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `race.mjs`                             | Turbo, pickups, knockout and parcel rules. Its state travels with the race snapshot, so replays repeat exactly. |
| `flow.mjs`                             | Style chain and grades                                                                                          |
| `calendar.mjs`                         | Daily circuit, medals, cups, tour, orders                                                                       |
| `driver.mjs`                           | Profile, levels, goals, stickers, unlocks                                                                       |
| `duel.mjs`                             | Laps as links                                                                                                   |
| `skies.mjs`, `post.mjs`, `scenery.mjs` | Light, finishing pass, effects                                                                                  |
| `forecast.mjs`                         | What the weather does, second by second, and the grip it leaves. No browser code.                               |
| `weather.mjs`                          | Glue for the weather: the race, the stage, the sign on the display                                              |
| `overcast.mjs`, `rainfall.mjs`         | Clouds, dark light and lightning; rain, snow, dust, mist and the front of a storm                               |
| `wetroad.mjs`, `weathersound.mjs`      | Water, snow and sand in the shaders; rain, wind and thunder made in the browser                                 |
| `radio.mjs`                            | Music and cues                                                                                                  |
| `director.mjs`                         | Opening flight, television and photo cameras                                                                    |
| `hud.mjs`, `screens.mjs`, `pack.css`   | Display and menus                                                                                               |
| `ride.mjs`, `hull.mjs`                 | The steady camera and the lower back of the rover                                                               |
| `version.mjs`                          | The version that players see in the menu                                                                        |
| `pack.mjs`                             | Glue. `create(host)` returns the hooks that the game calls.                                                     |
| `places.mjs`, `places/`                | Every place in the game that changes, by name, one file per area                                                |
| `styles/`                              | Styles, one file per area                                                                                       |
| `files/`                               | New pictures and models. The build copies them to `pack/` beside the page.                                      |
| `build.mjs`                            | Applies the places, adds the code and renews the CSP hash                                                       |

If the published game changes, the build stops and names the place it cannot
find. To move the pack into the sources of the game, make the changes listed in
`places.mjs` by hand and pass the real modules to `create`.

## Tests

```sh
node --test tests/rover-pack.test.mjs
node --test tests/rover-weather.test.mjs
VEYRA_SITE=site node --test tests/rover-pack.test.mjs   # also checks every place
```
