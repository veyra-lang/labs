# Race server of Rover Rally

Online races, matchmaking, tables of records, players, friends, the challenge
of the day and circuits of players. Node 22.13 or newer, one dependency (`ws`),
one process, one file with the data. It runs the same simulation as the page.

The server at `wss://mp.leonida-drive.io/rally/ws` supports protocols 1 and 2.
Older pages run classic races. New features require a compatible client and
matching simulation fingerprint. A server release leaves GitHub Pages untouched.

## The page without this server, and with it

The page can be published first. It asks the server at each connection what it
speaks, so nothing has to be released again when the server changes.

| The server at the address                  | What the page does                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| speaks protocol 1 (the one of version 1.0) | Online races work, together with players of version 1.0. Both sides drive the old simulation on the old roads with the old parts: no upgrades, kinds, turbo, weather or damage in these races, and the page calls them "classic rules". Tables, friends, circuits of players and quick messages are hidden. Best laps stay in the browser, and up to 60 of them wait for the new server. |
| speaks protocol 2, same fingerprint        | Everything. The waiting laps are handed in; the server drives each of them again. A page that is open finds the new server at its next search, or by itself within ten minutes.                                                                                                                                                                                                          |
| speaks protocol 2, another fingerprint     | One of the two is older. Races have the "classic rules" of the first line, which are the same in all versions, so no race is ever driven by two different simulations. The online screen shows one button, "Reload for the new version". Laps wait in the browser.                                                                                                                       |
| does not answer                            | Offers a retry and a separate local race with bots. |

The fingerprint stands for everything that moves a rover or a bot: circuits,
pilots, upgrades, damage, weather, the challenge of the day and `rover.wasm`. The
build of the page prints its own, `/health` of the server says `print`. Comments,
menus and pictures do not change it, so most releases of the page need no new server.

The client separates Ranked matchmaking from unranked Quick Play.
Ranked uses a two to six driver grid with no bots. The queue considers
measured latency and Elo within compatible search filters. Setup time is
25 seconds. The server validates the selected rover and its components.
An account with a synchronized garage must own the chosen setup. Legacy
profiles without a server career retain their existing legal builds.
Vehicle performance never determines search priority.

A driver's Elo is computed against each actual rival from the finishing
order and both players' prior ratings. The adjustment coefficient is 56
for the first ten rated events and 32 thereafter. Each pair counts fully
three times in a rolling fifteen-minute window, then at half weight twice.
Further meetings inside that window have no effect. SQLite persists the
window over restarts. The setup screen previews any reductions.
A temporary disconnect keeps the seat available for the remainder of
the ranked race. Voluntary departure after the start or absence at the
finish blocks only Ranked for 180 seconds. Technical cancellation carries
no penalty or rating change. Unranked races never change Elo.

Hosts choose a public listing or a private invitation when creating a room.
Both support up to 30 participants, including any bots. Survival is limited
to six. A new room starts with each driver's garage setup. A host can still
require equal parts or specific tires. A player identity may hold one active
driver seat across devices. A disconnected driver can rejoin their seat.
A driver in the garage remains in the room until returning to the lobby.
Changing a circuit, including shuffling, changes the server's room settings.

The daily challenge has a separate relay for up to 100 other non-contact
drivers per instance. It carries visual poses and names. Submitted lap
inputs are replayed independently for the record table. A visual update
cannot change another driver's car, time, rewards or verified result.

To check compatibility, open the published game and start a private race
with bots. The server sends a greeting followed by the race schedule and
the first simulation packets.

## Start it on your own machine

```
cd web/rover-server
npm ci
npm start            # port 8080, data in ./data
curl localhost:8080/health
```

A page that talks to it:

```
node web/rover-pack/build.mjs --from=<site> --out=<folder> --server=ws://localhost:8080/rally/ws
```

## Production server

Each push to `main` triggers the [Rover Rally server workflow](../../.github/workflows/rover-server.yml).
The workflow tests the server, the shared rules, recovery of records and the release process.
Only the separate publish job has access to the `rover-server-production` environment.
It sends the tested commit ID over SSH. The host checks it against the current
tip of `veyra-lang/labs/main` before downloading and again before switching.
The host runs Node.js 22 with systemd. Caddy keeps forwarding only
`/rally/ws` and `/rally/health` to the loopback listener on port 8796.

The candidate starts on port 8091 with a private temporary database. It must
pass health, version, WebSocket and origin checks before the old process
receives SIGTERM. Existing races have up to four minutes to finish. New
connections may briefly have to retry. Once the service stops, the host
saves the database, switches the release symlink and checks the local and
public endpoints. A failed activation restores the prior release and its
snapshot. The failed state is retained separately for recovery.

Check the [running server](https://mp.leonida-drive.io/rally/health).
`revision` is the Git commit, `print` is the simulation fingerprint and
`rules` is the ruleset. None of these is the web menu version.
See [host setup and recovery](../../.github/rover-server/README.md).

## Put it on another machine

You need a machine with Docker, a name that points to it, and TLS in front,
because a page on https may only open `wss://`.

Port 8080 inside, path `/rally/ws`, health at `/rally/health`. All data is one file,
`rally.db`, in the volume `rover-data` (`/data` in the container).

1. Copy the repository to the machine, at the same version as the published page
   (`web/rover-pack/version.mjs`), then build and start:

   ```
   docker build -f web/rover-server/Dockerfile -t rover-rally web
   docker run -d --name rover --restart unless-stopped \
     -p 127.0.0.1:8080:8080 -v rover-data:/data \
     -e ROVER_PROXIES=1 -e ROVER_ORIGINS=https://veyra-lang.github.io \
     --stop-timeout 260 rover-rally
   ```

2. TLS with Caddy is two lines in `/etc/caddy/Caddyfile`:

   ```
   rally.example.org {
     reverse_proxy 127.0.0.1:8080
   }
   ```

   With nginx, the part that matters:

   ```
   location /rally/ {
     proxy_pass http://127.0.0.1:8080;
     proxy_http_version 1.1;
     proxy_set_header Upgrade $http_upgrade;
     proxy_set_header Connection "upgrade";
     proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
     proxy_read_timeout 90s;
   }
   ```

3. Check: `curl https://rally.example.org/rally/health` answers `"ok":true`.
4. Put the address into `web/rover-pack/address.mjs`, build the page and publish
   it. The page and its security policy take the address from there.

Without Docker: `npm ci --omit=dev` in `web/rover-server` and a service that runs
`npm start` with the settings below. It needs only `web/rover-server` and
`web/rover-pack`.

## Settings

| Variable            | Default   | Meaning                                                        |
| ------------------- | --------- | -------------------------------------------------------------- |
| `PORT`              | 8080      | HTTP and WebSocket                                             |
| `ROVER_HOST`        | 0.0.0.0   | address to listen on                                           |
| `ROVER_PATH`        | /rally/ws | path of the WebSocket                                          |
| `ROVER_DATA`        | ./data    | folder of `rally.db`                                           |
| `ROVER_THREADS`     | cores − 1 | threads that drive races; one more checks records              |
| `ROVER_ORIGINS`     | anywhere  | pages that may connect, with commas between them               |
| `ROVER_PROXIES`     | 0         | own proxies in front; needed for limits per address behind one |
| `ROVER_PROTOCOL`    | 2         | 1: answer like the server of version 1.0, to try a page        |
| `ROVER_LINES`       | 4000      | connections in all                                             |
| `ROVER_GRID_LIMIT`  | 0         | total simulated rovers, including loading and AI. 0 disables the limit |
| `ROVER_PER_ADDRESS` | 40        | connections from one address                                   |
| `ROVER_DRAIN`       | 240       | seconds that running races get when the server stops           |

See [the local socket load test](../../tools/rover-load/README.md) and the
opt-in dedicated-host profile there. When a finite grid budget is exhausted,
waiting lobbies start in FIFO order as capacity returns. A private host can
cancel. No new physics worker starts for a waiting lobby and the player's
requested grid keeps its size.

## Update, restart, backup

- `docker stop rover` (SIGTERM) is calm: `/health` turns to 503, no new races
  start, running ones end, then the process stops. A second signal stops at once.
  Pages come back by themselves, each at a slightly different moment.
- A crash loses the running races and nothing else. Every change of the data is
  one transaction in a write-ahead log.
- Backup while it runs: `sqlite3 rally.db ".backup copy.db"`. Do not copy the file
  alone while the server runs, the newest changes stand in `rally.db-wal`.
- One process holds all rooms. Two servers behind one address would split the
  players and the tables, so do not scale it that way.

How much it carries: one tick of a race with six rovers took 0.05 ms on a shared
cloud core, so a race takes about 6 ms of every second and one race thread some
hundred races. That is calculated from a measurement, not tried with real players.
Each player gets 0.8 KB a second and sends 0.25.

`/health` tells how many are online, how many races run, how busy the busiest
race thread is (`busy`, 1 = all of its time) and the memory in MB. Give it more
threads or a faster machine when `busy` stays above 0.6.

## When the game changes

The server loads the rules from `web/rover-pack` itself: the simulation
(`files/rover.wasm`), and in `rules.mjs` everything that upgrades, kinds of rovers,
damage, things on the road, weather and moving circuits add to a race. So copy
both folders again when the pack changes. `game/` holds what stands only in the
built page, like the shapes of the circuits. After a build of the page:

```
node web/rover-server/extract.mjs --from=<folder with the built page>
```

`classic/` is the simulation of version 1.0, for protocol 1. Never change it.

That also writes `game/print.mjs`, the fingerprint. A test fails when it was forgotten.

### After every merge that touches the simulation

Two branches that both changed it meet in `game/print.mjs`. Take either side, then:

```
node web/rover-pack/build.mjs --from=<checkout of the published site>
node web/rover-server/extract.mjs --from=docs/rover
node --test tests/rover-online.test.mjs
git add web/rover-server/game && git commit
```

When the page cannot be built where you are and only files of `web/rover-pack`
changed, `node web/rover-server/extract.mjs --print` writes the fingerprint alone.

### Manual release for a separate Docker installation

1. Build the page and look at the last line: it names the fingerprint, and it says
   so when the server folder does not fit.

   ```
   node web/rover-pack/build.mjs --from=<checkout of the published site>
   ```

2. Does `curl https://<server>/rally/health` say the same `print`? Then the
   simulation is the same: publish the page, and leave the server alone.
3. Publish `docs/rover` as the folder `rover` of the site.
4. On the machine of the server, with the same commit checked out:

   ```
   docker tag rover-rally rover-rally:before
   docker build -f web/rover-server/Dockerfile -t rover-rally web
   docker exec rover node -e "new (require('node:sqlite').DatabaseSync)('/data/rally.db').prepare('VACUUM INTO ?').run('/data/before-'+Date.now()+'.db')"
   docker stop rover && docker rm rover
   ```

   Then the same `docker run` as at the first start. `docker stop` waits
   until running races have ended, four minutes at most.

5. `curl https://<server>/rally/health` must now say the fingerprint of step 1.

What players see between step 3 and step 5: online races go on, with the classic
rules for everybody whose page is new. Tables and friends are hidden for them. No
time is lost: laps wait in the browser and are handed in when the server fits. In
the minutes of `docker stop` players can still choose a solo race. After step 5 pages that were
open all the time show "Reload for the new version", and one reload brings
everything back. Do not turn the order round: with the server first, that button
would bring the old page once more.

If something is wrong, start `rover-rally:before` instead of `rover-rally`. It
refuses a data file that a newer version has changed; then put the copy from step 4
in its place. Times driven since the copy are lost in that case.

Times keep the fingerprint they were driven with (column `print` of `runs` and `best`)
and stay in the tables. A ghost of an earlier version is shown only when its inputs
still give the same time. Raise `RULES` in `web/rover-pack/arena.mjs` when laps got
faster or slower for everybody: then the tables start anew, and the old ones stay in
the file.

## How it works

- The server drives every race at 120 ticks a second. In protocol 2 it forwards
  each driver's inputs as they arrive. A slow connection can leave up to 1.5
  seconds of that driver's inputs open. A page predicts up to two seconds past
  its own last confirmation and at most three seconds past the slowest driver.
  After a reconnect it resends unconfirmed inputs, including releases.
  At the deadline the server lets go of missing controls. After 1.5 seconds of
  silence a bot drives from the first open tick. Confirmed ticks never change.
- A lap for the tables arrives as inputs. A separate thread drives them again:
  the time comes from there and never from the page. A challenge of the day is
  taken until 15 minutes after midnight UTC. The verifier derives the course,
  weather, lap count, rule and event tune from the UTC date. An equal or
  slower repeat of an accepted daily time leaves the record unchanged.
- The optional `dayLive` relay groups each driver with up to 100 others.
  It validates bounded road coordinates and relays a shared visual frame
  roughly four times per second. Drivers occupying a room stay out of
  the relay. A lagging socket skips visual frames. A silent driver leaves
  after 2.5 seconds. These positions never enter the simulation or a table.
  Run `node tools/rover-day-test.mjs` from the project root for a local
  101-driver check with a separate room and an attempted duplicate.
- Quick match prefers a similar rating and delay, broadening the search each
  second. Legacy searches allow bots to fill the grid after 8–10 seconds.
- A quick match may carry a wish, `quick {wish: circuit}`. Players with the same wish
  meet first, and the room opens on that circuit. Two different wishes never share a
  room. Nobody waits longer because of a wish.
- After a quick match the seats vote: `vote {track}`, or `-1` for "anywhere". The
  clock has 7 seconds from the first vote and 1.2 once everybody has voted. The
  server decides a tie by chance, and those who voted go on together.
- A hosted room starts only when its host sends `start`: three seconds that
  everybody sees, called off by `start {value: false}`, by a change of a setting
  or when the host leaves. `kick {seat}` closes the room for that player, `crown
{seat}` hands it over. When the host leaves, whoever came first is the next one.
- Settings of a hosted room, all with `configure`:
  `track laps rule turbo coins sky random` for the race, `parts tire` for the
  rovers, `fill grid skill` for the bots, `seats late listed` for the room. The
  server checks each one and sends the result to everybody. Who comes during a race
  watches and drives in the next one (`late`).
- `rooms` lists public rooms with available seats, including races that allow late joins.
- `drivers` lists players with a rated finish, ordered by Elo. Drivers with
  fewer than five rated finishes appear after placements. `records` returns the
  best lap of each circuit and the own places, `fans` with those who follow a
  player and are not followed back.
- `friends` includes room codes only for joinable public rooms. Private
  codes stay out of public listings and friend lookups, even for mutual friends.
- `most` in the greeting and `maxRovers` in `/health` report the online grid
  limit. The server tries 30 rovers at startup and falls back to six if needed.
- More than six rovers come in packets of type 9: 30 seats, and only the inputs
  that changed.
- `hall.mjs` rooms, `asks.mjs` questions, `store.mjs` the file, `races.mjs` one
  race, `pool.mjs` threads, `server.mjs` sockets, `bench.mjs` measurements.

## Record verification and space usage

All posted lap times, including published courses with author times, go
through the game simulation. A completed time must agree within 0.6 ms.
The database stores the canonical input stream only through the final
simulation tick. Public playback returns movement, nitro and wheel contact
data, never the inputs. Older playback rules are read-only.

New input and career blobs are deflated when that saves space. The reader
understands earlier records. The idle migration compares decompressed bytes
before replacing a row and pauses for active races and verification jobs.
SQLite reuses its free pages internally. The visual replay cache is bounded
by count, estimated bytes and lifetime. Measure with a temporary database
using `node --expose-gc tools/rover-archive-report.mjs --json`.

If a rollback needs code predating compressed storage, restore the matching
pre-activation snapshot as well. The release service preserves the failed
state separately. Never point an old reader at a partially converted file.

## Platform profiles

[Telegram](../rover-pack/mini/README.md) validates a signed launch using
the platform's public key. Steam uses the server-side publisher Web API
and a separate application identity. Steam stays disabled until the service
has both `ROVER_STEAM_APP_ID` and `ROVER_STEAM_PUBLISHER_KEY`. Keep the latter
only on the game server. Desktop clients obtain a short-lived game session
via the authenticated platform flow. Each platform has separate identifiers
and device credentials. Transferring a regular account into these profiles
is disabled. See the [desktop build guide](../../tools/rover-steam/README.md).

## Player data

SQLite stores a random tag, nickname, colour, optional avatar, displayed
rover and built-in stickers, peak and current Elo, counts, race history,
verified bests with inputs, friend requests and published circuits. It keeps at
most 16 ranked and 16 unranked finishes per player. Browser credentials
and older recovery codes are stored as SHA-256 digests. Addresses are
held in memory for limits. **Delete online data** removes the player's
server records. The local garage stays on the device.

Chat exists only in a hosted room. The server supplies the sender identity,
limits text to 160 characters, checks sticker IDs and keeps only the latest
32 messages in memory. A driver can mute notifications. Room codes, chat
and custom livery photos are excluded from public profiles.

### Private invitations and wraps

In a hosted lobby an authenticated seated driver may invite a mutual
friend. Only that person receives the invitation. A short-lived ticket
contains no room code. Accepting checks the recipient and lobby again and
uses normal admission. Pending cards are in memory, expire in two minutes
and vanish at restart. Cancellation, ending the friendship and changes to seat
availability cannot grant membership.

Only factory decals appear by default. An owner may opt in to sharing
the painted panels of the active rover with mutual friends. The service
stores one bounded raster separately from the private save, verifies the
viewer on both card and image requests and invalidates previews upon
revocation. Public record playback excludes this raster.

### Device transfers

The `transfers` feature moves a one-time encrypted snapshot. The browser
generates a random 20-character code. A distinct lookup digest addresses
the transfer. The game links a fresh device credential only after the
recipient confirms the driver and downloads the whole snapshot. Existing
device keys keep their original player. Elo and online records always
come from the database. A confirmed refresh of the same driver can reuse
a credential already linked to that driver. It creates no extra key. An
older 16-character code can recover the server identity in a fresh slot.
It carries no local save. The server limits each profile to 32 device keys.

Each sender can have one pending transfer. The ten-minute expiry, a
cancel, a completed claim, deletion of the player or a server restart
discards the encrypted bytes. A recipient that disconnects mid-download
needs a new code. The relay accepts up to 32 MiB per encrypted snapshot
and reserves up to 96 MiB per process. Only negotiated upload chunks
use a separate byte allowance. The normal message and connection limits
still apply. The local read limit is 64 MiB after decompression.

### Linked careers

A full device link or an existing pair of fully authorised keys enables
ongoing sync. The first import accepts a validated existing local career
once. It cannot write Elo or verified times. Devices linked only by the old
profile code must obtain a full transfer before reading private progress.
Later purchases and drive rewards use unique receipts and commit atomically
with the career. The verification worker replays solo inputs. The server
settles eligible online results directly. Duplicate retries reuse the prior
receipt. Keep the SQLite database, its write-ahead log and backups private.

A revision check protects per-vehicle edits and the private file list.
Private assets use authenticated encryption, bound to driver, file and
digest. The service holds the per-account key. The snapshot link secret
is separate and never used as the backend vault key. Each active file list
is limited to 440 entries and 40 MiB, each stored file to 32 MiB and
simultaneous incoming sync buffers to 40 MiB across the process. Cloud files
are excluded from public APIs. **Delete online data** requires the driver's
tag in the client and removes their linked server data. Local copies stay
in the browser.

## Limits

One connection: 12 texts and 150 packets a second, 64 KB a second. One address:
40 connections, 20 new players an hour, about 12 checked laps a minute. A name
changes once a week. 5 circuits a day, 50 in all, 32 KB each. Anything that is
not a message of the game ends the connection.

## What a cheater can still do

- Modify local credits or equipment. The server derives ranked performance
  and daily rules separately. Never treat a local balance or garage as a
  server-verified entitlement.
- Drive a lap with a program, or slowly and in pieces, and send the inputs. They
  are real inputs of a possible lap, so the server takes them. The inputs of the
  best laps are in the file (`runs`) for a look at them.
- Use a local garage whose earlier purchases cannot be proven. A synchronized
  profile must own all performance parts on a single instance at verification.
  A dated loaner uses its published tune. An unsynchronized browser can still
  submit a build within the game's legal limits. Initial legacy imports cannot
  retroactively prove ownership.
- Use a changed page that steers by itself or shows more in an online race. Times
  and places are still right, the driver is not.
- Hold back inputs on purpose. Only unconfirmed ticks from the last 1.5 seconds
  can accept them. When a bot takes over, the time cannot enter the tables.
- Make new players again and again to lose or to win against. Ratings between
  people move only in races with others, and an address gets 20 new players an hour.
- Fill the server with connections from many addresses. Put a proxy with its own
  protection in front if that happens.
