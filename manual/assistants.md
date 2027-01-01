# Editors and coding assistants

The language reference, diagnostics and examples can be consumed without an account or a model-specific server. The compiler does not send source to a model.

For a coding assistant that supports local tools, [connect the Veyra MCP server](mcp.md). It can check proposed changes, compare two runs and point to the first field that differs.

## Prepare only one function

Try [Edit one function](https://veyra-lang.github.io/veyra/context/). In the flight exercise, the gate rule occupies one line. The compiler selects that line, its tolerance, one call and a related test. In the recorded request that took 155 text tokens, compared with 6,247 for the same goal and complete Veyra program. The [study](agent-context.md) also includes ten short lessons, where nearby lines can be a better choice.

Choose **Catch a side effect** and then **Check change**. The requested velocity correction passes both tests. The observed x coordinate still changes from 0.5 to 0.625. Choose **Protect position** to add the missing assertion. The very same reply now fails. Send that small example to the assistant if the source is safe to share.

For one local file run `veyra focus game.vey --goal "change gate clearance"`, repeat with a function name, and verify an answer with [`veyra patch`](agent-context.md). The [two-tool MCP mode](mcp.md) lets a connected client perform those steps against the exact project chosen at launch. The extension's **Copy Task and Preserve Original** command below includes the whole document.

For a small local exercise, save this program as `fare.vey`. Ask the assistant to change the fare without changing the number of tickets. Run `veyra run fare.vey total` before the edit to check that four tickets cost 72.

```veyra
fn line(fare: int) -> int = 4 * fare

pub fn total() -> int {
    let fare = 18
    return line(fare: fare)
}
```

## Configure VS Code

Download [Veyra 0.4.0 for VS Code](https://veyra-lang.github.io/veyra/downloads/veyra-0.4.0.vsix) or the [current extension](https://veyra-lang.github.io/veyra/downloads/veyra.vsix). In the Extensions view, select **Install from VSIX** and choose the downloaded file. Use desktop VS Code 1.90 or later. The package includes its own compiler, worker and trace viewer.

Open a `.vey` document. Syntax colouring, hover, completions, Go to Definition, Find All References and the document outline use the current text. The Problems panel receives the first compiler diagnostic. Type `example` in the completion menu to insert a checked starter. **Format Document** uses the same formatter as `veyra fmt`.

These features work in [Restricted Mode](https://code.visualstudio.com/api/extension-guides/workspace-trust). Nothing in the source is executed on open, change or save. Commands that run code, prepare tasks or work with a preserved source require a trusted workspace. Only trust code you have reviewed.

### Try a review without an agent

Save this program as `tickets.vey` or paste it into a new document with Veyra selected as the language.

```veyra
pub fn total(count: int, fare: int = 18) -> int = count * fare

test "four tickets" {
    assert total(4) == 72
}
```

Open the Command Palette and type **Veyra**.

1. Choose **Run Public Function**. Enter `4` and inspect the result 72 in the Veyra output channel. Use spaces or commas between arguments. Trailing defaults may be omitted.
2. Run **Preserve Original for Review**. The extension stores one snapshot in memory. Edit `count * fare` to `count + fare` and change the expected result to 22 in the current document.
3. **Run Document Tests** now passes. Execute **Check Against Preserved Tests**. The proposed implementation still has to satisfy the old assertion. The extension opens its read-only location and reports the observed 22 and expected 72.
4. Use **Compare Preserved and Current Source**. Restore multiplication and the original assertion. Verify again. **Forget Preserved Version** clears the snapshot. Closing the extension host also releases it.

The original and proposed tests run in separate modules. A failure in the preserved tests stops the review before candidate tests run. Removing or changing an existing public entry also fails review. A preserved source without tests supplies an interface check only. Review can use an edited copy in the same document or a proposal open in another tab. The output lists missing original test names even when the candidate still passes those tests. The editor leaves the document unchanged.

The interface check protects named charts. Removing a chart, changing one of its channels or swapping the width and height of a heatmap fails review even when the data buffer stays the same size.

The interface check also protects a declared WebGPU entry. Changing the body of a kernel can be a valid edit. Removing its `kernel` modifier can leave the CPU signature unchanged while breaking the GPU application. The review reports that loss separately. It checks the entry name and operation kind. Run the game's actual rendering tests to check the shader's behaviour.

### Work with several files

Suppose an invoice calls a pricing function in another document. In a trusted workspace, open both `rates.vey` and `invoice.vey` from the [two-file example](cli.md#multiple-source-files).

1. Make `invoice.vey` active. Choose **Veyra · Link Open Files**.
2. Select `rates.vey` and choose **Link these files**. For several dependencies, select them one at a time in build order. The active document always comes last.
3. Go to Definition on `TAX` in the invoice. The editor takes you to the rate declaration. Return to the invoice and run `main` with its default. The answer is 321.
4. Change `TAX` from 7 to 9 without saving the tab. Run again to get 327. The editor checks all linked documents together. **Run Document Tests** selects tests from the active document, with all dependencies available. **Open line** in a trace can jump into another linked tab.
5. Choose **Unlink Open Files** to check each document separately. Closing a member also ends the link. A second link replaces the current group.

Only the chosen open documents participate. Their file names must be distinct. The extension stores one linked project in memory and never scans neighbouring folders. If a member changes, a calculation in progress is cancelled and jumps from an old trace become unavailable.

Use the main document for a task or review. Preserving it also records the contents and order of its dependencies. An edit to any dependency requires you to restore that file or deliberately preserve a fresh baseline. To review a different main file against the original, link the same dependencies to the new tab in the same order. To update a dependency itself, choose it as the main document for a separate review when the program can compile in that order.

### Prepare a local task

With the original source active, choose **Copy Task and Preserve Original**. Enter a goal. This action runs the local checks, then places the entire document, request, examples and diagnostic information on the clipboard. It replaces the preserved version, including when a diagnostic is present. In a linked project the prompt lists the files first. The clipboard will include **all selected source texts**, including unsaved edits.

Read the clipboard content before pasting it anywhere. The task lists available GPU entries when the module declares them. In its JSON section, `"-0"`, `"NaN"`, `"Infinity"` and `"-Infinity"` preserve numeric defaults that plain JSON numbers cannot distinguish. The extension sends no text to a model or service. Open a proposed replacement in a separate Veyra tab and use **Check Against Preserved Tests** before accepting it.

### Check a repair

When the preserved version fails to compile, normal review stops and offers **Check repair**. Choosing it explicitly starts a separate check without comparing the previous public interface. If the original parses, its tests still run against the new implementation. If parsing fails, the original document's assertions are unavailable. Tests from linked dependencies are still checked against the proposal. Inspect the reported count of retained tests. A successful compilation without tests provides no behavioural evidence.

### Isolate a failing input

For a sampled test the runner tries to reproduce the first eligible failure with a smaller input. For example, a check that a value stays below 256 may fail on a very large integer and again at 256. A failure that depends on shared state may need the first several trials and the same seed. The extension reports the confirmed example and its test source in the output channel or the Testing view.

Choose **Open Reproducing Test**. The extension appends the test to a new, unsaved copy of the proposed module and selects its declaration. The original source stays unchanged. If the combined text exceeds the editor limit, the new tab contains the generated test alone. Editing the proposal invalidates the previous example. Reduction has a separate probe budget and can return no example. The original diagnostic remains available.

### Trace a selected test

The Testing view lists tests in open documents. Use **Run test** or **Trace test** above an individual case, or choose **Record Offline Trace** to select a test or a public function. **Open line** reveals the selected frame in the document. Source changes disable jumps from obsolete recordings. **Save replay** produces a self-contained HTML file. The JSON and HTML exports include source excerpts and runtime values. Choose a new local file for each export.

A worker accepts one calculation at a time. Each run uses a 15-second deadline, 10 million execution units per invocation and up to 64 MiB of declared Veyra memory. Each test starts from fresh state, with a second optimized pass for tests that pass in debug mode. **Cancel Local Calculation**, editing the active program, closing the document or extension shutdown stops the worker. The worker runs within the extension host. It does not provide an operating-system sandbox.

The live analysis limit is 512,000 UTF-16 code units across a linked project or one standalone document. A test batch accepts up to 512 cases. A replay retains up to 220 sampled frames in 2 MiB. Use `--with` to reproduce a linked build or review on the command line.

### Other language clients

Install `@veyra-lang/veyra` and start `node_modules/.bin/veyra-lsp` over standard input and output. Associate the `veyra` language ID with `.vey`. The server uses UTF-16 positions and full document synchronisation. It publishes the first compiler diagnostic. By default every document is independent. The protocol follows [Language Server Protocol 3.17](https://microsoft.github.io/language-server-protocol/specifications/lsp/3.17/specification/).

A client can group open document URIs by sending this object in `initialize.params.initializationOptions`.

```json
{
  "veyraProjects": [
    ["file:///game/rates.vey", "file:///game/invoice.vey"]
  ]
}
```

Open each file through `textDocument/didOpen` with its complete text. The server treats each URI as a label. It never opens a file from disk or follows a network address. Until every group member is available, the client sees a notice about missing documents. A change to one file updates diagnostics in the other members. Hover, completion, definitions and references can cross files. Formatting and outline requests stay local to the specified document.

To change groups, pass the same object as `workspace/didChangeConfiguration.params.settings`. Use an empty `veyraProjects` list to unlink all groups. Each URI belongs to at most one group. In a custom editor, `projectInfo([{name, source}, …])` from `@veyra-lang/veyra/language-service` returns a map keyed by those names.

Run [a complete example](first-project.md) to create a project, prepare a request and review a reply against a preserved test file.

## Give a model a compact reference

```sh
npx veyra guide
npx veyra guide world --json
npx veyra guide ai --json
```

Topics include `start`, `properties`, `types`, `flow`, `arrays`, `ai`, `world`, `motion`, `packet` and `bytes`. The JSON result has a format identifier, an `examples` map and plain text. Each example is an independent program checked by the test suite. A model that can read URLs can start with [llms.txt](https://veyra-lang.github.io/veyra/llms.txt). The index also links the full guide.

Here is a task description you can adapt.

```text
Write one .vey module.
Inputs are two real buffers with 256 elements each.
Export distance() returning the squared Euclidean distance as real.
Keep storage under 4096 payload bytes.
Include tests for identical vectors and one changed coordinate.
Use the local Veyra reference. Do not invent methods or host APIs.
Return the source and list the host-visible array names.
```

A short solution uses explicit buffers and one loop.

```veyra
buffer a: real[256]
buffer b: real[256]

pub fn distance() -> real {
    var sum = 0.0
    for i in 0..a.len {
        sum += sqr(a[i] - b[i])
    }
    return sum
}

test "zero" {
    assert distance() == 0.0
}

test "one axis" {
    b[9] = 3.0
    assert distance() == 9.0
}
```

## Close the feedback loop

1. Pass the current example, memory ceiling and expected exports to the assistant.
2. Run `veyra check file.vey --max-bytes 16MiB --json`, replacing the ceiling with the application budget. For unsaved text, send the file on standard input to `veyra check - --json`.
3. Return just the first diagnostic and the relevant input lines. A proposed correction should preserve the public data layout.
4. Review the source. Run `veyra test file.vey --coverage --json` in an isolated environment. Do not grant a generated program access to credentials.
5. Check `manifest.footprint` and `manifest.functions`. If a valid program fails an example, use the [debugger](debugging.md) to return the failing values.

These interfaces are portable text and structured data. Ease of use has not been measured across all language models. A type-correct response can still encode a wrong algorithm. Check the [licence](https://github.com/veyra-lang/veyra/blob/main/LICENSE) before providing the project to any model or service.
