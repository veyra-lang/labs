# Veyra for VS Code

Edit a Veyra module, keep its tests and inspect a proposed change without leaving the editor. Version 0.2.0 bundles the compiler, test runner and trace viewer. It needs no global Veyra installation, model account or network service.

Install the [0.2.0 VSIX](https://veyra-lang.github.io/veyra/downloads/veyra-0.2.0.vsix) using **Install from VSIX** in the Extensions view of desktop VS Code 1.90 or later. Open a file ending in `.vey`. The following example accepts a passenger count and includes a default fare.

```veyra
pub fn total(count: int, fare: int = 18) -> int = count * fare

test "four tickets" {
    assert total(4) == 72
}
```

Open the Command Palette and type **Veyra**.

- **Run Public Function** accepts decimal arguments separated by spaces or commas. Enter `4` to use the default fare. The Veyra output channel shows 72.
- **Run Document Tests** gives each case fresh state. Passing cases run in debug and optimized builds. The Testing view lists tests in open documents. Use the actions above one test to run or trace just that case.
- **Record Offline Trace** opens a timeline alongside the source. Pick a snapshot, compare two states and use **Open line** to reveal the corresponding statement. Save a new local HTML replay or JSON recording. They can contain source excerpts and runtime values.
- **Go to Declaration or Test** opens a searchable outline. Hover, Go to Definition, Find All References and Format Document also work on the current file. Type `example` in the completion menu to insert a checked starter.

## Link a program split across open files

Open all the Veyra files and make the main document active. In a trusted workspace choose **Link Open Files**. Pick the dependencies in build order, then choose **Link these files**. The active document comes last. Each file needs a distinct name. Only these open documents are used, including unsaved edits. The extension never searches folders. Type checking, definitions, references, execution and trace jumps now use the linked project. **Run Document Tests** runs the active file's tests.

Use the main document to prepare a task or check an edit. A copied task includes every linked source. A preserved baseline also remembers their contents. Review refuses a proposal when a dependency changed. Restore the original dependencies or deliberately start another review.

**Unlink Open Files**, closing a member or linking a different program clears the link. One linked program is stored in memory at a time. Use `veyra build main.vey --with earlier.vey` on the command line to compile the same sources.

## Review a change

1. Choose **Preserve Original for Review**. The extension holds one copy in memory. Edit `count * fare` to `count + fare` and replace the expected value with 22.
2. Run the document tests. The edited test passes. Choose **Check Against Preserved Tests**. The original check still expects 72. Its location opens in a read-only copy. Interface changes and the candidate's tests are checked separately.
3. Choose **Compare Preserved and Current Source** to inspect both copies. **Forget Preserved Version** discards the reference.

**Copy Task and Preserve Original** asks for a goal, runs local checks and copies the full document, goal, examples and diagnostic information to the clipboard. It also replaces the in-memory reference with this version. Review the copied text before sharing it with anyone. The extension invokes no model and sends no file.

A preserved source can contain a compiler error. Normal review stops at that error. Choose **Check repair** when prompted to check the proposal without comparing the original public interface. If the original still parses, its tests are run against the proposal. When parsing fails, tests from linked dependencies still run against the proposal. The output reports which assertions ran.

A proposal can pass the preserved checks and omit the tests from its own source. The output lists any missing original test names. Review leaves your current document unchanged.

## Reproduce a sampled failure

When a sampled assertion fails, Veyra can confirm a smaller input or a prefix of trials that recreates the original failure. Look for the summary and test source in the output channel or the Testing view. Choose **Open Reproducing Test** to open an unsaved copy with the generated test appended. The command leaves the current document intact. Run the new case above its first line to inspect it separately. The extension attempts one reduction per document test batch.

## Trust and limits

In [Restricted Mode](https://code.visualstudio.com/api/extension-guides/workspace-trust), the extension provides local analysis and navigation only. Running, tracing, checking a proposal and copying a task require a trusted workspace and an explicit command. Opening or editing a file never executes it. Test Explorer has no continuous profile.

A calculation uses one disposable worker with a 15-second deadline. Each test invocation or function run has a budget of 10 million execution units and a 64 MiB limit on declared Veyra memory. The worker is stopped on cancellation, a source change, document close or extension shutdown. Use **Cancel Local Calculation** to stop a long run. A worker limits resource use and does not provide an operating-system sandbox.

Live analysis accepts up to 512,000 UTF-16 code units in a program, including any linked dependencies, and reports the first compiler diagnostic. Run up to 512 tests per batch. Trace recordings retain up to 220 sampled frames in 2 MiB. A change to any linked document disables jumps from the earlier replay.

[Language guide](https://veyra-lang.github.io/veyra/guide/) · [Source and local checks](https://github.com/veyra-lang/labs/tree/main/editor)
