# Rally pack

New rules, menus, light and sound for [Rover Rally](https://veyra-lang.github.io/veyra/games/rover-rally/).
The pack patches the original published page and supplies a Veyra simulation
shared with the race server. The build includes the compiled `files/rover.wasm`.
After changing the Veyra units, run `node web/rover-pack/sim/build.mjs` before
building the page and update the [server fingerprint](../rover-server/README.md).
For an installed compiler, pass `--veyra=/path/to/veyra`. Both the native
`@veyra-lang/cli` and the Labs `@veyra-lang/veyra` CLI work with the same build
script. Check a new compiler without writing into the release directory with
`node tools/rover-compiler-test.mjs --veyra=/path/to/veyra`.

```sh
git clone --filter=blob:none --no-checkout --branch gh-pages https://github.com/veyra-lang/veyra site
git -C site checkout 41ff2db -- rover
node web/rover-pack/build.mjs --from=site --out=docs/rover
```

The build needs the game without the pack. Commit 41ff2db of the site is the
last one that holds it: the page after it already has the pack inside.

`docs/rover` then holds the game, its images, the app manifest, a service worker
and `offline.json`. Keep these files together when publishing under a subdirectory.

## Phones and tablets

A new driver enters a name or skips it, then buys any of nine factory
models for 1,000 credits from a starting balance of 1,060. A returning
pre-2.6 driver keeps the balance and all existing equipment, receives any
missing models free of charge and skips the purchase screen. The game
reads the earlier garage once. Versions up to 2.5 still see their old save.
Use **Settings → Device → Update copy** before playing offline again.

**Garage → Rovers** switches between My rovers and Shop. Each purchase
creates a stock vehicle, even another Courier. Each keeps its own name,
upgrades, module slot, livery, flag, styling, wear and damage. A part
already owned on another vehicle costs half its original price, rounded
down to whole credits. This also applies to the four workshop modules.
The six collector modules are earned once for the entire garage. Equip
one at a time. Modules affect solo races, test drives and hosted rooms
with personal builds. Time attack, daily and ranked runs exclude modules.
A garage holds 40 machines. See the [workshop renders](../../tools/rover-workshop/README.md).

Home and the workshop show the selected vehicle on its own. Inside **My rovers**
and **Shop**, moving between rows moves the camera past full-size parking bays.
With reduced motion the camera cuts directly to the selected bay.

**Rankings** on Home displays the driver's current world position once the
server has one. The catalog loads current models and portraits in batches
of up to eight as their rows approach the screen. A circuit record can
show a different model under **Set with**. A missing build leaves the
driver's avatar visible.

**Solo race** starts immediately on Sunshade Loop with the player and 20 bots.
In **Setup**, swipe the circuit photo or pick a circuit from the map. Choose
1–200 bots, laps, difficulty and rules. The next race remembers the settings.
The setup shows the actual road and its surfaces. A random pick resolves
to a specific circuit before starting. **Time attack** puts the verified
leader and rivals first. A missing local replay does not hide a faster
personal time already on the server.

**Grand Prix** and **High Pass** add 20 events to the original catalog,
bringing the total to 71 circuits. Each event has its own weather sequence
and moving scenery. Try the 194 m Pocket Oval, the 1,318 m Atlas Enduro
or the 34 m climb on Crown Traverse. The longer races have fewer laps
to leave room for the finish and the replay.

**Settings → Audio** shows a small version label. Press it 15 times in
succession to open Diagnostics. The gesture unlocks this tab only. Frame
and Network trace a rolling minute at two samples per second. Scrub the
graph to freeze a reading, resume or export just the local counters. Input
checks keys, touch and gamepad without recording them. System shows the
render target and build. Lock clears the sample history. The panel has no
administrative actions, account keys, packet viewer or wallet controls.

**Diagnostics → [Sound lab](sound/README.md)** lets you hear the
engines, test surfaces and weather, move a source in 3D, compare A and B,
and save presets or a four-second stereo recording.

**Daily challenge** on Home and Time attack shows the circuit, fastest
verified driver and time remaining to the next challenge in UTC. A periodic
round trip aligns the calendar with the game server. It does not change
simulation ticks. Small layouts keep the countdown on the track picture. From 2 January 2027 UTC the full rotation uses your chosen
rover, paint and fitted appearance with a common circuit tune. Up to 100
other live drivers share the road as translucent, non-contact rovers. Use
**Live drivers** to turn them off. Ghost selection works independently.

**Profile → Accounts** keeps separate drivers on one device. Choose **Send to
device** on the original device. On the second device open the private link,
scan the QR or select **Use a code** and enter all 20 characters. Check the
name and tag before choosing **Add and switch**. The link and code are
equivalent, work once and expire after ten minutes. Only share them with
your own devices. **Cancel transfer** revokes an unused code.

You receive a snapshot of the garage, credits, XP, unlocks, records, local
circuits, paint projects, photos, Sound Lab drafts, engine tones and saved
ghosts. The destination keeps its own touch mode and graphics choice.
Linked devices automatically reconcile new purchases, finished races, car
appearance and selected private files. Controls and graphics stay local.
**Saved offline** means that queued actions still need confirmation. A
conflict with the server can be opened separately under **Accounts →
Saved before sync**. Open the saved copy to inspect the local garage without
overwriting the linked one. Online identity, Elo and verified results stay
on the server. A name entered before connecting is
confirmed on reconnect, including when sending a transfer. Linked devices
follow the confirmed name. The server allows one rename per seven days.

A repeat import opens the existing local driver by default. **Compare saves**
redeems the code for a preview. Confirm **Use incoming** to update this
driver and keep the previous local copy in **Accounts → Previous local save**.
Each subsequent explicit replacement updates that backup. Automatic
updates reconcile independent changes per vehicle and file.
A 16-character code from an older version can recover the online profile
and verified results. That older code contains no local garage or credits.
Other open tabs stay on their original driver. If another tab saves newer
progress, reload before making changes to that same driver.

**Settings → Graphics → Race stats** offers Off, Ping, Compact and Graphs.
Compact and Graphs show frames per second, main-thread frame time and GPU
timing in milliseconds where supported. A dash means there is no usable
measurement. Loss is the share of recent input messages that failed to
make the authoritative timeline. WebSocket cannot report raw packet loss.
Connection and recovery warnings remain available in Off.

**Solo** shows individual marks for small fields. Above 32 rovers, a dark
band follows the field along the circuit, with blue for groups, white for
nearby places, amber for first and a lime arrow for the player.

**Online → Ranked matchmaking** finds two to six people for a two or three
lap race. Drive your own rover. The search respects selected areas, Elo and
measured latency. See the driver's league and rating, then check surfaces,
tires and setup before committing. Losing a connection during the race
reserves the seat until the finish. Leaving early or failing to return
before the end blocks Ranked entry for three minutes. A technical cancellation
carries neither an Elo change nor a lockout. **Quick Play** and hosted rooms
stay open and do not change Elo. Solo Race lives on Home.

**Community Maps** opens a catalogue with New, Top rated and Most played.
Use Create for a new circuit, or My for drafts and Published. The author
can describe a circuit in 150 characters. Publishing checks the geometry
and a bot lap. Editing a copy creates a separate circuit with a fresh table.
Drive a clean first lap and then pick a faster ghost. Save favourites and
share a map link. A verified lap enables liking someone else's map.
Return to the inbox for friend requests and challenges to your times.

**Rankings** shows Elo and driving records separately. The country tables
count world leads on official and community courses separately. Choose a
flag or hide it under Profile. A country change applies to future records.
A time set before the flag feature remains valid and unflagged.

**Rover** on a driver card shows the saved setup, actual part pictures
and a 3D inspection view. Rotate it by dragging, zoom with pinch or the
wheel, select a component to frame it, or reset the view. Built-in stickers
travel with the profile. **Custom wrap · Friends** is off by default. When
enabled it shares a rendered paint atlas only with mutual friends. Revoking
access removes the served preview. A recipient can keep a screenshot.
The per-room checkbox for sharing uploaded images is separate.

**Replay** follows the driver by default. Switch to an entrant, the leader,
nearby battles or automatic highlights. The running order and split times
follow the playhead. Export a clip with the chosen crop, view, overlay,
frame rate and quality. The audio option renders motor, contact and room
effects. The compatibility recorder runs in real time. A public record
uses a verified trajectory, without the driver's raw inputs or personal
images. See [Circuit Studio](editor-guide.md) for imported tracks.

**Public** lists a hosted room. **Private** accepts invitations by code,
link or a locally generated QR code. The **+** in a free place sends an
in-game invitation to one mutual friend. It expires after two minutes or
when the room closes, fills, starts or changes circuit. It never reserves a
seat. Friends can decline, join or reconnect before expiry. The room code
is only returned to the invited driver on acceptance.
Both room types default to the rover
and parts selected in each driver's garage. The host can choose a circuit
or shuffle, set a grid of up to 30 including bots, and choose whether to
fill empty places. Visiting the garage reserves the seat and clears ready
status. The lobby supports room-only messages and 18 racing stickers.
Choose an avatar in the driver profile from 135 built-in options or use
a square crop of a personal photo. The level badge sits on the lower edge.

Tap **?** by the balance for the current goal and the last twelve receipts.
The result screen counts up earned credits and XP, shows the final totals,
new unlocks and the XP still needed. Tap the payout for its breakdown.
Accepting, restarting and replaying never grant another payment. The result
omits the payout completely when nothing was earned.

A finish pays by reference lap time, mode, difficulty, field and placement.
Gold pickups are worth one credit each. A red coin grants 80 XP on first
collection. Elimination in Survival keeps the earned distance and pickups,
without a placement bonus. A personal improvement on a verified community
lap can add to that lap's payment. Waiting at the finish adds no earnings.
Practice, spectating, leaving a race and automated driving award nothing.
An active visit streak is separate from racing in the daily event. After
the first visit, another eligible day brings three credits and ten XP.
Three, seven and thirty days unlock cosmetic options.

See [Telegram](mini/README.md), [desktop builds](../../tools/rover-steam/README.md)
and [languages](i18n/README.md). A Telegram or Steam identity has one
platform-specific career. Neither imports a browser garage.

- Choose **One thumb** in **Setup** or **Settings → Controls**. Hold to drive,
  slide sideways to steer, pull down to brake or reverse and push up for turbo.
- Steer with either arrow. Slide toward the middle for a finer turn. Move the
  other thumb between gas and brake, or slide up for turbo if fitted.
  Hold the brake to reverse. Tap the camera to change the view and hold it to look back.
- **Settings → Controls** has a working practice pad. Swap hands, choose a size,
  switch to full steering or tap gas once to lock it on. Tap again to coast.
  A turn of the screen clears the controls and pauses local races. Online races continue.
- **Auto** chooses a rendering budget based on the device and adapts to
  sustained performance. **Ultra** is a manual preset with sharper road
  surfaces, higher texture filtering, finer shadows, lighting and spray.
  Mobile and small GPUs retain limits on resolution and samples.
- **Settings → Device** offers a 30 fps battery saver. With automatic graphics
  it also reduces effects and the size of the 3D image, leaving the controls
  at native resolution. Where supported, enable vibration,
  screen wake lock or tilt steering. Tilt is opt-in for this visit. To recalibrate,
  hold the device in the driving position and tap **Center**. The arrows still work.
  The local input adapter projects the [device axes](https://www.w3.org/TR/orientation-event/)
  onto the [screen orientation](https://www.w3.org/TR/screen-orientation/). Only the resulting
  steering command goes through the normal input and replay path.
- In **Replay**, tap **Photo**, drag to orbit and pinch to zoom. Save photo exports
  the canvas without the controls. In **Community Maps → Create**, use the arrow in the top bar
  to hide the tool tray and make more room for the map.

**Offline racing** is optional on HTTPS or localhost. Download the copy from Device
and wait for **Saved**. Three requests at a time fetch the static game files and
verify their build hashes. A new copy replaces the old one only after it is complete.
The worker tries the network first so an online visit gets the current game. Removing
the copy keeps the player's progress, designs and circuits. Browser storage limits
and eviction still apply.

### Try the game locally

Use the unmodified `site/rover` checkout above. The preview builds a temporary
page and runs a matching race server. Stop both with Ctrl+C. The browser keeps
its garage. The server's test rooms and records last for this session.

```sh
npm ci
npm ci --prefix web/rover-server
node tools/rover-preview.mjs --from=site
```

With an existing production build, use `--built=docs/rover` in place of
`--from=site`. The preview keeps the build intact. It substitutes the local
server address in memory and updates the script and offline hashes.

On the same computer, open the printed URL. Append `?touch=1` on 127.0.0.1 to
try the touch layout with a mouse. For a private network, pass `--wifi` to
bind the preview to a private LAN address. Anyone who can reach that address
can join. Use a trusted network. Each device opens the same printed URL. The
LAN preview uses HTTP, so use HTTPS to test motion, installation and offline
launch on physical devices.

## What it adds

- **Online.** Find a rival, join a public room or invite friends. When the
  server is unavailable, choose between retrying and racing bots locally.
- **Time attack.** Every circuit is open. A medal follows the lap of a clean bot
  (the author time). A ghost to chase, split times against it, one key to restart
  without loading. A lap fits in a link of about 700 characters.
- **Daily challenge.** One circuit and one rule per UTC day. Every circuit
  appears once per rotation. One missed day a week keeps the streak alive.
- **My circuits.** An editor: draw the road with a finger or drag its points, put jumps
  and other elements on it, paint its surface, lift it in a side view, and drive it at
  once from any place. The whole circuit fits in a link of 150 to 300 letters. The lap
  of its author makes the medals.
- **Survival.** Choose this six-rover rule on supported circuits in solo setup
  or a hosted room. The road
  narrows and the last rover drops out each lap until one remains.
- **Tables.** Fastest laps per circuit and per day, when the server has them. Else the
  pages show the own laps and say so.
- **Turbo.** Slipstream, slides, jumps, overtakes and coins fill a tank.
  Shift, RB or the orange pedal burns it. Rivals use it too. Throttle on the
  green light gives a perfect start.
- **Garage.** A rover starts without a turbo. Turbines, engines, tires, springs, wings
  and more are bought with credits, each step for a price that follows the time it
  saves. The bars before and after come from the numbers of the simulation. Every
  purchased rover has its own upgrades. Style, repair and the pennant with its swing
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

| File                                                                      | Job                                                                                                                              |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `race.mjs`                                                                | Turbo, pickups, knockout and parcel rules. Its state travels with the race snapshot, so replays repeat exactly.                  |
| `flow.mjs`                                                                | Style chain and grades                                                                                                           |
| `calendar.mjs`                                                            | Daily circuit, medals, cups, tour, orders                                                                                        |
| `driver.mjs`                                                              | Profile, levels, goals, stickers, unlocks                                                                                        |
| `duel.mjs`                                                                | Laps as links                                                                                                                    |
| `skies.mjs`, `post.mjs`, `scenery.mjs`                                    | Light, finishing pass, effects                                                                                                   |
| `light.mjs`, `light/`                                                     | How rovers stand on the ground, time of day, headlights, mirror of wet roads, soft shadows, corners                              |
| `ground.mjs`                                                              | Tracks, snow, mud, spray and confetti: joins the files of the next lines to the game                                             |
| `treads.mjs`, `prints.mjs`                                                | What every wheel presses into the road, and the two maps that show it                                                            |
| `paving.mjs`                                                              | The shader of the road                                                                                                           |
| `snow.mjs`, `snowfield.mjs`                                               | Snow as a material, and how deep it lies                                                                                         |
| `spray.mjs`, `paper.mjs`                                                  | What the wheels throw up, and paper from the cannons at the finish                                                               |
| `forecast.mjs`                                                            | What the weather does, second by second, and the grip it leaves. No browser code.                                                |
| `weather.mjs`                                                             | Glue for the weather: the race, the stage, the sign on the display                                                               |
| `overcast.mjs`, `rainfall.mjs`                                            | Clouds, dark light and lightning; rain, snow, dust, mist and the front of a storm                                                |
| `wetroad.mjs`, `weathersound.mjs`                                         | Water, snow and sand in the shaders; rain, wind and thunder made in the browser                                                  |
| `radio.mjs`                                                               | Music and cues                                                                                                                   |
| `director.mjs`                                                            | Opening flight, television and photo cameras                                                                                     |
| `hud.mjs`, `screens.mjs`, `pack.css`                                      | Display and menus                                                                                                                |
| `props.mjs`, `yard.mjs`                                                   | Things on the road that break: where they stand, how they fall (small rigid bodies, the same on every computer)                  |
| `stock.mjs`, `wares.mjs`, `flecks.mjs`                                    | How they look: one mesh for all, their models, splinters and leaves                                                              |
| `groups.mjs`                                                              | More things to break on the circuits of the game: groups that fit the place, in the longest empty stretches                      |
| `blots.mjs`                                                               | The dark place under things that stand or lie on the road                                                                        |
| `wreck.mjs`, `damage.mjs`                                                 | Damage of a rover: the shared rules, and dents, scratches and lost parts on the model                                            |
| `smash.mjs`, `bangs.mjs`, `sketch.mjs`                                    | Glue for all this, sounds of materials, the small picture in the race display                                                    |
| `parts.mjs`, `parts/`                                                     | Models of every upgrade, tire, wheel and leg, and what a rover wears. `parts/mounts.mjs` says where they sit.                    |
| `blaze.mjs`, `fire.mjs`, `air.mjs`                                        | Turbines at work: the jet, smoke, sparks and the light on the road                                                               |
| `exhaust.mjs`                                                             | Engines at work: shaking, hot pipes, gas and pops                                                                                |
| `veil.mjs`                                                                | A rival between the chase camera and your rover dissolves into points                                                            |
| `ride.mjs`                                                                | The steady camera                                                                                                                |
| `version.mjs`                                                             | The version that players see in the menu                                                                                         |
| `pack.mjs`                                                                | Glue. `create(host)` returns the hooks that the game calls.                                                                      |
| `places.mjs`, `places/`                                                   | Every place in the game that changes, by name, one file per area                                                                 |
| `styles/`                                                                 | Styles, one file per area                                                                                                        |
| `files/`                                                                  | New pictures and models. The build copies them to `pack/` beside the page.                                                       |
| `build.mjs`                                                               | Applies the places, adds the code and renews the CSP hash                                                                        |
| `paint.mjs`, `paint/`                                                     | One texture per rover with all sides, the paint shop and the sticker maker. `paint/art.mjs` is the format, without browser code. |
| `moves.mjs`                                                               | Counts drifts, jumps, overtakes and crashes of the player                                                                        |
| `attack.mjs`                                                              | Medals, split times, own laps, the choice of a ghost. Only numbers                                                               |
| `achievements.mjs`, `decals.mjs`                                          | What achievements ask for, and how they and the medals are drawn                                                                 |
| `menus.mjs`                                                               | Glue of the menus: which page stands, tables, ghosts, restart, rooms                                                             |
| `pages.mjs`                                                               | The pages as HTML. They only show what they are given                                                                            |
| `rooms.mjs`                                                               | One shape for the old and the new server                                                                                         |
| `splits.mjs`, `gates.mjs`                                                 | The display of Time attack and the marks on the road                                                                             |
| `focus.mjs`                                                               | Arrow keys and controllers in menus                                                                                              |
| `upgrades.mjs`                                                            | All parts, engines and tires: names, effects, prices. `spec(build)` gives the numbers of the simulation. A server can read it    |
| `shop.mjs`                                                                | Buying, equipping, one garage per rover, old saves, the nearest parts of the old game                                            |
| `figures.mjs`, `gains.mjs`                                                | The bars of the garage, and what each part saves, written by `measure.mjs`                                                       |
| `measure.mjs`, `dyno.mjs`, `lab.mjs`                                      | `node web/rover-pack/measure.mjs` drives every part in the simulation and writes `gains.mjs` again                               |
| `rivals.mjs`                                                              | What bots wear                                                                                                                   |
| `scout.mjs`                                                               | What the lidar tells the driver: who is beside and behind, the next corner, the line. Hints only, each with a switch             |
| `parts/front.mjs`, `parts/scope.mjs`                                      | The noses and lamps, and the lidar on top. The body shells are a shader: `SKIN` in `parts/shade.mjs`                             |
| `light/heads.mjs`                                                         | The beams of the lamps. `barFor` turns the metres that the garage promises into a beam                                           |
| `garage.mjs`, `bench.mjs`, `repair.mjs`                                   | The garage of the player, its screens, what is broken                                                                            |
| `pit.mjs`, `whip.mjs`, `tire-art.mjs`                                     | Camera and light of the garage, the mast that swings, small drawings of tires                                                    |
| `flag.mjs`, `flag/`, `places/flag.mjs`                                    | The pennant: its data (shared with the server), beat, shapes, shader, glow, and the page Style > Flag                            |
| `sound.mjs`                                                               | Motors in the race: which rover sounds from where, the desk where all sound meets, the limiter                                   |
| `sound/motors.vey`, `sound/worklet.js`                                    | The motors themselves, for the audio thread. `sound/make.mjs` turns them into `files/motors.wasm` and `files/motors.js`          |
| `sound/engines.mjs`, `sound/crank.mjs`                                    | What each engine is made of, and what its crank does between two frames                                                          |
| `sound/rack.mjs`, `sound/preview.mjs`                                     | Voices of the rovers near the ear, and the short run of an engine in the garage                                                  |
| `sound/things.mjs`, `sound/cues.mjs`                                      | Short sounds of real things, and which event plays which. `sound/make.mjs` writes `files/things.js` for a worker                 |
| `sound/studio.mjs`                                                        | The motors without a browser, for tests and measuring                                                                            |
| `survival.mjs`, `survival/`                                               | The survival rule: how a road closes, the rule, the barriers, the display. `survival/pick.mjs` writes its list of circuits       |
| `music.mjs`, `music/`                                                     | The songs and the band that follows the race, see below                                                                          |
| `account-code.mjs`, `accounts.mjs`, `account-save.mjs`                    | One-time links, encrypted transfer and comparison of local copies                                                                |
| `slots.mjs`, `saves.mjs`                                                  | Pin one driver per tab, stage imports, detect stale saves and roll back a failed purchase                                        |
| `collection.mjs`, `rover-selection.mjs`, `rover-rack.mjs`                 | Vehicle ownership, migration, showroom and the model thumbnails                                                                  |
| `workshop.mjs`, `bay-frame.mjs`, `parked.mjs`                             | Workshop backgrounds, garage camera and parked vehicles                                                                          |
| `modules.mjs`, `module-shelf.mjs`                                         | Workshop and earned modules, unlock conditions and one fitted slot                                                               |
| `driver-view.mjs`, `driver-name.mjs`, `avatar.mjs`, `tables.mjs`          | Driver profiles, name confirmation, portraits and world rankings                                                                 |
| `match.mjs`, `pitlane.mjs`, `chat.mjs`, `invite.mjs`                      | Matchmaking, warm-up, garage seat reservations, lobby, chat and QR tickets                                                       |
| `day-page.mjs`, `day-session.mjs`, `day-models.mjs`                       | Daily records and non-contact drivers                                                                                            |
| `quality.mjs`, `perf.mjs`, `fleet.mjs`                                    | Device budgets, frame pacing and distant driver meshes                                                                           |
| `faults.mjs`                                                              | Visual engine faults and impact effects                                                                                          |
| `sound-lab.mjs`, `sound/bench.mjs`, `sound/spatial.mjs`, `sound/road.mjs` | Sound lab, moving sources and surface synthesis                                                                                  |
| `previews/`, `bay/`                                                       | Current circuit photographs and baked workshop backgrounds                                                                       |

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
  `node --test tests/rover-tracks.test.mjs` checks the geometry and the catalog.
  `LONG=1 node --test tests/rover-tracks-drive.test.mjs` also drives a full
  31-rover grid on each Grand Prix and High Pass circuit.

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

The mobile checks use a temporary server bound to 127.0.0.1 and separate
Playwright profiles. Install Chromium and WebKit for the locked Playwright
version. Add `--shots=directory` to keep screenshots.

```sh
node --test tests/rover-touch.test.mjs tests/rover-perf.test.mjs tests/rover-mobile.test.mjs
node tools/rover-grid-test.mjs
node tools/rover-day-test.mjs
for test in social accounts storage standings sound rack traffic
do
  node "tools/rover-${test}-test.mjs" --from=site
  node "tools/rover-${test}-test.mjs" --from=site --webkit
done
node tools/rover-touch-test.mjs --from=site --modes
node tools/rover-touch-test.mjs --from=site --webkit --modes
node tools/rover-touch-test.mjs --from=site
node tools/rover-touch-test.mjs --from=site --webkit
node tools/rover-touch-test.mjs --from=site --offline
node tools/rover-touch-test.mjs --from=site --webkit --offline
```

The grid test runs 30 WebSocket clients on loopback, checks that the 31st
cannot take a seat and compares the results seen by all 30 clients. The
`--modes` checks cover solo setup, one-thumb driving, earnings, matchmaking
and both kinds of room. The traffic test places one real WebGL client
beside 100 loopback drivers. It checks the map, name tags and roster
and verifies only the player's rover has a physical body.

Chromium also exercises simultaneous contacts, steering from a simulated
orientation sensor and safe insets. Both browsers check the garage, editor,
replay, photo export, room entry with the keyboard open and driving with two
clients. The offline test cancels a download, interrupts an update and cuts
HTTP before starting a new race. Run `node --test tests/rover-online-drift.test.mjs`
to replay the delayed steering release on Blue Summit and a six-player reconnect.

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
