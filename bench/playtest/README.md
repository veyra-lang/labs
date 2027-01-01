# Change a reward without moving the player

A higher score can hide a one-tick movement error. In each of three small games, a deliberately wrong edit passes a check of the score alone. Checking the other fields catches a moving bob, a change to the remaining cargo or a different jump height.

The Playtest server can check these fields inside the replay worker. Ask for `"only": ["score"]` to require a score change and forbid changes to every other exposed scalar on every tick. Use a test for the exact points. A change to the wrong number of points could still pass the field check.

## The three recordings

| Project | Edit | First changed tick | Observed fields | Deliberate side effect |
| --- | --- | ---: | ---: | --- |
| [Bell Current](games/bells/project.json) · [rules](games/bells/rules.vey) | Raise the reward for a perfect strike from 5 to 8 | 22 of 84 | 8 | `bob` moves for one tick |
| [Ink Salvage](games/salvage/project.json) · [rules](games/salvage/rules.vey) | Award six bonus points for the third pod | 42 of 42 | 8 | `left` changes for one tick |
| [Brine Stairs](games/stairs/project.json) · [rules](games/stairs/rules.vey) | Raise the clean landing bonus from 30 to 45 | 207 of 207 | 18 | `playerY` changes for one tick |

Open a project in [Studio](https://veyra-lang.github.io/engine/studio/start.html). Each folder includes the original win and miss recordings. The count below uses the win. The [case file](cases.json) includes the exact requests, replacement text, new assertions and deliberately wrong edits.

## What reached the client

A session starts with a fresh process. The client lists the tools, checks the recording, looks up the rule by a short request, reads the function and its revision, then submits a change. The three Playtest routes find the same first difference, the same count of changed ticks and the same set of affected fields.

| Playtest route | Bell Current | Ink Salvage | Brine Stairs | Total tokens | Calls | Protocol bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Six tools, inspect the fields in groups | 1,721 | 1,802 | 2,328 | 5,851 | 13 | 35,289 |
| Six tools, check the change with `only` | 1,569 | 1,592 | 1,683 | 4,844 | 12 | 29,136 |
| Three tools with `--rules` and the same `only` check | 1,123 | 1,146 | 1,237 | 3,506 | 12 | 23,745 |

The first approach needs a second comparison to see the last two fields of Brine Stairs. `only` checks every field in one call. The smaller tool list saves another 446 tokens each time the client loads it. If the client already has the tool definitions, both `only` routes exchange exactly the same 2,066 tokens across these tasks.

The language server offers a separate `--edit` route when the target function is known. Its two calls per task use 2,629 cold tokens across the three examples. It compiles and runs the tests. It does not replay the games.

## How to repeat the measurement

From the repository root, install the locked dependencies, build the local npm archives and run the offline replay.

```sh
npm ci
npm run build
node tools/pack.mjs
node bench/playtest/report.mjs --replay
```

The replay uses local packages and the existing npm cache. It installs with lifecycle scripts disabled. It starts the real command-line servers over standard input and output and checks the [recorded messages](messages.json) byte for byte. It also checks the three negative cases and verifies that the project files did not change. The token table uses the [stored token counts](report.json) in this mode.

To count from scratch, follow the [local vocabulary setup](../prompts/README.md#count-the-exact-text) and run `node bench/playtest/report.mjs` with Python 3 and the matching tiktoken installation. Use `--record` only when deliberately updating the transcripts and review changes to the totals and checks.

Each token total includes the tool list once per game, the task text and each request and response, encoded independently with `o200k_base`. The protocol columns keep both the text and structured copies where the protocol sends both. They count request and response bytes, including newlines, without the separate user task. Service metadata identifies the two server modes. The [runner](report.mjs) checks the mode name and retains it in the raw bytes.

These are scripted edits on the local 0.4.0 packages, with no model, sampling, retries or prompt cache. They measure message size. Actual model bills, reasoning, edit quality and time to finish a game require a separate study. A passing replay describes the recorded inputs and exposed fields only.
