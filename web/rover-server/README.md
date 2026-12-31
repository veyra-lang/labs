# Race server of Rover Rally

Online races, matchmaking, tables of records, players, friends, the challenge
of the day and circuits of players. Node 22.13 or newer, one dependency (`ws`),
one process, one file with the data. It runs the same simulation as the page.

The server that runs today (`wss://mp.leonida-drive.io/rally/ws`) speaks
protocol 1. This one speaks 1 and 2, so it can take its place: pages of version
1.0 keep racing with the old rules among themselves, newer pages get the rest.

## The page without this server, and with it

The page can be published first. It asks the server at each connection what it
speaks, so nothing has to be released again when the server changes.

| The server at the address                  | What the page does                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| speaks protocol 1 (the one of version 1.0) | Online races work, together with players of version 1.0. Both sides drive the old simulation on the old roads with the old parts: no upgrades, kinds, turbo, weather or damage in these races, and the page calls them "classic rules". Tables, friends, circuits of players and quick messages are hidden. Best laps stay in the browser, and up to 60 of them wait for the new server. |
| speaks protocol 2, same fingerprint        | Everything. The waiting laps are handed in; the server drives each of them again. A page that is open finds the new server at its next search, or by itself within ten minutes.                                                                                                                                                                                                          |
| speaks protocol 2, another fingerprint     | One of the two is older. Races have the "classic rules" of the first line, which are the same in all versions, so no race is ever driven by two different simulations. The online screen shows one button, "Reload for the new version". Laps wait in the browser.                                                                                                                       |
| does not answer                            | Races against bots at once.                                                                                                                                                                                                                                                                                                                                                              |

The fingerprint stands for everything that moves a rover or a bot: circuits,
pilots, upgrades, damage, weather, the challenge of the day and `rover.wasm`. The
build of the page prints its own, `/health` of the server says `print`. Comments,
menus and pictures do not change it, so most releases of the page need no new server.

A search ends after 25 seconds, or ten seconds after the time that the server
names, when no race has started. Then the page starts a race against bots.

Tried with two pages in a browser, the published 1.0 and this one, on this server
with `ROVER_PROTOCOL=1`, which then says and knows only what version 1.0 uses. The
running server itself could not be reached for a test: its source is not here, and
its messages are known from the page of version 1.0 alone. So look at one online
race with the published page before you tell people about it.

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

## Take over mp.leonida-drive.io, step by step

The name points to a virtual machine in Yandex Cloud. We expect nginx with TLS and an
older game server answers at `/rally/ws`. It stays installed and running: only one
place in nginx changes, and changing it back is the way back. No firewall rule and no
certificate changes, and no page has to be published again.

You need `git`, `docker` and `curl` on the machine, and about 500 MB of free memory.
Nothing here was tried on that machine; steps 1 to 3 do not touch what runs there.

**1. Get the code and start the new server beside the old one.** It listens only
inside the machine, on port 8091. When `ss` prints a line, that port is taken: use
another number in all steps.

```
sudo ss -ltnp | grep ':8091 '
git clone --depth 1 https://github.com/veyra-lang/labs.git ~/labs
cd ~/labs
sudo docker build -f web/rover-server/Dockerfile -t rover-rally web
sudo docker run -d --name rover --restart unless-stopped \
  -p 127.0.0.1:8091:8080 -v rover-data:/data \
  -e ROVER_PROXIES=1 -e ROVER_ORIGINS=https://veyra-lang.github.io \
  --stop-timeout 260 rover-rally
```

**2. Check it.** The first command must show `"ok":true`, and its `print` must be
the fingerprint in the file that the second one shows. The third must begin with
`HTTP/1.1 101` (it ends by itself after three seconds).

```
curl -s http://127.0.0.1:8091/rally/health; echo
grep PRINT web/rover-server/game/print.mjs
curl -sNi --http1.1 -m 3 -H 'Origin: https://veyra-lang.github.io' \
  -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' \
  -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' http://127.0.0.1:8091/rally/ws | head -1
```

**3. Find the place in nginx and keep a copy.** The first command names the file.
Put that name into the second line.

```
sudo grep -Rn 'rally' /etc/nginx/
CONF=/etc/nginx/sites-available/the-file-from-above
sudo cp "$CONF" ~/nginx-before-rover.conf
```

When nothing is found, nginx is not what stands in front (perhaps Caddy, or nginx in
a container: `sudo docker ps`). Then stop here; the target to change is there.

**4. Change the target.** `sudo nano "$CONF"`: replace the block of `/rally/ws` (or
of `/rally/`, when that is the one) by these two. Leave everything else as it is.

```
location = /rally/ws {
  proxy_pass http://127.0.0.1:8091;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_read_timeout 90s;
}
location = /rally/health {
  proxy_pass http://127.0.0.1:8091;
}
```

When the old block was `/rally/` and served more than the game, keep it and add the
two: nginx prefers an exact `=`. Then:

```
sudo nginx -t && sudo systemctl reload nginx
```

**5. Check from outside**, on any computer:

```
curl -s https://mp.leonida-drive.io/rally/health
```

It must show the same `print` as in step 2. Then open the game, "Online". When the
button "Find a race" no longer says "classic rules", page and server fit. When it
still does after a reload, the published page is of another version: see "A release".
Pages that were open find the new server within ten minutes.

**To go back**, at any time. The old server has never stopped:

```
sudo cp ~/nginx-before-rover.conf "$CONF"
sudo nginx -t && sudo systemctl reload nginx
sudo docker stop rover
```

`CONF` is the file from step 3; set it again in a new terminal. Pages then race with
the classic rules as before, and new laps wait in the browser. Records stay in the
volume `rover-data`; `sudo docker start rover` and the change of step 4 bring them back.

What the server does and any fault: `sudo docker logs --tail 50 rover`.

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
| `ROVER_PER_ADDRESS` | 40        | connections from one address                                   |
| `ROVER_DRAIN`       | 240       | seconds that running races get when the server stops           |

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

### A release: first the page, right after it the server, both from one commit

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
the minutes of `docker stop` races are against bots. After step 5 pages that were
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

- The server drives every race itself, 120 ticks a second, and sends only
  inputs. Pages send their inputs with the tick where they were pressed. Late
  ones count from the moment of their arrival; a page cannot change the past.
- A lap for the tables arrives as inputs. A separate thread drives them again:
  the time comes from there and never from the page. A challenge of the day is
  taken until 15 minutes after midnight UTC.
- Quick match: closest rating and delay first, wider with every second, and after
  8 seconds, 10 at most, bots take the free places.
- `hall.mjs` rooms, `asks.mjs` questions, `store.mjs` the file, `races.mjs` one
  race, `pool.mjs` threads, `server.mjs` sockets, `bench.mjs` measurements.

## What it keeps, and what not

It keeps: a random tag, a nickname, colour, rating, counts of races, best laps
with their inputs, whom somebody follows, circuits somebody published. The secret
of a browser is kept as SHA-256, a recovery code as well. No e-mail, no address
of a computer, no log of who did what. Addresses are held in memory for limits
only. "Erase everything" in the game removes the player and all of it at once.

## Limits

One connection: 12 texts and 150 packets a second, 64 KB a second. One address:
40 connections, 20 new players an hour, about 12 checked laps a minute. A name
changes once a week. 5 circuits a day, 50 in all, 32 KB each. Anything that is
not a message of the game ends the connection.

## What a cheater can still do

- Drive a lap with a program, or slowly and in pieces, and send the inputs. They
  are real inputs of a possible lap, so the server takes them. The inputs of the
  best laps are in the file (`runs`) for a look at them.
- Drive with upgrades that were never bought. The garage is kept in the browser,
  and the server takes every build that the game knows. The build stays with each
  run in the file. A room with equal parts gives everybody the same.
- Use a changed page that steers by itself or shows more in an online race. Times
  and places are still right, the driver is not.
- Hold back inputs on purpose. It gains nothing: late inputs count late.
- Make new players again and again to lose or to win against. Ratings between
  people move only in races with others, and an address gets 20 new players an hour.
- Fill the server with connections from many addresses. Put a proxy with its own
  protection in front if that happens.
