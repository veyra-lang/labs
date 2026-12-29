# How much code does one edit need?

This is a fixed-message study. Every edit changes a real Veyra source file in memory. A person supplied the request and a specific answer, including a new test. No model generated a result or reviewed its quality. Token counts are counts of text encoded separately with `o200k_base`. They are not a provider bill.

## Reproduce the checks

Run these commands from the repository root. The first replays the checked-in messages and compares source revisions, test outcomes, hashes and captured transcripts. No Python packages or network are needed. The remaining commands verify the standalone POSIX compiler and exercise the offline page in local browser test profiles.

```sh
node bench/prompts/report.mjs --replay
node tools/agent-source.mjs --check
node --test tests/agent-context.test.mjs tests/agent-edits.test.mjs tests/mcp.test.mjs
make verify
node tools/agent-native-test.mjs build/veyra
node tools/agent-context-test.mjs
```

The CLI test uses a fresh directory, copies just the selected source units and restricts PATH to `/usr/bin:/bin`. The native compiler uses the local C11 toolchain. The page test uses Playwright Core with Chromium and WebKit. It writes the temporary page and screenshots under `.tmp/agent-review`.

## Count the exact text

This optional setup downloads only the public Python package and vocabulary. The study never sends source to a service. You can instead provide the two files from a previous installation on an offline machine.

```sh
mkdir -p .tmp/agent-tokens
python3 -I -m pip --isolated install --target .tmp/agent-tokens/python tiktoken==0.12.0
curl -fL https://openaipublic.blob.core.windows.net/encodings/o200k_base.tiktoken -o .tmp/agent-tokens/o200k_base.tiktoken
node bench/prompts/report.mjs
```

The script checks the exact tiktoken release and the vocabulary checksum before using a temporary local cache. Socket access is blocked in the Python process. Use `--tokens DIR` to choose another folder with the same layout. A normal run compares every count with the report. Only `--record` updates [report.json](report.json) and [trace.json](trace.json). Always inspect changes to the source fixtures and their goals before refreshing the record.

For a second study with real game recordings, see [Playtest](../playtest/README.md). It uses the same tokenizer and separate counts for protocol frames.

## Cases and comparisons

[cases.mjs](cases.mjs) contains 17 edits across games, drawing, an attention demonstration, training, services and networking. [starter-cases.mjs](starter-cases.mjs) separately exercises all ten working tutorial files. The intentionally broken ticket example is excluded. Cases were chosen by the authors. They are neither random samples of existing software nor a blind model evaluation.

Each run starts with a known target function. Function discovery and tool selection are excluded from the matched prompt counts. Full means the combined Veyra program plus its required Veyra dependencies. It excludes unrelated host code, assets, generated files and build tools. All four prompts start with the same user goal and reply instructions.

- `full` includes that complete program, joined in build order.
- `near` includes the full function and ten lines before and after it. The first complete top-level test that directly calls the target is included if present. Duplicate lines at the same source position are merged.
- `guided` starts with the same window and gets manually chosen declarations for free. Each declaration includes any following indented lines and closing brace.
- `focused` is the literal prompt from `veyra_focus`, including scope notes. The compiler follows declaration references and test callers. A compact excerpt can contain signatures and a use site instead of helper bodies.

The `needs` phrases were chosen by the authors and are visible in the fixtures. Coverage checks their literal presence, not a model's understanding. `matchedMessages` adds the same hand-written JSON answer and the final check result to each prompt. The sum isolates the prompt choice. Retries are accounted for separately in the actual tool exchange.

## Local dialogue and costs

Every task starts its own real stdio server with a preselected local file and any ordered dependencies. The client calls `tools/list`, `veyra_focus` and `veyra_patch`. The same calls run with the two-tool `--edit` catalogue and the standard nine-tool catalogue. Content must match. Every passing patch also passes a direct Wasm check. Its extra test must fail by assertion on the previous body. The island fixture contains no pre-existing tests. Its one new check is the entire behavioural evidence for that case.

The island's two growing lists push declared capacity over the default 16 MiB. The first focus attempt returns `V8013`. The retry explicitly requests 65,536 KiB. The rune game exceeds five million steps in a preserved test, so the patch is retried at ten million after `V3004`. The record includes all failed requests and replies. No elapsed time or machine identity is part of the trace.

| Field | What was counted |
| --- | --- |
| `tokens.exchange` | User goal once, then each tool name with its full arguments and a single compatibility text response. The goal appears again inside the first call. |
| `tokens.failedAttempts` | The subset of the exchange consumed by failed calls and their responses. |
| `catalogs.edit.definitions` | Tokenized two-tool JSON definitions. Add once per uncached discovery. |
| `catalogs.all.definitions` | Same measurement for all nine tools. |
| `tokens.wire`, `tokens.wireAll` | Exact JSON-RPC call lines in the two modes, including newlines, metadata and the duplicated structured result. User text outside the wire and discovery are separate. |
| `catalogs.*.wire` | Request and response lines for `tools/list`. |

For a cold single edit, add the relevant definitions to the exchange, or discovery wire to the matching wire measure. Never add both views. The client may inject project instructions, charge for other messages or retain conversation history. Those costs and any provider caching are unknown.

The [trace](trace.json) includes full local conversations for the island, the rune exercise and the prediction change. Other rows include the hash of the exact call lines. The [state probe](study.mjs) deliberately adds a write to `x` inside `gust`. The new velocity test passes, but the object moves from 0.5 to 0.625. Adding the expected position catches the hidden write. The guarded intended edit passes.
