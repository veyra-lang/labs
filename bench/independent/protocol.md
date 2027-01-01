# Sixteen tasks after the first speed revisions

The comparison on the previous twelve tasks motivated work on row updates, nested assignments, checked arithmetic and widened sums. Those twelve tasks are now regression tests. The first compiler for this new set is Veyra commit `0d039baf016b963460314ee006b108fc76c7d52a`. Record this protocol before writing or timing these implementations. Keep every row and every recorded series. A later compiler may replay this set, with the earlier results kept separately.

## Scope

All programs operate on 16,384-element inputs. A and E are signed 32-bit integers in [−16384, 16383]. X and Y are binary32 positions in [0, 32). T contains bytes. The outputs B, C and Z have the same length and hold two integer planes and one binary32 plane. A program initializes any scratch cells it reads. Calls repeat on the same inputs. No sorting, preprocessing, memory clearing or host function calls outside a program may do work that is part of its algorithm. Use the same traversal order and the same intermediate rounding across languages. Check every input and output bit before timing, plus the returned value, including on a second call with old scratch data.

Use these tasks in the order given. Every program has equal weight.

| ID | Operation | Observable work |
| ---: | --- | --- |
| 0 | Dither heights | Add the low seven bits of T to A + 16384, shift right by seven and saturate at 255. Store all values. |
| 1 | Local contrast | Compute the range of the centre and four axial neighbours at every interior cell of a 128 by 128 grid from A. |
| 2 | Energy by channel | Count readings and sum A into 64 channels determined by the upper six bits of T. |
| 3 | Compact visible IDs | Preserve the order of indices with nonnegative A and T below 128. Write their IDs and corresponding E. |
| 4 | Flood a room | Breadth-first search on a 96 by 96 grid, starting at cell zero. A neighbour with T divisible by eight is blocked. Visit left, right, up and down with a queue. Record distances. |
| 5 | Rising sequence | Keep a sorted array of minimum tails. Find the length of a strictly increasing subsequence of A by lower bound. |
| 6 | Assign points | For the first 2,048 positions choose the nearest of the next 16 by squared distance. Keep the first tie, its ID and distance. |
| 7 | Overlapping boxes | Count unordered pairs among 160 axis-aligned boxes at A and E, with half widths 64 + T and half heights 32 + T. Include touching edges. |
| 8 | Audio correlation | For each lag from zero through seven sum 2,048 signed products of A and shifted E in 64 bits. Return both halves in the output planes. |
| 9 | Envelope follower | Apply an attack coefficient of 1/8 and release of 1/32 to the absolute difference of X and Y. Start at zero and store every output. |
| 10 | Smooth a curve | Five adjacent X samples weighted 1, 4, 6, 4, 1, added in that order and divided by 16. Leave two cells on each edge untouched. |
| 11 | Rotate points | Rotate each X,Y pair about (16,16) with coefficients 0.6 and 0.8. Store the rotated vertical position and count those on the nonnegative horizontal side. |
| 12 | Matrix product | Multiply 32 by 32 matrices from X and Y in row, column, inner order. Store all results, accumulating each dot product in binary32. |
| 13 | Connected components | Use A and E modulo 4,096 as endpoints. Link roots after path halving. Keep the smaller root, store parent pointers and count remaining components. |
| 14 | Quoted fields | Scan T as bytes. Count commas outside double quotes, handle a backslash escape within quotes and record each delimiter offset. |
| 15 | Changed bits | Store and sum the population counts of A XOR E over the full 32-bit representation. |

## Measurement

* Build the Veyra Wasm twice, with the usual settings and with checked arithmetic. Use Clang C++17 at -O3 with SIMD and bulk memory, and Rust at optimization level 3 with SIMD, one codegen unit and fat LTO. Keep contraction off and use no fast math. Include direct JavaScript with typed arrays. Run all five in one process per input on Node 22 and Node 25.
* Use three timed inputs. Generate a pseudorandom stream from seed 917021, a repeating ramp, and a stream with runs from seed 632867. Also check all zeros, boundary values, alternating signs and a second random stream, seed 846741. Keep products and sums within the declared numeric domains. No timing-dependent choice of input.
* Calibrate each candidate independently until the median of three probes is at least 2 ms. Warm up ten rounds and measure forty. Visit all tasks in every round. Rotate the starting candidate and reverse traversal so each candidate occupies each slot equally. Capture per-call times and batch sizes. A run with wrong answers is invalid. Keep any rejected runs and the reason.
* Divide Veyra's median time by the comparison median for each task. The primary statistic is the geometric mean of these ratios across the sixteen tasks. Report it separately for each runtime and input. Also report the arithmetic mean, ratio of total times for one call per task, individual losses and repeated-round uncertainty. Avoid extrapolation to untested machines, languages, workloads or browser engines.
