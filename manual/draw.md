# Shape School

[Open Shape School](https://veyra-lang.github.io/veyra/d/draw/) to turn a single pen stroke into a block, connect blocks with arrows and test a route through the diagram. A project can be edited with a mouse or a finger. Processing is local.

## Give the workflow an end

The initial example contains an idea, a draft, a decision and a revision. The revision returns to the draft. Following any arrow leaves you inside the same procedure.

1. Choose **Paths**. With **Idea** as the start and **Nearest end** as the destination, the report lists four reachable blocks, three blocks in cycles, four blocks with no path to an end and zero ends.
2. In the lower panel, choose **Ready?** and **Add an end**. The editor looks for a clear area, places an ellipse and attaches an arrow. You can rename this new block later.
3. The shortest route now takes three arrows from Idea through Draft and Ready? to End. The revision loop remains available. Every block can now reach an end.
4. Save **Marked SVG** or choose **Show on sheet**. Green and numbered markers identify the chosen route. Dashed connectors belong to a cycle. Unreachable blocks appear grey. Tap the sheet to resume editing.
5. For a different question, choose **End** as the start and **Idea** as the destination. An arrow has a direction, so the first route cannot simply be played backwards.

A block with no outgoing arrow counts as an end. An isolated block therefore counts as an end even if unreachable from the chosen start. **Inspect all blocks** separates reachability from the ability to finish. A cycle with an exit can still be followed forever. The report tests whether a path exists. It cannot infer whether a decision will be true in the real process.

## Draw your own diagram

Choose **Clear**, then draw a closed outline in a single stroke. The classifier distinguishes an ellipse, rectangle, diamond or triangle. Its four scores are independent and need not sum to one. Use the shape buttons to correct the selected block. This also teaches the local model.

- **Label** gives a block a name. The limit is 28 UTF-16 code units.
- **Connect** takes two taps, first the source and then the destination. Repeat the ordered pair to remove its arrow. Both directions can coexist.
- **Move** drags a block. Drag its lower-right handle to resize it. Leave a margin between blocks for connectors.
- **Ink** toggles the underlying pen gestures. **Delete** removes a block and all attached arrows. **Undo** restores earlier sheet and model changes.
- **Paths** follows the arrows from the current selection. Each arrow counts as one step, independent of its length on paper.

The 1,200 by 820 sheet holds up to 96 blocks and 192 arrows. Connectors avoid block margins and may cross one another. The [Veyra program](https://github.com/veyra-lang/labs/blob/main/gallery/draw/sim.vey) measures fourteen features of the normalised pen path, classifies it with a small network and routes arrows over a compressed orthogonal grid. Horizontal and vertical arrivals have separate costs. A bend costs 34 sheet units.

The logical path check uses breadth-first search with a bounded queue. Starting once at each block builds a reachability mask. A diagonal entry is set only when a real edge leads back to that block. This separates genuine cycles from downstream blocks. The selected start also retains a predecessor for each discovery, so the editor can reconstruct a shortest route. Ties follow the order in which the connections were made.

## Choose a file for the next step

| Action | Output | What it keeps |
| --- | --- | --- |
| **SVG** | `shape-school.svg` | Vector outlines, labels and routed arrows |
| **Paths**, then **Marked SVG** | `marked-path.svg` | The geometry plus cycle marks, route colour and numbered steps |
| **Model** | `shapes.vyn` | Classifier parameters only |
| **Project**, then **Save JSON** | `shape-project.json` | Editable shapes, pen traces, directed edges, labels, selection, ink visibility, training weights, momentum and correction count |

The project is readable text. Pen gestures and labels may contain personal information. Files stay on the device unless you share them. No project is saved automatically.

Choose **Project**, then **Open file** to inspect a local project of up to 1 MiB. The [loader](https://github.com/veyra-lang/labs/blob/main/gallery/draw/project.mjs) validates the shapes, model and connections in a separate WebAssembly instance. Paths are recomputed from geometry. Review the preview before choosing **Replace diagram**. **Undo** returns to the previous sheet, including its training state. The file does not contain undo history. This tab retains at most 80 snapshots and 32,768 distinct stroke samples across snapshots.

## Verify the results

Run from the repository root with its development dependencies and browser binaries installed.

```sh
node tools/gallery.mjs draw
node --test tests/draw-project.test.mjs
node tools/draw-project-test.mjs
node tools/draw-project-test.mjs --webkit
node tools/draw-project-test.mjs --firefox
```

The numerical tests compare paths with an independent all-pairs calculation, including the 96-block limit. The browser test checks the actual marked SVG and preview pixels, downloads and reopens a project, verifies the next training update byte for byte, and checks that undo restores the prior version. It also exercises cancellation and malformed project input.
