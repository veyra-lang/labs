# Updating 65,535 formula cells

The Workshop edits one input and reads the root immediately. It does this 32 times, then restores the 32 values and checks the same root after every write. Both implementations have to produce the same intermediate totals and the same final snapshot.

## What changed

The earlier version finds the next formula through a stored link. The [new kernel](../../../../packages/tools/kernels/sheet.vey) can put siblings next to each other in a binary heap. It prepares the layout from dependency edges and operations, before receiving any edits. If two formulas share a cell, or a tree cannot fit, the kernel keeps the graph or direct-link traversal. The [host adapter](../../../../packages/tools/sheet.mjs) maps the logical cell numbers back to physical slots and builds a change list when someone subscribes.

There is no check for a sheet name, a benchmark size, the inputs or the expected output. The native compiler and the WebAssembly generator were unchanged during the experiment. No formula skips an intermediate value.

## Cost of a change

Each cell in this table shows two separate series in microseconds. The [recorded inputs and samples](series.zip) include all participants and their order in each series. The following comparison runs all implementations in one process per shape.

| Implementation | 64 edits with root reads | Construct the tree | Independent copy |
| --- | ---: | ---: | ---: |
| Earlier Veyra | 3.267 / 5.234 | 943 / 1,185 | 25.9 / 40.6 |
| Packed Veyra | 1.184 / 2.435 | 1,024 / 1,383 | 45.7 / 41.4 |
| Original TypeScript sum tree | 2.372 / 3.321 | 60.7 / 97.6 | 28.0 / 33.7 |
| Quickest standalone TypeScript in that column | 0.913 / 1.552 | 60.1 / 70.0 | 28.0 / 33.7 |
| Quickest checked TypeScript in that column | 1.341 / 2.062 | 101 / 161 | 33.1 / 37.3 |

The last two rows select the lowest median after measuring. The implementations differ between columns and series. Standalone controls can assume a sum tree, and several return the root directly. The checked controls support reads, single and batch edits, snapshots, versioning and listeners on a sum tree. Veyra also validates arbitrary acyclic binary formulas. Its construction time includes that work. If the task is one sum, use a reduction.

On these inputs packing reduced update time in both series. Creating the index took longer. Dividing the extra setup time by the time saved per edit gives about 2,472 and 4,521 edits respectively to recover the cost. The estimate ignores copying, notifications and cache effects. It applies only to the same repeated update pattern.

The first complete [Workshop measurement](before.json) remains available. The archive also contains two separate runs of the original Workshop procedure on the earlier and packed implementations. The packed version used 1.314 and 2.242 µs against 2.467 and 3.036 µs in the original TypeScript control. Compare the timings within a series. Do not mix the shortest times across separate runs.

## Cases that change the answer

The update set includes 17 shapes and input streams, such as a deep chain, repeated operands, shuffled leaves, reversed operands, mixed arithmetic, six uniform operations and two streams that change every leaf. Fifteen had lower median update time in both series with the new implementation. Eleven had both descriptive intervals above one. The long chain had higher median times with intervals crossing one. For shared operands, the ordering switched between series. Updates in that shape still use the graph. The original and current direct traversal had the same Wasm body in all ten sizes. That observation does not isolate a cause for any change in wall time.

Two correctness passes compared 2,952 graphs over 73,800 edits and batches against a separately recomputed reference and the prior API. They check exact signed zeros, snapshots, listener order, invalid changes and every precompiled capacity. The additional TypeScript controls also check each intermediate cell. Linear memory stayed identical in the controlled pairs. Across all ten package variants, the generated Wasm grew from 48,046 to 90,246 bytes before compression.

## Reproduce the checks

From the repository root, run `python3 -B bench/workshop/verify.py`. It checks the current implementation digests, all ten pairs of Workshop results and the historical data. No compiler, benchmark or downloaded code executes during this verification.

For the original experiment, extract [series.zip](series.zip) to a new folder. It holds a self-contained snapshot of both versions, the reference implementations, two sets of generated cases, measurement scripts and all ordered rounds. The historical analysis uses the terms `base` for the earlier implementation and `candidate` for the packed one. Run these commands there with Python 3.10+ and Node.js 22.18+.

```sh
node --expose-gc differential.mjs tuning
node --expose-gc differential.mjs heldout
node --expose-gc verify-controls.mjs tuning
node --expose-gc verify-controls.mjs heldout
python3 -B analyze.py series-a series-b
```

Read `review/evidence.json` for all ratios, paired 95% bootstrap intervals and run-specific choices. To repeat timing, run the following in a fresh extraction. Each command creates a new results directory.

```sh
python3 -B series.py repeat-a 0 heldout normal
python3 -B series.py repeat-b 1 heldout normal
python3 -B analyze.py repeat-a repeat-b
```

The historical study used a Mac with an M3 Pro. A change in the host, JavaScript engine, power state, input order or unit of work can change the outcome.
