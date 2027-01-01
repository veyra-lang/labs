# Edit one function

A flight gate accepts a glider up to 14 altitude units from its centre. You want 15. The game has 115 declarations. Which ones need to be in the request?

Open [Edit one function](https://veyra-lang.github.io/veyra/context/). The first example shows the gate rule, its tolerance, one place that uses it and a related test. The complete program stays available under **Full source**.

1. Choose **Test old code**. The proposed check at 14.5 fails on the original gate.
2. Choose **Check change**. The sample increases the tolerance by one. All nine original tests pass. The new test passes too. Veyra also reports that the new assertion failed on the old body.
3. Choose **See changes** to inspect the exact replacement and test. **Save checked file** downloads the revised program. Editing the reply disables this action until the next successful check.
4. Choose **Use my code** to open a local UTF-8 file or paste a program. Describe your goal, then choose **Suggest functions**. Select a function and prepare a request.

The examples use hand-written answers. The page runs a compiler and tests in a local worker. You decide whether to copy the request and share it with another tool. Comments and names from your files may be sensitive. Inspect the text before sending it anywhere. Your edits last until you close the tab. Save a copy first.

## Use the command line

Use the installed `veyra` executable or the standalone POSIX compiler built with `make`. The latter uses a C11 toolchain for checks that execute tests. The following example runs from a checkout. First look for a function, then select it by name.

```sh
veyra focus examples/pilot.vey --goal "Change the gate mark"
veyra focus examples/pilot.vey mark --goal "Give the gate one extra unit"
```

The first line of the second answer starts with `Base`. Keep its 64 hexadecimal characters. They identify the target and the exact ordered, named source files, including comments. A change to a dependency invalidates the revision even when the edited function still looks identical.

Put `abs(delta) <= OPENING + 1.0` in `answer.txt` and the following extra test in `gate.vey`.

```text
test "gate tolerance" {
    assert mark(14.5) == 1
    assert mark(-15.1) == -1
    assert mark(15.1) == -2
}
```

Replace `HASH` with the saved revision. The first call writes nothing to the project. The second saves a separate file after checking the edit.

```sh
veyra patch examples/pilot.vey mark --base HASH --find "abs(delta) <= OPENING" --replacement answer.txt --tests gate.vey
veyra patch examples/pilot.vey mark --base HASH --find "abs(delta) <= OPENING" --replacement answer.txt --tests gate.vey -o wider.vey
veyra test wider.vey
```

An existing output file is refused. When using `--find`, match one exact span of complete tokens inside the function body. The command removes a single terminal newline from the replacement file for this mode. Omit `--find` to supply a new block starting with `{` or an expression starting with `=`. A complete function is also accepted if its signature matches. Add only `test` declarations in the test file. The compiler checks every top-level boundary again.

Relative file imports are part of the source revision in both commands. For explicit units pass earlier files with repeated `--with FILE` in build order. Use distinct file names. Only the main file is editable. Command-line output from `-o` contains just the updated main file, so keep its dependencies. The browser combines the built-in bridge example with its shared physics source for a single-file download.

## What gets selected

The compiler resolves names and follows dependencies, including constant dimensions and field definitions. It walks the call graph in reverse to locate the closest test. If several tests are equally close it prefers the shortest. Search ranks up to six local functions using words in the name, body and referenced declarations. This is a lexical search. A vague request may choose the wrong function.

| Result | What you can do |
| --- | --- |
| `tested` | Compile the standalone subset and run the included original test. The focus command already did both. |
| `compiled` | Compile the standalone subset. No original test connects to the function. |
| `contract` | Read the entire function with selected declarations, nearby calls or tests. Helpers may be signatures only. Do not execute this excerpt on its own. |

Use `--module` for the standalone subset alone. It fails if the full dependency closure does not fit or its test fails. Use `--json` to retain the revision, line range and prompt alongside that source. The browser action **Save standalone .vey** requests the larger standalone subset. It can contain more code than the prompt.

`patch` tests the full combined source. Every candidate test starts with fresh state. Checks run on a diagnostic build and an optimized build. Added tests also run against the original body. Only an assertion that fails there and passes on the edit counts as `distinguished`. A trap such as division by zero remains `unresolved`. Passing both versions demonstrates an invariant. If the original has no tests, the result says so.

## Find a change the tests missed

Choose **Catch a side effect** on the [review page](https://veyra-lang.github.io/veyra/context/). The proposed `gust` should change velocity without moving the player. A sample answer also increments `x` by 0.125. The original packet test and the new velocity test both pass.

The page separately runs `anchor(.5, .5, 0, 0)` followed by `gust()` and reads the actual position. It reports 0.625. Choose **Protect position**. The new assertion now rejects the reply with `V3003` and shows the expected 0.5 and observed 0.625. Remove `x += .125` and check again. This is a probe for that particular game. When editing another program, add assertions for the effects that must remain unchanged.

## Check the model results

The [local evaluation](https://veyra-lang.github.io/veyra/context/#exam) measures 30 changes to real functions, across 17 projects, ten short lessons and three recorded games. The model receives the task and the compiler's selection of source declarations. It must preserve the signature and pass existing and held-out tests. Only the last condition allows retries. It reuses the first response with examples and permits up to five further attempts with feedback. A failed held-out check reveals no expected value.

| Local 4-bit model | Task only | With examples | With feedback |
| --- | ---: | ---: | ---: |
| Qwen2.5 Coder 1.5B | 0/30 | 0/30 | 0/30 |
| Qwen3 4B Instruct 2507 | 4/30 | 7/30 | 9/30 |
| SmolLM3 3B | 1/30 | 0/30 | 0/30 |

One greedy run per condition gives a small sample. A malformed response counts as a failure. The best feedback score was 30%, with 4.6 attempts per task including failures. These scores describe a specific editing protocol. The compiler and verifier can still miss defects outside the tests. The repository contains the prompts, model revisions and answer logs in `bench/exam`. Run `node bench/exam/replay.mjs --current` to recheck them locally.

## Compare 30 integer rules

Choose a language under **Task set** to compare Veyra, Zig and MoonBit on the same expressions. All three get identical goals, the old rule and two integers between 0 and 128. A valid expression must compile to WebAssembly and produce the requested output on 2,116 pairs. After scoring, an independent replay checks accepted expressions on all 16,641 pairs.

| Local 4-bit model | Language | Task only | With examples | With feedback |
| --- | --- | ---: | ---: | ---: |
| Qwen2.5 Coder 1.5B | Veyra | 0 | 0 | 0 |
| Qwen2.5 Coder 1.5B | Zig | 0 | 0 | 0 |
| Qwen2.5 Coder 1.5B | MoonBit | 0 | 0 | 1 |
| Qwen3 4B | Veyra | 18 | 11 | 18 |
| Qwen3 4B | Zig | 6 | 6 | 14 |
| Qwen3 4B | MoonBit | 5 | 7 | 8 |
| SmolLM3 3B | Veyra | 1 | 0 | 0 |
| SmolLM3 3B | Zig | 2 | 0 | 0 |
| SmolLM3 3B | MoonBit | 1 | 0 | 0 |

Qwen3 solved seven fewer Veyra expressions when shown the five examples. Feedback brought the count back to 18. The integer tasks measure small, constrained edits. They do not predict performance on a complete game. The [experiment files](https://github.com/veyra-lang/labs/tree/main/bench/exam) include the separate project tasks, model settings, recorded answers and offline replay commands.

## Count the messages

The [token study](https://veyra-lang.github.io/veyra/context/#study) uses the local `o200k_base` vocabulary. Every task has a known function, a written goal, a human answer and a test. No language model was queried. Counts describe the chosen messages. They cannot establish accuracy, model cost or throughput.

| Input to the assistant | 17 projects | 10 short tutorials |
| --- | ---: | ---: |
| Full Veyra rules and dependencies | 90,207 | 3,454 |
| Target with ten lines on each side and first direct test | 5,805 | 3,098 |
| Nearby lines plus hand-selected declarations | 6,218 | 3,148 |
| Compiler-selected prompt | 4,907 | 3,194 |

In the flight example the full prompt has 6,247 tokens and the focused prompt has 155. A tiny file can be cheaper to send whole. On the ten short tutorials, nearby source used 96 fewer tokens than focus. On the 17 projects, the smaller compiler prompts retained all 42 items in a hand-selected checklist. Nearby lines contained 12. This measures exact text coverage, which is only one part of a useful answer.

Across the 17 projects, adding the same hand-written reply and final verdict to each prompt gives 93,786, 9,384, 9,797 and 8,486 tokens in table order. Those totals isolate the prompt choice. A separate [MCP](mcp.md) replay counted 12,086 tokens with the user goals, complete tool arguments, each result once and two failed attempts. Discovering two tools adds 513 tokens for their definitions if the client needs them. All nine definitions take 1,983. The transport carries a second compatibility copy. The [study scripts and records](https://github.com/veyra-lang/labs/tree/main/bench/prompts) explain all counts.

## Integrate the checks

`@veyra-lang/veyra/context` exports asynchronous `focus` and `patchFunction`. The JavaScript adapter loads the packaged `veyrac.wasm` in Node. Browser hosts can pass a compiler built by `createCompiler` from `@veyra-lang/veyra/compiler` as `options.compiler`. Run user code in a dedicated worker with cancellation.

```js
import { focus, patchFunction } from '@veyra-lang/veyra/context'

const source = 'pub fn bill(n:int)->int=n*3 test "unit" {assert bill(1)==3}'
const request = await focus(source, {
  target: 'bill',
  goal: 'Limit the bill to 15.',
})
if (!request.ok) throw Error(request.diagnostic.message)
const check = await patchFunction(source, {
  target: request.target,
  revision: request.revision,
  replacement: '= min(n*3,15)',
  tests: 'test "cap" {assert bill(20)==15}',
})
if (!check.ok) throw Error(check.diagnostic.message)
console.log(check.checks.distinguished)
```

This prints `1`. The verified source is `check.source`. Neither method writes it. For multiple files, pass `file` and an ordered array of `{ name, source }` records in `dependencies` to both calls.

## Limits

- Up to 64 UTF-8 files with 2 MiB combined, including separators. The editable file comes last. Limit each patch text and test addition to 65,536 UTF-16 code units in the JavaScript adapter.
- The prompt defaults to 6,000 UTF-8 bytes. `--max-chars` accepts 256 to 65,536 and conservatively counts bytes. The MCP request caps this at 32,768.
- Declared storage defaults to 16 MiB including list capacities. Use `--max-bytes 67108864` for at most 64 MiB if necessary. The compiler and host require additional memory.
- Each test has a five-million step budget by default. Check for an unintended loop before trying `--budget 10000000`. Every suite accepts up to 512 tests. The Wasm adapter also bounds total test work and memory allocations. The command-line worker times out after ten seconds, the page after eight and MCP after five.
- The POSIX command runs generated native tests in a private temporary directory with CPU, elapsed-time and file-size limits. This is not a security sandbox. Review code and keep credentials out of untrusted development environments.
