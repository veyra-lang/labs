# Ship a first change with a coding assistant

Start with [the web editor](https://veyra-lang.github.io/veyra/lab/#hello). You need neither a model account nor a local compiler to try the review. The editor runs your program in a worker. It never submits your prompt or calls a model.

## Catch a plausible mistake

1. Open **First function**. It sums the squares from 1 to 10. Run it to see 385.
2. Select **AI review**, then **Start from original**. The second text box is a proposed replacement. Try changing `sqr(i)` to `i` and changing the expected 385 to 55.
3. Choose **Check proposal**. The replacement agrees with its own test. It fails the original one. Veyra shows both numbers, the original assertion and its location.
4. Choose **Start from original** again. Replace `sqr(i)` with `i * i`, leave the expected value at 385 and check again. Choose **Use proposal**, then **Test**. You can undo that replacement in the toolbar.

To use a coding assistant, describe the change in the first box and choose **Prepare task**. Expand **Review the exact text to share** before copying. The task includes source code, examples relevant to the declarations, storage requirements and test results. Paste it into the assistant of your choice. Put its proposed file in the second box. The diff shows insertions and deletions before you accept. If the answer drops tests, the editor restores them and checks the combined file. An edited goal or proposal cancels the previous approval.

For a larger example, choose **Full project** on a demo and open its `TASK.md`. The folder includes a reference copy of each Veyra module. Run `npm run task` for the first module. On a project with several programs, use `npm run task -- --module 2` for the second. The prompt stays on your machine until you share it. Run `npm run review` after the edit, then follow that project's build steps.

## Start a real project

With the [compiler installed](index.md), choose a starter and open the address printed by `npm start`.

```sh
npx veyra new courier --template game
cd courier
npm start
```

Hold Space or press the flight area to climb. Release to glide. The starting program includes an automated pilot that passes six rings using the same button as a human. Read `main.vey` to find the forces and ring checks. The browser only samples the input and draws the scene.

| Template | First experiment |
| --- | --- |
| `game` | Change one ring height. Find out whether the pilot can still pass it. |
| `voxel` | Pick a seed. Tap a column to remove its top block. Compare the solid count. |
| `service` | Type a number of jobs into the local request. Compare 8 jobs with 9 jobs. |
| `model` | Change the training pair and inspect a prediction between the two known measurements. |
| `kiln` | Adjust how long a hot rim turns. Check that the heat across all eight samples stays constant. |
| `night-shift` | Close half a warehouse's loading bays. Observe how many robots have to wait. |

`npx veyra new --list` prints 34 choices. The [experiment library](https://veyra-lang.github.io/veyra/ideas/) explains the thirty small prototypes. Each isolates a single calculation from a larger project proposal.

## Try a service

Start a separate project from the parent directory. Use a second port if the first server is still running.

```sh
npx veyra new dispatch --template service
cd dispatch
node server.mjs 4201
```

Visit `http://127.0.0.1:4201/api/run?value=65`. The response is a JSON object.

```json
{"input":65,"result":9}
```

The batch needs eight full rounds and a ninth round for the last job. A fractional value, a duplicate input or a number outside the declared range gets HTTP 400. Each request starts with a fresh WebAssembly instance. Change `project.json` to adjust the preview range. The server is a local teaching example. It has no user accounts, persistence, distributed rate limiting or public deployment configuration.

## Read the project

- `main.vey` is the editable module and its tests. `reference.vey` is the original source for comparison.
- `app.wasm` is already built. `npm start` can run the included preview before package installation.
- `view.mjs` draws results. `server.mjs` exposes the preview and a loopback endpoint. `build.mjs` validates the module and replaces the local binary only after the tests pass.
- `TASK.md` contains the first task. `AGENTS.md` tells an editor how to build, test and review the project.

Open a second terminal in the project directory. When the compiler is installed in a parent project, npm scripts can use that copy. For a separate copy install the release in this directory.

```sh
npm run task -- --goal "Add a test for a ring the pilot misses"
npm test
npm run review
npm run build
npm run trace
```

After a rebuild, restart the server to load the new module. The trace is an offline HTML report. You can follow training updates, plot one value or inspect the first write outside a buffer. For a project made in [Studio](studio.md), try turning a recording into a regression test instead.

All starters allow **16 MiB of declared storage** (16,777,216 bytes). The limit counts array alignment and the maximum capacity of growing collections. A collection can start empty and still exceed the limit. The limit covers program data. The browser, compiler and trace viewer need additional memory.

The generated task, tests, review, trace and build use this same limit. For a direct check use `npx veyra check main.vey --max-bytes 16MiB`. If you change the budget for a larger application, keep `limits.mjs` and the `--max-bytes` arguments in `package.json` in sync. Generate a fresh request with `npm run task` after that change.

## Review one file in a larger program

Suppose the editable file is `invoice.vey` and it uses declarations from `rates.vey`. Try the [two-file example](cli.md#multiple-source-files). Keep a separate proposal in `next.vey`.

```sh
npx veyra task invoice.vey --with rates.vey --goal "Test the tax on one item."
npx veyra review invoice.vey next.vey --with rates.vey --json
npx veyra review invoice.vey next.vey --with rates.vey -o checked.vey
```

Repeat `--with` for more files, in the same order used to build the program. The task includes their complete text. It uses file names without local folders, so give each dependency a distinct name. Inspect the text before sharing. Only the main file is editable in this review.

The review command in a task uses placeholder names and repeats any explicit storage and work limits. Substitute your actual file paths. For a file called `rates July.vey`, type `--with 'rates July.vey'` in a POSIX shell. For a name starting with a dash, use a path such as `./-rates.vey`. When integrating an assistant, pass paths as individual process arguments with shell expansion disabled. File names, comments and diagnostics can contain shell punctuation.

Both versions use the same earlier files. Their tests run against the proposal in each suite. The JSON report records their count in `tests.shared` and identifies the source file of each check. Only missing tests from the edited file can be restored in `checked.vey`. Earlier files stay separate. Use the same `--with` arguments to build that reviewed copy.

In the JavaScript API, pass `dependencies: [{name: 'rates.vey', source: rates}]` in the options of `task` or `review` from `@veyra-lang/veyra/review`. Each version including its dependencies can contain up to 1,048,576 UTF-16 code units. The [VS Code workflow](assistants.md#work-with-several-files) checks that the linked dependencies still match the preserved ones. At the command line, protect the supplied files yourself, for example by keeping a clean reference in version control.

## What review proves

```sh
npx veyra review reference.vey main.vey --json
```

The checker extracts tests from the original module. It runs those assertions against the proposed implementation in fresh instances. It runs the proposed tests separately. Both suites use scalar debug and optimised WebAssembly with a work budget. The report stops on the first failure. A successful result with zero tests covers compilation and the public layout only.

If a sampled assertion fails, the report may include a [smaller verified input](debugging.md) in `checks[i].replay`. The report preserves the original failing values, the failure location and the proposed regression test.

A proposal can still pass comparison when it omits tests. To keep them in the file you will use, write a separate checked copy.

```sh
npx veyra review reference.vey main.vey -o checked.vey
```

This command writes only after the combined program passes. It requires a new file name and leaves both inputs untouched. The JSON report lists the missing tests under `tests.missing` and counts the restored tests under `tests.restored`.

The checker also reports removed or changed exported signatures, parameter defaults, state types, storage shapes, packet fields, network layouts, random stream declarations, charts and WebGPU entries. A chart is identified by its title. Changing its kind, channels or grid dimensions changes the public interface. A GPU entry is identified by its name and operation kind. An edit to the implementation still needs tests for the expected result. To evaluate an intentional interface change, use `--allow-changes`. That option still runs all preserved tests. A memory ceiling such as `--max-bytes 256KiB` applies during compilation. Review defaults to 64 MiB and a work budget of 10,000,000 per test.

A new buffer can move an existing one without changing its name or type. For example, putting `buffer scratch: int[2]` before a four-element `real` buffer moves that buffer from byte 0 to byte 16 because of alignment. Named access in a freshly loaded instance still works. Review reports the new offsets in `storage.moved` and leaves the proposal eligible to pass. If your host uses raw memory offsets, rebuild its views from the new manifest. Growable collections can move again at runtime. Reacquire their views after an operation that can change capacity.

The JSON output distinguishes `"-0"`, `"NaN"`, `"Infinity"` and `"-Infinity"` from ordinary finite numbers. Two different non-finite defaults count as a public interface change even if the module has no tests.

A test suite is a sample of behaviours. A change can pass every assertion and still give a wrong answer on another input. Compare neighbouring values, add a failing example and inspect the actual diff. The checker cannot protect an original file that an assistant has already modified. Keep a clean copy or use version control.

## Repair a program that cannot compile

Suppose the original contains `pub fn main() -> int = missing` and a test expecting 42. A normal review stops at the undefined name. Save the corrected version separately. In the web editor choose **Check proposal**, then **Check as repair**. From the terminal use the following command.

```sh
npx veyra review broken.vey fix.vey --repair --json
```

If the parser recovered the original declarations, the reviewer still runs every original assertion against the new implementation. The example above rejects a replacement that returns 41. When the old syntax cannot be parsed, its own assertions cannot be checked. Tests in any explicit `--with` dependencies still run. The repair report names the missing checks, provides the old diagnostic and sets `comparedInterface` to false. **Use repair** is reversible in the editor.

Keep a valid reference in generated projects. Their build script checks the original tests, public interface and proposed tests before replacing the running module. To change the contract on purpose, review the new expectations and adapt the browser and server before changing `reference.vey`.

## Ten practical interfaces for an agent

| Need | Use |
| --- | --- |
| Start with a working loop | `veyra new` writes the runnable app, reference tests and a local task. |
| Understand one keyword | `veyra guide guard --json` returns semantics, implementation and an analogue. |
| Get examples without a search | `veyra guide ai --json` and the [short primer](https://veyra-lang.github.io/veyra/primer.txt) work with small context windows. |
| Describe one change | `veyra task main.vey --goal "…"` includes real signatures and diagnostics. |
| Locate a syntax or type error | `veyra check main.vey --json` reports a source span and an error code. |
| Bound a proposed layout | `veyra check main.vey --max-bytes 64KiB` rejects an oversized declaration. |
| Exercise boundary cases | Seeded `samples` tests repeat the same inputs on every run. |
| Preserve existing examples | `veyra review` isolates the original tests from a proposed edit. |
| Explain a runtime fault | `veyra trace` can save observations as JSON or as an offline, interactive report. |
| Reproduce game behaviour | Studio exports a playthrough with the original input sequence and final assertions. |

All of these operations work locally. A model can still produce bad code. Use an isolated environment for material you do not trust, especially before a native build.
