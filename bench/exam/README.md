# Can a local model change a game rule?

The strongest result on 30 Veyra project edits was 9 passes with examples and feedback. Seven of these passed on the first answer, one on the second and one on the third. The 21 failed tasks used all six attempts. A single greedy completion can be quite sensitive to the response format. No paid service, tool call by a model or human correction was part of the run.

<!-- scores -->
### Project edits

588 model calls and 90 reused first answers. Each cell in the three score columns counts successes out of 30. The last two columns describe the feedback condition.

| Model | Language | Task only | Examples | Feedback | Mean tries | Solved on tries 1 to 6 |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Qwen2.5-Coder-1.5B-Instruct | Veyra | 0 | 0 | 0 | 6.00 | 0, 0, 0, 0, 0, 0 |
| Qwen3-4B-Instruct-2507 | Veyra | 4 | 7 | 9 | 4.60 | 7, 1, 1, 0, 0, 0 |
| SmolLM3-3B | Veyra | 1 | 0 | 0 | 6.00 | 0, 0, 0, 0, 0, 0 |

### Matched integer expressions

1,706 model calls and 270 reused first answers. Each cell in the three score columns counts successes out of 30. The last two columns describe the feedback condition.

| Model | Language | Task only | Examples | Feedback | Mean tries | Solved on tries 1 to 6 |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Qwen2.5-Coder-1.5B-Instruct | Veyra | 0 | 0 | 0 | 6.00 | 0, 0, 0, 0, 0, 0 |
| Qwen2.5-Coder-1.5B-Instruct | Zig | 0 | 0 | 0 | 6.00 | 0, 0, 0, 0, 0, 0 |
| Qwen2.5-Coder-1.5B-Instruct | MoonBit | 0 | 0 | 1 | 5.87 | 0, 1, 0, 0, 0, 0 |
| Qwen3-4B-Instruct-2507 | Veyra | 18 | 11 | 18 | 3.33 | 11, 5, 1, 1, 0, 0 |
| Qwen3-4B-Instruct-2507 | Zig | 6 | 6 | 14 | 3.97 | 6, 7, 1, 0, 0, 0 |
| Qwen3-4B-Instruct-2507 | MoonBit | 5 | 7 | 8 | 4.70 | 7, 1, 0, 0, 0, 0 |
| SmolLM3-3B | Veyra | 1 | 0 | 0 | 6.00 | 0, 0, 0, 0, 0, 0 |
| SmolLM3-3B | Zig | 2 | 0 | 0 | 6.00 | 0, 0, 0, 0, 0, 0 |
| SmolLM3-3B | MoonBit | 1 | 0 | 0 | 6.00 | 0, 0, 0, 0, 0, 0 |

<!-- end scores -->

## What a pass means

The project track uses 17 project edits, ten short exercises and three game edits. See [the cases](cases.mjs), [project tasks](../prompts/cases.mjs), [short tasks](../prompts/starter-cases.mjs) and [recorded games](../playtest/cases.json). The context comes from the compiler's focus operation. A response must replace just one function, preserve the signature, pass the original checks and new checks and distinguish the result from the original. Verification uses both a diagnostic and an optimized build. A single Markdown fence is accepted around the complete response. A no-op, an invalid patch or a failing test earns zero.

Calibration checks 30 known changes, 61 original tests and 33 additional tests. It rejects the unchanged bodies. The original retry rule overflows in checked mode, so its assertion is checked again with wrapping arithmetic. The intentionally bad side-effect controls also have to fail. The recorded relay and stairs source files keep those tasks stable as the original projects evolve. The [calibration record](calibration.json) fixes compiler bytes, task revisions, limits and both initial prompts.

The [paired track](paired/tasks.mjs) uses a separate population of 30 rules. Each model sees the same goals and original behavior in all three languages. Each answer replaces one integer expression in a two-argument function. A short allowlist enforces the response shape before compilation. Zig and MoonBit use their own compilers. All three produce import-free Wasm. The checks compare against independent JavaScript rules on a fixed 46 by 46 grid. Reference answers must pass and each original expression must compile and fail a behavior check. The replay additionally checks accepted answers over the full 129 by 129 integer domain. This last check happens after scoring and provides no feedback to a model.

The two tracks answer different questions. Only the second supports direct comparison on identical edits. These small fixed collections are public and are neither random samples nor a blind benchmark. Results include adherence to the output format, example choices, language familiarity and compiler diagnostics. The integer rules favor short arithmetic and conditionals. They do not cover whole programs, standard libraries or tool-assisted development. They cannot establish a general language ranking.

## What the model sees

- **Task only** includes a goal, source excerpt and response instructions.
- **Examples** also supplies [one page](page.vey) in the project track or five matching examples in the requested language in the paired track.
- **Feedback** starts with the exact same examples response. After a failure the next prompt includes the task, examples, latest answer and public diagnostic or a generic test outcome. It omits the hidden test, inputs and expected value. A solve stops the session. Five further attempts are allowed. The mean includes failures.

The local Apple silicon run used Python 3.11, MLX 0.33.0, mlx-lm 0.32.2, Transformers 5.27.1 and tokenizers 0.23.3. The three snapshots are 4-bit MLX models. Each uses its own chat template with thinking disabled, one user message, seed 0, greedy sampling and a 512-token response limit. The first line of each JSONL file records exact model and revision, byte count, versions and settings. The remaining lines record prompt hashes, answers, generation metadata and checks. Shared answers are explicitly marked. The [project report](report.json) and [paired report](paired/report.json) include per-task outcomes and transcript hashes. Treat all responses as untrusted text.

The courier input keeps the [original file](fixtures/echo/sim.vey) used during inference. Later formatting changed the indentation of one continuation and therefore the file revision. The formatting check requires the current gallery file to equal the formatted original and compares stripped WebAssembly byte for byte. The separate prompt-size study reads the current gallery source. The stairs task likewise retains its original [stage unit](fixtures/stage.vey).

## Recheck without weights

From the Labs root, run the project track with Node and the local compiler. This rechecks controls, prompt hashes, order, shared answers, stopping rules, diagnostics and scores. It rejects missing or extra responses. The normal local verification includes this check.

```sh
node bench/exam/replay.mjs --current
node bench/exam/tables.mjs
```

The original experiment used Veyra commit `dacf3757cfab5479137774fb5d30091efe732a2d`. Build that revision separately with `make -j3 verify`. Set `EXAM_VEYRA_WASM` to the absolute path of its `build/veyra.wasm` and omit `--current` to enforce the original compiler digest. The current-compiler mode still requires all recorded results and feedback to match. To inspect the effect of a single post-hoc formatting fix, run `node bench/exam/format-impact.mjs`. Prefixing `pub` to a full `fn` response rejected with A1005 cleared that error in 169 Qwen2.5 and 82 SmolLM3 trial rows, including shared responses. No additional answer passed. This probe never changes a score.

The paired replay requires Zig 0.17.1 and MoonBit v1.0.0-rc3+59b6157b9 (2026-12-22). Set `EXAM_ZIG` and `EXAM_MOONC` to the executable paths if they are outside PATH. Build the matching MoonBit core with `moon -C "$MOON_HOME/lib/core" bundle --warn-list -a --target wasm --quiet`. The measured arm64 macOS tool archive had SHA-256 `a9cd546ac6b2580eb84a897d47e4796089521678b9ff52c2a1f753619238bcda`. The core archive digest was `29b5deb23d0deee17dfac59f71a68e74df41d5c6fc3a94a8029a50404c88c5e8`. For exact reproduction check the digests of the archived versions. A moving latest download can change.

```sh
EXAM_MOON_CORE="$MOON_HOME/lib/core/_build/wasm/release/bundle" node bench/exam/replay.mjs --paired --current
```

## Run a new experiment

Use a fresh output directory. Select the target Wasm and both other toolchains before calibration. Do not mix an old calibration with new inference. The optional fetch step uses public model files, reaches the network and needs about 5 GB of free space. The inference process itself uses local files and has remote model code disabled. Reuse matching local weights when available. Greedy samples can still differ across machines and software revisions.

```sh
python3 -m venv .tmp/exam-python
PYTHON="$PWD/.tmp/exam-python/bin/python"
"$PYTHON" -m pip install mlx==0.33.0 mlx-lm==0.32.2 transformers==5.27.1 tokenizers==0.23.3
export EXAM_DIR="$PWD/.tmp/new-exam"
export EXAM_MOON_CORE="$MOON_HOME/lib/core/_build/wasm/release/bundle"
mkdir "$EXAM_DIR" && mkdir -p "$EXAM_DIR/answers" "$EXAM_DIR/paired/answers"
node bench/exam/calibrate.mjs > "$EXAM_DIR/calibration.json"
node bench/exam/paired/calibrate.mjs > "$EXAM_DIR/paired/calibration.json"
for model in qwen25-coder qwen3 smollm3
do
  weights="$PWD/.tmp/model-$model"
  "$PYTHON" bench/exam/fetch_weights.py "$model" "$weights"
  node bench/exam/run.mjs "$PYTHON" "$weights" "$EXAM_DIR/answers/$model.jsonl"
  node bench/exam/run.mjs "$PYTHON" "$weights" "$EXAM_DIR/paired/answers/$model.jsonl" --paired
done
node bench/exam/replay.mjs --record
node bench/exam/replay.mjs --paired --record
node bench/exam/tables.mjs
```

Review the full output, including failed attempts, before replacing a measured series. Keep prior series with their own compiler and tool versions.
