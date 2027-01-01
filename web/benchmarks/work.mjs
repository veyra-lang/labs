// Prepared at build time. Keep all four sets of counters available without
// shipping the historical source or a second set of raw samples on page load.
import { leftTasks } from './tasks-left.mjs'
import { rightTasks } from './tasks-right.mjs'
import { checkArtifacts } from '../../bench/atlas/changes.mjs'
import assert from 'node:assert/strict'

const tasks = { ...leftTasks, ...rightTasks }
export const operations = {
  'branchless-choice':
    'Select a result directly for eligible short branches. Only computations that cannot fail may run early.',
  'split-conditions': 'Branch on individual conditions while preserving their short-circuit order.',
  'foot-tested-loop': 'Test once before entry and then at the end of each iteration.',
  'native-table-digits':
    'Check the input table before grouping lookups for packed integer digits. Resume ordinary code if the checks fail.',
  'cell-reuse':
    'Keep the element read by a condition for its next use when no intervening operation can change it.',
  'mixed-lanes':
    'Use four lanes for independent rows mixing integer and floating-point operations.',
  'shared-access-base': 'Use one base address for neighbouring reads with proven offsets.',
  'native-reverse-groups':
    'Prepare a descending loop for groups of independent updates on AVX2. Other CPUs keep the ordinary loop.',
  'native-boundary-extrema':
    'Accumulate a minimum or maximum in a local value and write the boundary element once.',
  'carried-load':
    'Keep a stored value for a later iteration when its distance and the intervening stores are known.',
  'lane-conversion':
    'Use a vector conversion and extract the requested lane with the same saturation rules.',
  'exact-vector-sum':
    'Use packed additions only when the values meet the checks for an exact sum. Other values keep the ordered calculation.',
  'unsigned-halfword-sum':
    'Use unsigned 16-bit lanes for bounded partial sums and widen before they could overflow.',
  'checked-byte-fold':
    'Check the input range before using a packed byte calculation. Keep a general path for wider values.',
  'placed-words':
    'Combine decisions for neighbouring positions and store a finished bit word together.',
  'packed-table-digits': 'Evaluate several small table lookups on parts of a word in parallel.',
  'native-modular-prefix':
    'Carry a partial integer result from one group into the next with the original wraparound rule.',
  'native-vector-selection':
    'Calculate independent conditions in parallel and select the values that the original branches would use.',
  'grouped-conditions':
    'Test a group of conditions together when possible. Keep individual edits in their required order.',
  'native-pivot-update':
    'Reuse the pivot while updating a row, preserving the order in which the next row reads it.',
  'native-affine-neighbours':
    'Use the fixed distances between nearby cells to simplify address calculations in the inner loop.',
  'conditional-float-fold':
    'Calculate contributions that satisfy the condition and retain the ordered floating-point accumulation.',
  'forward-neighbour':
    'Reuse a nearby value across successive iterations. Keep the distinction between an old value and a value just written.',
  'adjacent-sum': 'Reuse neighbouring samples while summing contributions from adjacent pairs.',
  'adjacent-filter':
    'Check adjacent samples for a crossing before applying the contribution of the current segment.',
  'packed-float-to-int':
    'Convert groups of floating-point values to integers while preserving the original conversion rules.',
  'resident-columns':
    'Keep a small set of intermediate columns close to the arithmetic across a block of rows.',
  'bounded-float-window':
    'Check the current span of floating-point values before processing several samples at once.',
  'bounded-descent':
    'Use the bounds of a descending search to avoid repeating checks that are already guaranteed.',
  'native-conditional-write':
    'Apply a conditional store only to selected elements. Other entries keep their previous values.',
  'vector-unroll':
    'Run several independent vector operations per loop test. Each step covers more elements.',
  'checked-indirect':
    'Use the input value as an index after checking its range. Repeated keys still update the same entry in order.',
  'i32x4-gather':
    'Collect four integers from separate positions before doing the arithmetic together.',
  'i32x4-scan':
    'Scan four candidates at a time and keep the first position that satisfies the condition.',
  'checked-pairs':
    'Check both positions in a pair before using them. A short final pair still observes the original bounds.',
  'i32x4-dynamic-range':
    'Process the complete groups of four in a range whose end is known only at run time.',
  'bounded-run-fill': 'Check that the requested run fits, then write the repeated value in groups.',
  'i32x4-history':
    'Keep values from the preceding group so a calculation can also see its left neighbour.',
  'i32x4-select':
    'Evaluate the condition for four values together and choose a result in each lane.',
  'i32x4-descending':
    'Visit four cells at once in reverse order. A value from this pass must not become an input too early.',
  'i32x4-cell-reduction':
    'Compare several candidates for the current cell at once, then combine the winning values.',
  'i32x4-row-update':
    'Update four adjacent destinations from a common pivot while preserving the original row order.',
  'i32x4-division':
    'Use the known divisor and proved input bounds to compute four exact integer quotients together.',
  'compare-exchange': 'Keep the smaller and larger values of each compared pair in a known order.',
  'parallel-trajectories':
    'Advance independent trajectories together. Every individual trajectory still takes its steps in time order.',
  'bit-step': 'Use the lowest active bit to move to the next range in a cumulative table.',
  'i32x4-search-rows':
    'Test neighbouring columns together. Keep the first matching location in each column and finish any remaining columns in order.',
  'frequency-runs':
    'Check a whole block of keys at once. For a repeated key, update the counter by the size of the run and preserve every observed count.',
  'guarded-store': 'Skip writing back a value that was never moved.',
  'paired-guard':
    'Check the first comparison before the second. Retest at the end of the loop to avoid an extra jump.',
  'i32x4-pair-sum': 'Count each matched pair once, including pairs split across two vector groups.',
  'i32x4-guard-counts':
    'Count neighbours in groups of four where every possible read is in bounds. Keep both edges scalar.',
  'i32x4-displaced-prefix':
    'Check the row span, carry each running sum forward and add a previous row only to the output.',
  'i32x4-differences':
    'Combine equally weighted inputs into one scaled difference using wrapping integer arithmetic.',
  'i32x4-prefix-unroll':
    'Ask Clang to prepare several independent masks while the running sums advance in order.',
  'paired-indices':
    'Combine repeated additions or subtractions to a common position after validating the whole group.',
  'f64x2-offsets':
    'Keep two double-precision sums in a vector. Add the products for each delay in their original order.',
  'f32x4-offsets':
    'Keep four single-precision sums in a vector without regrouping their additions.',
  'parallel-rows': 'Reuse each coefficient across several rows. Keep independent running sums.',
  'split-pivot':
    'Split at a fixed pivot so that a row no longer compares its two indices at each position.',
  'short-runs':
    'Prove the worst-case expansion fits, then cover each small run with a few bounded stores.',
  'reuse-guard':
    'Retain the value tested by a loop guard while its address and contents remain unchanged.',
  'checked-prefix-fill':
    'Fill the safe part of a range first and report an out-of-bounds index if the requested range continues.',
  'argmin-index': 'Keep the index of the smallest value and preserve the original tie rule.',
  'argmax-index': 'Keep the index of the largest value and preserve the original tie rule.',
  'grouped-indices':
    'Check a group of indirect positions at once. If a position is invalid, replay that group in order and stop at the first fault.',
  'i32x4-capped-runs':
    'Compare groups of adjacent values and account for the maximum permitted run length.',
  'i32x4-streak':
    'Use delimiter masks to find the longest run, carrying a partial run into the next group.',
  'i32x4-clipped-prefix':
    'Track the smallest partial sum as well as the running total. This preserves the lower bound inside the group.',
  'adjacent-loads': 'Keep the shared value when two consecutive pairs overlap.',
  'symmetric-bounds': 'Check the magnitude of the difference against one limit.',
  'ordered-blocks':
    'Use one loop test for several consecutive samples. The floating-point calculations still run in source order.',
  'address-streams':
    'Advance a running address instead of recalculating the row and column for every access.',
  argmin: 'Keep the winning index together with the lowest score seen so far.',
  'bulk-copy': 'Copy a contiguous range in a single operation.',
  'bulk-fill': 'Set a contiguous range to one repeated value.',
  'clipped-counter': 'Update the running count and clamp it to its allowed range.',
  'conditional-select': 'Choose a value without branching when both inputs are safe to evaluate.',
  'f64x2-accumulate': 'Update two independent double-precision totals together.',
  'f64x2-columns': 'Work on pairs of independent double-precision columns.',
  'f64x2-rows': 'Use pairs of double-precision values for a row of calculations.',
  'forward-stores': 'Reuse a value that the loop just wrote.',
  'guarded-rows': 'Check a row before entering the fast loop, keeping a checked fallback.',
  'i32x4-bit-runs':
    'Combine flag tests into masks and carry each unfinished run into the next mask.',
  'i32x4-taps':
    'Keep the start of the row in a register. Read repeated neighbours from the values already loaded for this group of pixels.',
  'i32x4-index-fill': 'Write four consecutive indices at a time.',
  'i32x4-inputs': 'Assemble four input values for a vector calculation.',
  'i32x4-last':
    'Cover a short final group with an overlapping vector and ignore the duplicate lanes.',
  'i32x4-prefix':
    'Compute four running totals together and pass the last one to the next group. Conditional updates include only active entries.',
  'i32x4-map': 'Apply the same integer calculation to four entries at once.',
  'i32x4-reduction': 'Accumulate four lanes of integer results before combining them.',
  'i32x4-rows': 'Process four integers together across a row.',
  'byte-scan': 'Skip an inactive block of sixteen bytes when no branch can run.',
  'ranked-rows': 'Select scores and indices for independent rows in candidate order.',
  'i64x2-reduction': 'Widen four integer inputs and accumulate each pair in two 64-bit lanes.',
  'i32x4-search': 'Check four candidate positions at once and keep the first match.',
  'index-set': 'Prove that a table continues to contain valid indices when entries are copied.',
  'integer-series': 'Sum consecutive terms using a formula instead of visiting each term.',
  'interval-test': 'Combine two limits into a single range test.',
  'masked-sum': 'Accumulate only the values selected by the mask.',
  'packed-popcnt': 'Count set bits in whole words of packed flags.',
  popcnt: 'Use the population count instruction to count set bits.',
  'prefix-accumulator': 'Carry a running total between consecutive positions.',
  'proved-bounds': 'Skip repeated index checks only where the compiler has proved the range safe.',
  'scalar-slots': 'Keep values at fixed scratch positions in local variables.',
  'select-peak': 'Track the largest value with a conditional selection.',
  unroll: 'Write out a short, fixed set of loop steps.',
  'unroll-indexed': 'Group several indexed updates in one trip through the loop.',
  'vector-liveness': 'Keep only intermediate vector values that a later calculation needs.',
  'while-bounds': 'Use the loop condition to prove that an index stays in range.',
}

// Keep the explanation specific to this workload. No timing is inferred
// from counts. The numbers displayed next to it come from the compiled code.
export const observations = {
  prim: 'An undirected edge is stored once. The smaller of two vertex numbers chooses the row, the larger chooses the column. Splitting at the chosen vertex creates a strided section and a consecutive section that can process four edges at a time.',
  unions:
    'Finding a root reads the parent at the current position. On the way up, each visited position can be redirected to its grandparent. The loop can reuse the parent it just tested, but the next position still depends on that read.',
  unpackruns:
    'Every value expands to between one and eight copies. For a run of five, one four-cell write covers the first four positions and another covers the last four. The overlap writes the same value inside the run.',
  heap: 'An inserted key moves up towards the root of a tree. The next candidate is the parent of the current slot. The compiler tracks that decreasing sequence, so it can check the range without testing every parent separately.',
  autocorr:
    'Every delay compares the signal with an earlier copy. The grouped version adds products for eight delays at once. Each delay has its own running sum and retains the original addition order.',
  matched:
    'The same short template is tried at consecutive starting positions. Each template value can feed multiple scores while it is available. The final choice of the best score is made in its original order.',
  matvec:
    'Adjacent outputs use different matrix rows but the same coefficient vector. Veyra keeps a sum for each active row. One coefficient load can serve all of them.',
  shellsort:
    'An entry moves back by the current gap until the comparison fails. Ordered keys can stop immediately. Unordered keys can trigger many shifts, and each next move depends on the previous comparison.',
  probing:
    'A key chooses a starting slot. An occupied slot with a different value forces another probe. A table containing just one repeated key takes a different path from one with many competing keys.',
  crlf: 'Every carriage return can trigger a look ahead and a second advance. A uniform input may never enter that path. The ordinary and paired-line-break branches do different amounts of work.',
  mode8:
    'Each value chooses its counter. A constant stream increments the same location 4,096 times. With varied input, many of the updates can proceed independently.',
  equalpairs:
    'A previous count is added to the total before its bucket is incremented. Repeated values revisit that same bucket. Different codes can update independent buckets.',
  haar: 'One pass reads pairs, records the energy of their difference and replaces each pair with its average. The next pass needs those updated averages, so it must wait for the preceding pass.',
  fenwick:
    'A move flips the lowest set bit to reach the next aggregate. The indices visited depend on that bit pattern. Repeated queries can visit the same locations many times.',
  skyline:
    'The scan starts at the top and stops at the first qualifying cell. A change to the input can change how often the inner loop even runs.',
  tour: 'The nearest unvisited location changes the starting point of the next search. Once a point has been visited, the next pass can skip its distance calculation.',
  sobel:
    'The horizontal and vertical gradients both need the four corners of a nine-pixel patch. Veyra now reuses each shared corner within a group of four outputs. The two remaining pixels at the end of a row use an overlapping group and contribute exactly once.',
  gaussian:
    'A nine-pixel neighbourhood moves one column at a time. The compiler now advances a base address, reads neighbouring values at fixed distances and handles the short right edge with a final vector.',
  morph:
    'The lowest and highest values come from the same nine pixels. A shared set of loads now feeds both comparisons. The earlier compiler emitted a second load for each repeated position.',
  peaks:
    'The middle reading is compared to the left, right and a fixed threshold. Veyra now reuses the loaded middle values and adds the passing flags to independent partial counts.',
  lifecells:
    'The centre cell appears twice, once in the neighbourhood sum and once when its own contribution is subtracted. Both uses can share a load. Moving the start of the window now takes one step per group of cells.',
  hardsigmoid:
    'A new value must be in the range from zero to one. Each sample still contributes to the same floating-point sum in the same order. Veyra groups the loop tests and uses ordered comparisons with the fixed limits. This also keeps the rules for negative zero and NaN.',
  merging:
    'The first half of the work builds two ordered streams. Veyra now carries the preceding value of each stream forward instead of reading it back from memory. Which stream supplies the next item still depends on the two values at its head.',
  biquad:
    'One filtered sample becomes part of the next. Veyra groups consecutive samples under one loop test and advances the read address by a fixed distance. It preserves the order of the feed-back terms.',
  covariance:
    'The two averages have to be ready before the products can be added. In each pass the new loop processes several consecutive pairs between loop tests. Neither running sum is reordered.',
  inertia:
    'A position contributes both to total mass and to the weighted centre. The new loop handles a block of samples between tests, adding each contribution in its original order.',
  scheduler:
    'Every job gets a turn, but only jobs with time left advance the clock. Veyra now handles four jobs at once. Each job gets the accumulated time up to its own turn. An idle job contributes zero. The fourth clock value starts the next group.',
  window:
    'The first 32 samples have no old value to remove. Veyra splits off that first stretch. For later samples, four incoming readings and the four falling out of the window contribute to four ordered running totals.',
  delta:
    'A decoded value depends on every earlier change. Veyra now computes partial sums four at a time, then applies the eight-bit mask to each result. A carry into the next group keeps the stream continuous.',
  equalize:
    'The histogram must be complete before the colour mapping can be built. The compiler now handles four neighbouring bins together in the middle pass, carrying the last total forward. The construction of the histogram and the final lookups remain separate.',
  total:
    'Both Veyra builds and Rust issue 1,024 vector loads. Each reads four integers. Veyra keeps four independent running vectors. In the Rust build each vector addition waits for the preceding one. The load count alone cannot describe this difference.',
  impulses:
    'Of the 4,095 pairs in Random A, 189 pass the distance test and 93 contribute to the total. The earlier compiler read both objects again for every pair. Veyra now carries the second object forward and checks the absolute gap once. Rust defers reading velocities until the gap is small.',
  floyd:
    'All three builds do the same 32,768 route checks. Veyra now advances the addresses along each row. This avoids repeating part of the address calculation even though the number of loads stays the same.',
  counting:
    'If a value occurs five times starting at rank 7, its weight is 7 + 8 + 9 + 10 + 11. The compiler now calculates that weight in one step. The 4,096 updates to the frequency table still run.',
  sand: 'Moving one grain can change whether a later pile topples. Veyra keeps the updates in that order. The new loop advances pointers to the centre and neighbours together, saving address calculations on each step.',
  knockout:
    'Each winner must be one of the original 4,096 entries. The compiler now tracks that fact through all twelve rounds. It can initialise the bracket four entries at a time and avoid repeating range checks on winners.',
  crossmedian:
    'Each row has 62 useful pixels. That leaves two after the last group of four. Veyra now reads a final group of four from inside the row and counts only the last two. Fewer temporary comparison results have to survive to the next step.',
  chain:
    'A new split needs one cost from a row and another from a column. The earlier loop read each pair separately. The current compiler groups four candidate splits before comparing their costs. Short groups still run one candidate at a time.',
  linearattention:
    'The old loop updated one feature at a time. Veyra now updates pairs of features. Each feature still sees its 128 inputs in the original order, which matters for floating-point rounding.',
  editdistance:
    'The value just written to one cell is the left neighbour of the next. The new loop passes it forward directly. It still has to save the old cell for the next diagonal.',
  luma: 'Red values sit three entries apart. The earlier compiler processed one pixel at a time. Veyra now assembles four pixels for the weighted calculation, then handles the last complete pixel separately. It still reads every colour component.',
  bitrun:
    'A run can cross a block boundary. Veyra now tests low bits in groups, combines 32 flags into a mask and carries an unfinished run to the next mask. The loop can skip stretches of equal flags together.',
  bins: 'The first box with enough space must win, even if several boxes fit. The item count bounds the possible number of open boxes. Veyra now tests four remaining capacities together and takes the first matching position.',
}

function verifyContacts(f) {
  let near = 0,
    closing = 0
  for (let i = 1; i < f.a.length; i++) {
    if (Math.abs(f.a[i - 1] - f.a[i]) / 256 >= 0.025) continue
    near++
    if (f.b[i - 1] > f.b[i]) closing++
  }
  assert.deepEqual([near, closing], [189, 93])
}
export function describe(data, counters, history, fixtures) {
  checkArtifacts(data.artifacts, counters)
  const ids = data.rows.map(r => r.id)
  assert.deepEqual(Object.keys(tasks).sort(), [...ids].sort())
  for (const set of [counters, history])
    assert.deepEqual(
      set.rows.map(r => r.id),
      ids,
    )
  assert.deepEqual(history.seeds, data.seeds)
  assert.equal(history.timedSeed, data.timedSeed)
  assert.equal(data.timedSeed, fixtures.at(-1).seed)
  verifyContacts(fixtures.at(-1))
  const prior = [...history.rows]
    .sort((a, b) => a.web.ratio - b.web.ratio)
    .slice(0, 12)
    .map(v => v.id)
  const fields = ['loads', 'stores', 'conditions', 'selects', 'vectors', 'bulk']
  assert.deepEqual(counters.fields, fields)
  return data.rows.map(({ id }, i) => {
    const work = counters.rows[i]
    const recorded = history.rows[i]
    const details = tasks[id]
    assert.equal(details.length, 3)
    const slow = prior.indexOf(id)
    if (slow >= 0) assert(observations[id])
    for (const side of ['web', 'native'])
      for (const key of work[side]) {
        assert(Object.hasOwn(operations, key), 'Write an explanation for ' + key)
      }
    assert.deepEqual(
      work.fixtures.map(t => t.seed),
      data.seeds,
    )
    return {
      details,
      slow,
      original: ['web', 'native'].map(t => [
        recorded[t].results.Veyra.median,
        recorded[t].results.Rust.median,
      ]),
      web: work.web,
      native: work.native,
      counts: work.fixtures.map(t =>
        fields.map(k => [t.before[k], t.after[k], t.rust[k], t.cpp[k]]),
      ),
    }
  })
}
