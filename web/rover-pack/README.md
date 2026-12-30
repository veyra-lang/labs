# Rally pack

New rules, modes, light and sound for [Rover Rally](https://veyra-lang.github.io/veyra/rover/).
The sources of the game are not in this repository, so the pack patches the
published page. It does not change the Wasm simulation.

```sh
git clone --depth 1 --branch gh-pages https://github.com/veyra-lang/veyra site
node web/rover-pack/build.mjs --from=site --out=docs/rover
```

`docs/rover` then holds a complete page with its assets.

## What it adds

- **Turbo.** Slipstream, slides, jumps, overtakes and power cells fill a tank.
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
- **Driver.** Levels, three goals a day, 36 stickers, 150 golden nuts, trails,
  underglow and horns. One missed day a week does not break the row of days.
- **Light.** Golden hour, night, storm, mist and northern lights on top of the ten
  skies of the game, with bloom, light shafts and speed blur.
- **Sound.** One song per island, made in the browser. It follows the race.
- **Replay.** Television cameras and a photo mode.

## Files

| File | Job |
| --- | --- |
| `race.mjs` | Turbo, pickups, knockout and parcel rules. Its state travels with the race snapshot, so replays repeat exactly. |
| `flow.mjs` | Style chain and grades |
| `calendar.mjs` | Daily circuit, medals, cups, tour, orders |
| `driver.mjs` | Profile, levels, goals, stickers, unlocks |
| `duel.mjs` | Laps as links |
| `skies.mjs`, `post.mjs`, `scenery.mjs` | Light, finishing pass, effects |
| `radio.mjs` | Music and cues |
| `director.mjs` | Opening flight, television and photo cameras |
| `hud.mjs`, `screens.mjs`, `pack.css` | Display and menus |
| `pack.mjs` | Glue. `create(host)` returns the hooks that the game calls. |
| `places.mjs` | Every place in the game that changes, by name |
| `build.mjs` | Applies the places, adds the code and renews the CSP hash |

If the published game changes, the build stops and names the place it cannot
find. To move the pack into the sources of the game, make the changes listed in
`places.mjs` by hand and pass the real modules to `create`.

## Tests

```sh
node --test tests/rover-pack.test.mjs
VEYRA_SITE=site node --test tests/rover-pack.test.mjs   # also checks every place
```
