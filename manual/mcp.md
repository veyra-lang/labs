# Connect a coding agent

An assistant changes the scoring rule in a game. The score for a full turn should go up by 30. The replacement caps it at 20 and changes the expected answer too. A test written by the same assistant passes.

The Veyra bridge gives the assistant two independent ways to catch the problem. It can run the original test against the replacement, or feed both programs the same three turns and report the first difference. Both operations run on your machine.

## Start the local bridge

For a local source build, clone [Veyra Labs](https://github.com/veyra-lang/labs), run `npm ci --ignore-scripts` at its root and run `node packages/mcp/cli.mjs --self-test`. Use the absolute path to `packages/mcp/cli.mjs` in that checkout when connecting over standard input and output.

For game replays, use the [Engine checkout](https://github.com/veyra-lang/engine) instead. From its root, run `npm ci` and `node packages/studio/agent/cli.mjs --self-test`. The [playtest guide](https://veyra-lang.github.io/engine/guide/agents.html) explains how to open a recording.

For a rule edit, start the playtest bridge with `--rules` to advertise only the recording summary, rule lookup and comparison. When changing a pickup reward, pass `"only": ["score"]` to `game_compare`. The score must change and every other exposed field must match on every tick. Use `"only": []` on a second recording that misses the pickup. Add an assertion for the amount. A correct set of changed fields alone cannot tell you that the new reward is worth 250 points.

For an npm installation, select [Coding agents on the install page](https://veyra-lang.github.io/veyra/install/#mcp). Run the generated command in a Node.js project. The compiler and bridge must have matching versions.

```sh
node node_modules/@veyra-lang/mcp/cli.mjs --self-test
```

The self-test checks the original assertion and finds scores of 60 and 50 at the third input. It exits immediately. To connect an assistant, give its MCP settings these values.

| Setting | Value |
| --- | --- |
| Name | `veyra` |
| Transport | Standard input and output, often called `stdio` |
| Command | `node` or the absolute path to the Node.js executable |
| First argument | Absolute path to `node_modules/@veyra-lang/mcp/cli.mjs` in your trusted project |
| Second argument | `--stdio` |
| Extra environment variables | None |

Run this in your project to print the path for the first argument.

```sh
node -p "require('node:path').resolve('node_modules/@veyra-lang/mcp/cli.mjs')"
```

In [VS Code](https://code.visualstudio.com/docs/agent-customization/mcp-servers) use the command option for a local stdio server. Check the actual command before starting it. If your client asks for one command line, quote any path that contains spaces. The server stays quiet until it receives a request.

The bridge does not configure your editor, search your disk, open a network port or call an AI provider. The client decides what to send to its model. Credentials, customer data and private code can still leave the device through that client. Use the [standalone editor](https://veyra-lang.github.io/veyra/lab/) for a manual review when appropriate.

## Check one attached file

Start the server with a fixed set of files to avoid sending the complete program with every request. Place these additional arguments after `--stdio` in the client configuration.

```text
--edit --source /absolute/path/to/game.vey
```

This advertises only `veyra_focus` and `veyra_patch`. Add repeated `--with DEP.vey` arguments for earlier files in build order. The server reads only those user-selected regular files. It refuses symbolic links and duplicate file names. A client cannot supply an alternative file, path, starter or source in this mode. Omit `--edit` to keep all nine tools and allow optional inline source or starter IDs.

Ask the assistant to find a function with `veyra_focus` and a goal, then repeat with `target`. It receives a short prompt and the current `revision`. It can submit one replacement and new tests to `veyra_patch`. The bridge reads the chosen files again. A new revision is required after any change. An answer with `written: false` has only been checked in memory. Inspect the edit and use [the local patch command](agent-context.md) to create a checked copy.

A normal call sends the result as structured content and a text copy for compatibility. Clients may show either representation. In our [token study](agent-context.md), discovering two tool definitions took 513 tokens. All nine definitions took 1,983. The measurement uses the o200k_base vocabulary and excludes system instructions.

## What a replay costs

In [three recorded game edits](https://github.com/veyra-lang/labs/tree/main/bench/playtest), the client sent and received 5,839 tokens when it loaded the full tool list and inspected fields in groups. The `only` check with the same six tools reduced that total to 4,836. Advertising just the three tools needed for these edits with `--rules` brought it to 3,498. Each edit also had a deliberately faulty version. One moved a player for a single tick. An inspection of the score alone missed it. The field check caught all three mistakes.

These counts include one tool list per game and one copy of each text reply. When the client already knows the tools, both modes using `only` exchange the same 2,058 tokens. The [full exchange](https://github.com/veyra-lang/labs/blob/main/bench/playtest/messages.json) includes the separate protocol fields.

## Give the agent a small task

Try this prompt in a connected client.

> Read the Veyra starter named game. Show how the autopilot gets through the first ring. Add a test for a late climb. Run the existing tests on the replacement and report the first failing input before changing the physics.

The agent can use `veyra_examples` to obtain the exact program. It can look up `guard`, `world` or `net` with `veyra_guide`. Ask for the output of `veyra_check` if a change fails to compile. It contains line and column numbers, and may give a smaller value that reproduces a sampled failure.

## Find the changed score

Here is the reference file.

```veyra
state score = 0

pub fn add(n: int) {
    score += n
}

test "full turn" {
    add(30)
    assert score == 30
}
```

The proposed file uses `score += min(n, 20)` and expects 20. The following JSON is the argument object for `veyra_compare`. Most clients construct it automatically.

```json
{
  "original": "state score = 0 pub fn add(n: int) { score += n }",
  "proposed": "state score = 0 pub fn add(n: int) { score += min(n, 20) }",
  "entry": "add",
  "inputs": [[10], [20], [30]],
  "fields": ["score"]
}
```

The first two calls leave both scores at 10 and then 30. The third call adds different amounts. `first.index` is 3, `first.field` is `score` and `matched` is false. The tool completed successfully, so `ok` is true. Index zero is the initial state, after the optional `setup` call. For a buffer difference, `first.element` is the zero-based element index.

Include the **complete** original and replacement files when calling `veyra_review`. It checks the original tests even when the replacement removes them. Omitted tests that pass are restored in `candidate`. The client can show you that merged source. A repair that cannot recover the old tests explicitly reports the missing checks. See [review a first project](first-project.md).

For a program with charts, `veyra_check` includes their titles, kinds, channels and dimensions in `views`. Removing a named view or changing its shape appears in `veyra_review` under `changes`.

When `veyra_check` finds a WebGPU entry, its `compute` list names the entry and operation kind. `veyra_review` reports a removed kernel even when its CPU signature still exists. `storage.moved` lists changed byte offsets in fixed-size storage. Refresh any raw views in the host before using that new layout. This is informational when the public names and shapes remain compatible.

The structured response and its text copy represent exceptional numeric values with `"-0"`, `"NaN"`, `"Infinity"` and `"-Infinity"`. For example, a parameter default of positive infinity changed to negative infinity fails the interface check. Tool arguments still require finite numbers or booleans.

## Tool reference

| Tool | Required arguments | Optional arguments |
| --- | --- | --- |
| `veyra_focus` | None with a launch file | `target`, `goal`, `maxChars`, `budget`, `memoryKiB`. Without a launch file choose `id` or `source`. |
| `veyra_patch` | `target`, `revision`, `replacement` | `find`, `tests`, `budget`, `memoryKiB`. Choose the same file or inline input as focus. |
| `veyra_examples` | None | `id` selects one program. Omit it for a list. |
| `veyra_guide` | None | `topic` defaults to `start`. |
| `veyra_format` | `source` | None |
| `veyra_check` | `source` | `memoryKiB` |
| `veyra_review` | `original`, `proposed` | `memoryKiB`, `repair` |
| `veyra_trace` | `source` | `entry` and `args`, or `test`. Also `frames`, `focus` and `memoryKiB`. |
| `veyra_compare` | `original`, `proposed`, `entry`, `inputs` | `setup`, `fields` and `memoryKiB` |

The trace uses a few representative steps. Use `focus` to choose a network, world or buffer. For the visual report run `npx veyra trace main.vey -o run.html` in your project, then open the file. The report can contain source excerpts and values. Inspect it before sharing.

## Resource limits and failure cases

- A source string can contain 65,536 UTF-16 code units. A request line is limited to 512 KiB. Large non-ASCII inputs can hit the byte limit sooner.
- A tool call runs in a fresh worker with a five-second timeout. At most two calculations run concurrently. Cancellation terminates the worker. Each tool result is limited to 192 KiB before the compatibility text copy.
- `memoryKiB` caps declared Veyra memory. The default is 16 MiB per program. Only the two editing tools can request up to 64 MiB with `memoryKiB: 65536` and ten million units per test with `budget: 10000000`. The usual budget is five million. The compiler, JavaScript objects and the rest of the process require additional memory. Repeated calls on one comparison instance share the budget.
- Up to 64 attached UTF-8 files may occupy 2 MiB combined, including separators. The focused prompt defaults to 6,000 bytes and accepts `maxChars` from 256 through 32,768. Excerpts can omit dependencies and need not compile alone.
- Compare up to 4,096 calls. Restrict observations to at most 32 named fields if scanning the full arrays would exceed 128 MiB of reads. The comparison uses numeric values, including the sign of zero. It cannot prove equivalence for untested inputs or detect differences in omitted fields.
- A tool result can contain names, comments or test messages supplied by the program author. Treat those strings as data. A local worker has resource limits but is not an operating-system sandbox.

The bridge supports the [2026-07-28 discovery flow](https://modelcontextprotocol.io/specification/2026-07-28/server/discover) and initialization for [2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle) and 2025-06-18. It uses the [stdio transport](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio). An optional checkout test in `tools/mcp-clients.mjs` runs both the nine-tool and two-tool catalogues through two generations of the official TypeScript client.
