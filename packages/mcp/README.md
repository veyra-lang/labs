# Veyra tools for coding agents

A local MCP server for Veyra. Choose a project at launch, use an embedded example or supply source text. Requests cannot select filesystem paths, run shell commands or send code to a model.

For a source checkout, clone [Veyra Labs](https://github.com/veyra-lang/labs), run `npm ci --ignore-scripts` at the root and run `node packages/mcp/cli.mjs --self-test`. Point your editor at the absolute path to `packages/mcp/cli.mjs` in that checkout.

For the npm package, install the [matching release](https://veyra-lang.github.io/veyra/install/#mcp) in a Node.js project. Check the bridge before connecting an editor.

```sh
node node_modules/@veyra-lang/mcp/cli.mjs --self-test
```

For the stdio transport, use `node` as the executable. Pass the absolute path to the installed `@veyra-lang/mcp/cli.mjs` followed by `--stdio` as two arguments. This keeps the editor on a known package version. The process waits for input when run without arguments.

## Check a single function

Add `--edit --source /absolute/path/game.vey` to the launch arguments. The server advertises just two tools. Optional dependencies use `--with FILE.vey` in build order. A client cannot change the attached input in this mode.

1. Ask for `veyra_focus` with a goal and target function. Omit the target to get suggestions.
2. Submit the same target, the returned revision and a replacement body to `veyra_patch`. Include a test that would have failed before the edit.
3. Review the small result. The bridge checks an in-memory copy. See [Edit one function](https://veyra-lang.github.io/veyra/guide/agent-context.html) to save a revision through the CLI.

## A first request with the full catalogue

Ask the assistant to use `veyra_examples` with `id: "game"`. Have it propose one change to the pilot and check the whole replacement against the original with `veyra_review`. Keep a clean copy of the original.

| Tool | Purpose |
| --- | --- |
| `veyra_focus` | Select one function, its declarations and a related test, or search for targets. |
| `veyra_patch` | Check one function body against the prior revision. Count new assertions that distinguish the edit. |
| `veyra_examples` | List 34 local starting points or load a working program by ID. |
| `veyra_guide` | Get a keyword, its implementation or a short example. |
| `veyra_check` | Type-check the module and run its tests. Returns storage limits, diagnostics and eligible smaller counterexamples. |
| `veyra_review` | Run the reference assertions and check the candidate's tests and interface. Return restored test source when the candidate dropped tests. |
| `veyra_trace` | Return a bounded sample of a function call or failing assertion. |
| `veyra_compare` | Find the first change in a sequence of function calls. Compare returns, globals and array elements. |
| `veyra_format` | Produce formatted source. |

The server accepts newline-delimited UTF-8 messages. Its only runtime dependency is the Veyra compiler. Source text and results still pass through the calling client, which may forward them to a model provider. Review the [configuration and limits](https://veyra-lang.github.io/veyra/guide/mcp.html) before sharing private code.
