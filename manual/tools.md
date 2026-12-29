# Ten modules for an application

Start in the [workshop](https://veyra-lang.github.io/veyra/workshop/). Each page gives you a working example, a file to take away and the source of the calculation. The examples below start with a change you can make and a result you can verify. You can try them without installing anything.

To use the modules in your own project, install the tools package. npm also installs its matching runtime.

```sh
npm install @veyra-lang/tools
```

Import a function from the package or its named subpath. The package ships precompiled kernels for several capacities. A wrapper selects the smallest fitting binary and creates state on demand. Compiled modules are cached by size. Work buffers are separate for each instance.

## Formula engine

Open [Formula engine](https://veyra-lang.github.io/veyra/workshop/). The first quote is $24. Three units at $6 plus a $6 setup allowance give the total. Change the quantity to four. The quote becomes $30 and ten cells change, including the seven intermediate totals that lead to the batch sum.

Raise the batch price by one dollar. The first quote becomes $35. All 128 products share the same price, so 384 cells change. The other 127 batches keep their earlier values. Download the batch CSV and add the last column to check the total shown on screen.

```ts
import { createSheet } from '@veyra-lang/tools/sheet'
const sheet = createSheet([4, 5, ['*', 0, 1], ['+', 2, 1]])
const off = sheet.subscribe(indices => console.log([...indices]))
sheet.batch([
  [0, 7],
  [1, 8],
])
console.log(sheet.get(3)) // 64
off()
```

A formula is an operator and two input indices. Operators are `+`, `-`, `*`, `/`, `min` and `max`. Forward references work. Cycles fail during construction. A repeated edit in one batch uses the last supplied value. Only input cells can be edited. The listener receives a borrowed list of affected indices. Copy it to keep it. The upper limit is 1,048,576 cells.

The engine inspects dependencies during setup. If each cell has at most one consumer, it can follow a direct path from one edited input to its ancestors. When a single binary tree fits in the current capacity, it also places siblings together. That saves a lookup at each step. The quote exercise above uses shared inputs and stays on the general graph path.

The [tree study](https://github.com/veyra-lang/labs/tree/main/bench/workshop/history/sheet) times construction, edits and copies separately. It includes a long chain, a shared graph, mixed formulas and edits to every leaf. Packing takes extra work up front. A plain array can be a better fit for a one-time calculation.

## Time series

In [Peak finder](https://veyra-lang.github.io/veyra/workshop/series.html), open **Use your own frame times**. Paste `12, 49, -, 4, 49, 1` and choose **Load trace**. The first 49 is at index 1 because counting starts at zero. A dash records a missing frame. Select **Go to peak** and save the visible columns. The CSV gives the original sample indices, the measured times and the number of gaps.

```ts
import { timeSeries } from '@veyra-lang/tools/series'
const series = timeSeries([5, NaN, 16, 200, 17])
series.range(2, 5) // min 16, max 200, peak index 3
series.window(2) // lo, hi and gaps arrays
```

Ranges are half-open. NaN marks a missing measurement. An all-gap interval has index −1 for both extrema. Equal values favour the earliest sample. The index accepts 1,048,576 measurements and at most 8,192 columns per window. Use [Peak finder](https://veyra-lang.github.io/veyra/workshop/series.html) to locate a single slow frame.

## Graphs

Open [Dependency map](https://veyra-lang.github.io/veyra/workshop/graph.html). Select **Map your own imports** and paste the following list.

```text
Input -> Physics
Physics -> World
World -> Render
Render -> World
Render -> Game
```

World and Render form a cycle. Select Physics to see which modules depend on it. Delete the fourth link and apply the list again. Both modules now have different levels. The JSON file contains the links, affected IDs, cycle groups and the position of each node in the diagram.

```ts
import { dependencyGraph } from '@veyra-lang/tools/graph'
const graph = dependencyGraph(4, [
  [0, 1],
  [1, 2],
  [2, 1],
  [2, 3],
])
graph.path(1, 1) // true, through a cycle
graph.affected(0) // [1, 2, 3]
graph.nodes[2].cycle // true
```

Edges go from prerequisite to dependent. Reachability uses packed rows. Mutually reachable nodes belong to the same component. `affected` excludes the starting node. The display level counts upstream nodes outside the component. It does not minimise edge crossings. The graph limit is 512 nodes.

## Vector and word search

In [Vector search](https://veyra-lang.github.io/veyra/workshop/vectors.html), choose **Double all features**. The length doubles and the ranking stays the same. Cosine similarity measures the direction of a vector. Multiplying all coordinates by the same positive number preserves that direction. Move just the water slider and compare the results. The CSV contains both the query and the stored features.

In [Local search](https://veyra-lang.github.io/veyra/workshop/text.html), replace the corpus with three lines. Use `moon orbit`, `stars and sky` and `orbit orbit`. Search for `gravity`. None of the documents contains the word. Choose the suggested word `orbit` to see two matches. The suggestions use topic groups and terms that exist in the current collection. Only the exact query contributes to the search scores.

```ts
import { vectorIndex, textIndex } from '@veyra-lang/tools'

const vectors = vectorIndex([1, 0, 0, 1, 1, 1], 2)
vectors.search([1, 0.1], 2)

const words = textIndex(['ice and snow', 'spring rain', 'ice'])
words.search('ice', 2)
```

Vector rows are contiguous. Supply your own embeddings and their width. The index stores Float32 values and accumulates in Float64. It scans every row and returns exact cosine ranking for stored values. Zero vectors are omitted. Limits are 4,096 dimensions, 262,144 rows and 4,194,304 elements in total.

Word search applies Unicode NFKC, lowercase and runs of letters, numbers and marks. Veyra accumulates a BM25 score on posting lists with k₁ = 1.2 and b = 0.75. Repeated query terms count once. Up to 65,536 documents and 1,048,576 unique document–term pairs fit. Both indices support a result count of 1 through 256. See the [BM25 reference](https://lucene.apache.org/core/9_9_0/core/org/apache/lucene/search/similarities/BM25Similarity.html).

## Before joining two tables

Open [Join audit](https://veyra-lang.github.io/veyra/workshop/join.html). The same ID occurs twice on the left and three times on the right, producing six pairs for that ID alone. Select **Keep first payment per ID**. The full report drops from eight rows to four. Undo the change before assuming any repeated record was a mistake. Separate payments for one order can be valid.

An empty input means zero rows. A blank line inside a list means one missing key. The downloaded audit contains counts for all keys and the selected prefix of matching pairs.

```ts
import { auditJoin } from '@veyra-lang/tools/join'
const plan = auditJoin([7, 7, null], [7, 7, 7, 9], { limit: 2 })
plan.rows // 6 matched pairs
plan.manyToMany // one key appears twice on both sides or more
plan.unmatchedLeft // 1
plan.left // two left row indices
```

Numeric and string keys are distinct. NaN, null and undefined do not match. The default output limit is zero. Count the rows first and materialise only the required prefix. The limit on either input length and the materialised prefix is 1,048,576. The output count can exceed a 32-bit integer.

## Text changes

In [Line diff](https://veyra-lang.github.io/veyra/workshop/diff.html), choose **Try mixed endings**. A line with unchanged words can appear as a removal and an insertion when its terminator changes. LF is a line feed. CR is a carriage return. Windows text often uses the pair CRLF.

Open two UTF-8 files to preserve the original endings, including a missing newline at the end. Download the edit script. Removing insertions reconstructs the original. Removing deletions reconstructs the edited text. The page checks both reconstructions before offering the downloads.

```ts
import { diffLines } from '@veyra-lang/tools/diff'
const changes = diffLines('a\nb\n', 'a\nc\n')
const before = changes
  .filter(x => x.op !== 'insert')
  .map(x => x.text)
  .join('')
const after = changes
  .filter(x => x.op !== 'remove')
  .map(x => x.text)
  .join('')
```

Exact line endings are part of each token. Hirschberg's longest common subsequence algorithm uses two work rows and quadratic worst-case time. Each side can contain up to 8,192 lines. Pass large comparisons to a worker.

## Texture sheets

In [Sprite packer](https://veyra-lang.github.io/veyra/workshop/atlas.html), upload two small PNG images or start with the example shapes. Select a sprite to inspect its rectangle. Change the padding and save both the PNG and JSON before making another edit.

The JSON contains `width`, `height`, `padding` and a list named `sprites` in original input order. For each entry, copy the rectangle from `x, y` through the specified width and height in the PNG. The top left pixel is at zero, zero. The selection outline belongs only to the preview.

```ts
import { packSprites } from '@veyra-lang/tools/atlas'
const pack = packSprites(
  [
    { width: 32, height: 24 },
    { width: 64, height: 64 },
  ],
  { width: 256, padding: 2 },
)
console.log(pack.sprites, pack.height, pack.occupancy)
```

The skyline algorithm packs taller sprites first and preserves the input order in its result. It calculates coordinates only. The caller must enforce hardware texture limits before allocating the final sheet. At most 4,096 rectangles fit. The width limit is 8,192 pixels. Use the [sprite packer](https://veyra-lang.github.io/veyra/workshop/atlas.html) for a PNG and a coordinate file.

## Skeletal motion

Open [Pose blending](https://veyra-lang.github.io/veyra/workshop/rig.html) and choose **Target pose**. Move the left shoulder angle. The hand follows the elbow because transforms pass from parent to child. Select **Play**, pause midway and resume. The motion continues from the same phase. The JSON export contains the parent list, both local poses, the current blend and the six world transform coefficients for each joint.

```ts
import { pose2D } from '@veyra-lang/tools/rig'
const arm = pose2D([-1, 0], [0, 0, 0, 8, 0, 0], [0, 0, 1.5, 8, 0, 0])
const world = arm.blend(0.5).slice()
```

Each parent index must precede its child. −1 starts a root. Local triples contain x, y and radians. Interpolation follows the shorter angular path. Each call overwrites a borrowed array of six [Canvas transform coefficients](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/transform) per bone. The limit is 16,384 bones.

## Profiling

Open [Profile comparison](https://veyra-lang.github.io/veyra/workshop/profile.html). The two example functions named `mesh` share a source line. Their column numbers distinguish them. Filter by one location. Then compare its share of total sampled time across the two recordings. A rise from 10% to 15% equals five percentage points.

The display uses one-based locations for reading in an editor. The JSON preserves the [Chrome protocol’s zero-based offsets](https://github.com/ChromeDevTools/devtools-protocol/blob/master/pdl/js_protocol.pdl#L1320-L1331) and keeps raw times in microseconds. The built-in recordings are synthetic.

```ts
import { cpuProfile, compareProfiles } from '@veyra-lang/tools/profile'
const oldRun = cpuProfile(JSON.parse(await beforeFile.text()))
const newRun = cpuProfile(JSON.parse(await afterFile.text()))
console.table(compareProfiles(oldRun, newRun).slice(0, 10))
```

A sampled [Chrome CPU profile](https://chromedevtools.github.io/devtools-protocol/tot/Profiler/) supplies nodes, sample IDs and time deltas in microseconds. The reader validates the tree and attributes each interval to one sample. Parent totals include descendants. The comparison sums only self time by name, URL, line and column. Comparing unrelated recordings or sources that moved between lines can be misleading. There is a 131,072-node limit.

## Keep counters while sorting

The [React and DOM example](https://veyra-lang.github.io/veyra/workshop/renderer.html) puts three independent views on one page. Click A once, then rotate the keys. A moves to the second position with its click count intact. The browser only needs to move E. The outline shows the element it moved.

Enter a route name before pressing **Connect field**. The boarding pass picks up your edit. Change the name again to see it update as you type. The [server rendering exercise](react.md#keep-a-name-typed-before-startup) explains how to preserve a value typed before the code attaches to the field.

Open the chart table, go to the next page and select point 13. The chart and table agree on the selected sample. The button counters, route name and last movement count stay the same. Change the second wave and save the 320 plotted values as CSV.

## Memory and scheduling

The `bytes` property, where present, counts reserved Wasm linear memory. Host maps, input strings, generated JavaScript objects and copied results use additional space. These operations are synchronous. Profile on the target device before putting a large operation on the browser main thread.
