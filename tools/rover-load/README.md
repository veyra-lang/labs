# Rover Rally · local race load test

Run from the repository root with a matching game/server checkout, including the tracked simulation files. Use Node 22.13+ and the server's locked `ws` dependency. If dependencies are missing, install them in a disposable checkout with `npm ci --omit=dev --ignore-scripts --no-audit --no-fund --prefix web/rover-server`.

The runner forks the actual server on a random port on `127.0.0.1`. The generator opens one protocol 2 WebSocket per participant. It cannot target another address, follow redirects, reuse accounts or open an existing database. A fresh private SQLite directory is removed on exit. Only the temporary process allows all clients to share a loopback address.

## Recommended run on a dedicated 8 vCPU / 8 GiB host

Allow at least 2 GiB of free host memory and enough open file descriptors per process for the requested count of sockets plus overhead. Check existing limits with `ulimit -n`. The runner leaves OS settings untouched. Budget four drive workers, a verification worker, the socket thread and the generator. Run **one command at a time** and review the JSON before increasing concurrency.

```sh
node tools/rover-load/run.mjs 30 --threads=1 --finish
node tools/rover-load/run.mjs 360 --threads=2 --seconds=8
node tools/rover-load/run.mjs 1020 --threads=4 --seconds=8
node tools/rover-load/run.mjs 1020 --threads=4 --finish
```

The last two commands use 34 rooms of 30. Start with the short run. Check CPU headroom, queued bytes, input echo and sender jitter before the full lap. Progress goes to stderr. Redirect stdout to save one JSON document. Each run creates fresh reference inputs in memory. No reference artifacts or credentials are needed.

## Other profiles

```sh
node tools/rover-load/run.mjs 360 --threads=2 --hz=60
node tools/rover-load/run.mjs 1002 --seats=6 --threads=4
node tools/rover-load/run.mjs 500 --seats=2 --threads=3
node tools/rover-load/run.mjs 1000 --seats=2 --threads=4
node tools/rover-load/run.mjs 8 --seats=2 --grid=30 --threads=1 --finish
```

The positional argument counts driver sockets. It must fill whole rooms. `--seats` selects 2, 6 or 30 drivers per room, default 30. `--grid` sets a total of 2, 6 or 30 rovers, default equal to seats. Any extra slots run the server's normal bots. The last example uses four rooms of two drivers plus 28 bots each. Total limits are 500 rooms and 1,020 rovers, including bots. Allow 1–5 race workers, 6–12 seconds of common activity or one full lap, and 30 or 60 packets/s per socket.

## Reading a result

* The fixed reference uses Sunshade Loop, seed 124, one lap, Courier, dry gold sky, turbo and pickups. The pilot generates a separate steering and pedal sequence per seat **before** connection. All rooms use these same sequences. The test sets the local lobbies' seed before launch, then streams the input over real sockets at a fixed cadence. Driver seats never request AI control.
* An observer per room decodes all changes, verifies checkpoint hashes every 240 ticks and measures time to receive commands back. The full lap additionally checks every driver's exact finish time and advancement of every temporary career revision. A disconnect, refused message, bot takeover, missing checkpoint, timeout or mismatched result fails the command.
* `cpuCores` is the server process's user + system CPU time divided by elapsed time over whole one-second samples while everybody is driving. One core is one CPU second per wall second. `serverPeakMiB` covers the whole server including workers. `clientMiB` is the generator's final RSS. Queue bytes are sampled at one-second intervals. The server's own slow-peer limits also apply.
* `observedHz` comes from intervals between verified checkpoints received by each observer. `checkpointMs` includes verification time, dispatch and transfer back to that observer. `echoMs` measures input to rebroadcast. `rttMs` measures application ping/pong. `senderJitterMs` exposes pressure on the generator. The generator and server share a monotonic host clock. Byte rates include WebSocket framing and exclude TCP/IP and TLS.
* Capacity depends on CPU, track diversity, bots, the proxy, real network delays and other services. Repeat runs before interpreting changes. The fixed seed and single course intentionally control variability. A successful short run verifies the protocol under that workload and does not certify long-term capacity.

The preflight waits up to 30 s for three consecutive samples above 30% idle CPU and 1,024 MiB free memory. Above 360 rovers it requires six available CPUs, 52% idle and 1,800 MiB free. The runner stops on sustained system pressure, prolonged loop stalls, server silence, RSS above 1,300 MiB or sampled server backlog above 800,000 bytes on one connection.

## Optional production profile

The example in `dedicated-1000.conf` is an opt-in systemd drop-in for a dedicated reference host. Keep the existing origin checks, request budgets, version checks and drain procedure. Terminate TLS upstream. Allow headroom for the reverse proxy, the OS, disk writes and bursts of verification. Check available link capacity under actual internet traffic, including encryption, cosmetic downloads and any other services. Start with at least 250 Mbit/s. The settings have no effect on an existing installation until an operator installs the profile.

`ROVER_LINES` includes open menus, spectators, driver connections and reconnects. `ROVER_GRID_LIMIT` counts simulated vehicles including the AI in loading and running races. When the latter is full, the next lobby waits in start order. Leaving or cancelling releases its place. Active matches are never culled. The default grid budget is disabled for existing installations. Monitor `rovers`, `waitingForGrid`, `loopP99Ms`, `busy`, `memory`, proxy bandwidth and the actual admitted drivers together. A user who launches a 30-rover private race alone consumes 30 simulation places. The reference host is a starting point for calibration on its target hardware. Do not install this profile on the small shared service.

Before accepting traffic, test 34 full races, 167 ranked grids and 500 duels separately. Then soak a representative mix of tracks, bots, storage, spectators and the deployed TLS path. A trial on a developer laptop is insufficient to certify the machine or the connection. Scale out by routing whole rooms together and sharing a single authoritative identity and result service before adding multiple independent backends.
