# Working on __NAME__

This is a Veyra Engine game. The rules are a pure function of the recorded
buttons, so every run can be repeated, measured and filmed.

## The loop

1. Change one thing.
2. `npx veyra-engine verify --json` must exit with 0.
3. `npx veyra-engine playtest --runs 20 --json` shows if the game is still
   winnable and how long it takes.
4. `npx veyra-engine shot --at 120,600` and look at the pictures.

## Files

| File | Purpose |
| --- | --- |
| `rules.vey` | All game logic, with `test` blocks at the end |
| `game.json` | Level objects, parameters, controls, values, sounds |
| `main.mjs` | Entry of the page. Calls `startGame` |
| `view.mjs` | Drawing of a 3D game. Reads state, never changes it |
| `bot.mjs` | Plays the game for `playtest`, `shot` and `record` |
| `replays/` | Recorded runs with the expected state hash |
| `test/` | Tests in Node with `node:test` |

## Commands

All commands accept `--json` and exit with 1 on failure.

```sh
npx veyra-engine run                          # live page, F9 saves a replay
npx veyra-engine playtest --seed 7 --trace 60 # one run, state once per second
npx veyra-engine playtest --random --runs 50  # look for crashes
npx veyra-engine playtest --expect won --save replays/route.json
npx veyra-engine playtest --replay replays/first-win.json
npx veyra-engine shot --at 300 --no-ui
npx veyra-engine record --from 0 --to 600     # clips/run.mp4
npx veyra-engine verify --update              # accept an intended change
npx veyra-engine build
```

## Rules that keep replays valid

- Read input only from `command` with `playHeld(command, ACT_left)`.
- Keep all state in Veyra. Use `rng` for chance. The view and the bot never
  write to the simulation.
- Advance one fixed tick per call. `PLAY_DT` is its length in seconds.
- `game.json` parameters become constants. `ACT_` and `EVT_` constants come
  from its actions and events. `playEmit(EVT_x, x, y)` shows an effect and
  plays its sound.
- A changed hash in `verify` means the game plays differently. Run
  `verify --update` only if that was the goal, and say so in the commit.

`npx veyra guide <term>` explains the language, for example `npx veyra guide
field`. Compiler errors name the file, line and column.
