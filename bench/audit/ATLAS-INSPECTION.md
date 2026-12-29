# What each Atlas number measures

This is a reading of the 120 programs in `bench/atlas/cases.py`. Each row states one boundary on interpretation and the method of a second, untimed calculation in `atlas_oracles.py`. Results are single numbers. An image or signal name alone does not mean a complete output was materialized. When the original program does write an array, the separate binary check inspects it too.

Unless specified, one input column has 4,096 elements. Byte values occupy 32-bit integer slots. The floating columns contain those bytes divided by 256. The alternatives below test the stated outputs. They are never substituted into the timed programs.

## Statistics

| Case | Scope and limitation | Independent check |
|---|---|---|
| total | Sums nonnegative byte values. The maximum sum fits comfortably in a signed word. | Sum the complete input directly. |
| span | Returns the range. It discards both endpoints. | Compare the first and last distinct keys. |
| sse | Returns a squared-error sum without averaging. | Expand the square using two second moments and a dot product. |
| mad | The title suggests a mean. The result is a sum of distances from the floored mean. | Weight the absolute distances by byte frequency. |
| mode8 | Returns the smallest modal byte on a tie. Table initialization is included. | Find the lowest key with maximum frequency. |
| welford | A single pass estimates sample variance with divisor 4,095. | Compute the variance numerator exactly on the integer lattice. |
| covariance | Estimates sample covariance using two passes. | Combine exact sums and the cross product before division. |
| weighted | Normalizes a weighted sum. All-zero weights exercise the denominator floor. | Divide the integer cross product by total weight, handling zero separately. |
| rms | Produces a single root mean square. Only eight bits of input precision vary. | Take one square root after summing integer squares. |
| equalpairs | Counts unordered pairs of equal observations. Long runs stress repeated writes. | Add the number of two-element combinations in each bucket. |

## Bit operations

| Case | Scope and limitation | Independent check |
|---|---|---|
| population | The source clears the low set bit until zero. A compiler can recognize this idiom. | Count ones in the concatenated binary representations. |
| parity | The folding sequence covers eight significant bits. | Reduce each byte's population count modulo two. |
| gray | Decodes byte-sized Gray values, then sums them. | Invert a table built by forward encoding. |
| morton | Interleaves two groups of eight bits per point. | Spread bits by position and add the disjoint planes. |
| bitrun | Runs follow the low bit across elements. | Split the low-bit stream at every zero. |
| thresholdbits | Packs eight flags into a byte, adds the byte and discards it. | Sum place values of every input at least 128. |
| backwards | Reverses each byte separately. | Parse each reversed eight-character bit string. |
| hamming | Includes initialization of a 16-entry table. | Count bits of the full-byte XOR directly. |
| unique | Uses sixteen small bitsets. The domain caps the answer at 256. | Count distinct byte keys. |
| transitions | Starts with the boundary from the first byte to the second. It omits the first byte's internal edges. | Count changes along a little-endian bit string starting at bit seven. |

## Ordering and search

| Case | Scope and limitation | Independent check |
|---|---|---|
| insertion | Sorts 64 separate groups of 64, reusing one scratch block. | Sort each group and sum one-based rank products. |
| counting | Emits a rank checksum from frequencies. No sorted output array is constructed. | Sort all values and weight ranks starting at one. |
| shellsort | Uses only the first 1,024 values. The lowest rank has zero weight. | Sort that prefix and use zero-based ranks. |
| lowerbound | Builds a monotone prefix from index one and probes 512 thresholds. | Apply a standard lower-bound search to accumulated increments. |
| merging | Constructs both input sequences before merging them. Equal values hide tie provenance. | Sort the combined sequences and apply the repeating 64-position weights. |
| partition | Preserves order on both sides of 128. It returns a weighted checksum. | Use stable sorting by a Boolean key. |
| topk | Ranks two-byte keys and keeps duplicates. The answer omits their order. | Select eight largest keys with a library heap. |
| nearest | Measures 128 queries against only 512 values. Distances discard the winning index. | Search distinct values for each minimum distance. |
| linearsearch | Uniform data can produce very early exits. A miss contributes 512. | Precompute first positions in the searched prefix. |
| knockout | Ties choose the earlier contestant over 12 elimination rounds. | Take the first index with maximum score. |

## Text and codecs

| Case | Scope and limitation | Independent check |
|---|---|---|
| runs | Counts encoded bytes for two-bit symbols, splitting runs at 255. No encoded stream is written. | Group equal symbols and round the segment count upward. |
| unpackruns | Expands 512 literal-length pairs, with lengths from one to eight. | Construct the byte stream and weight positions modulo 16. |
| delta | Accumulates differences modulo 256, then sums reconstructed values. | Take the low byte of each unrestricted prefix sum. |
| leadbytes | Scores candidate UTF-8 starts. It neither validates continuation bytes nor decodes text. | Index an explicit byte-class table including invalid starts. |
| nesting | Uses the low nibble to open or close a single counter. Underflow is clipped. | Subtract the running minimum from each cumulative depth. |
| linebreaks | Any byte with low five bits equal to ten breaks a line. | Split masked bytes and retain the longest part, including the tail. |
| uppercase | Only ASCII lowercase bytes change. The return value is their transformed sum. | Apply the standard byte-string uppercase conversion. |
| crlf | Normalizes masked five-bit symbols. A final return must not read past the buffer. | Replace paired line endings before isolated carriage returns. |
| quoted | Toggles on six-bit quote symbols. This is a separator counter with no CSV diagnostics. | Split at every quote and count commas in even segments. |
| words | Masking to seven bits can turn high bytes into ASCII letters. | Count maximal letter spans with a byte pattern. |

## Graphs and dynamic programming

| Case | Scope and limitation | Independent check |
|---|---|---|
| minpath | The 64 by 64 path includes the origin cost. Only rightward and downward moves are possible. | Search the directed grid with a priority queue. |
| editdistance | Uses two 128-byte prefixes and unit edit costs. | Keep the entire distance matrix to check the rolling row. |
| lcs | Matches only the low four bits of each symbol. | Turn matches into a longest increasing sequence of positions. |
| knapsack | Selects at most one copy of each of 96 items with capacity 256. | Read a separate previous row for every item. |
| lis | Uses a quadratic recurrence over the first 256 elements. Equal values cannot extend it. | Maintain minimal subsequence endpoints by binary search. |
| bfs | The graph is directed. Unreachable nodes contribute nothing, so frontier size can dominate. | Use unit-weight shortest paths on edges below the byte threshold. |
| floyd | This is a dense 32-node graph. The diagonal is zero and other weights are positive. | Run a priority-queue search separately from every vertex. |
| dijkstra | This is one source on 64 nodes. The sum covers all vertices. | Relax all edges from an immutable prior round until stable. |
| prim | The upper triangle alone determines undirected edge weights. | Sort edges and merge components with Kruskal's algorithm. |
| chain | Finds the lowest multiplication count for 32 compatible matrices. It performs no matrix products. | Recursively split dimension intervals and memoize costs. |

## Images

| Case | Scope and limitation | Independent check |
|---|---|---|
| gaussian | Uses a 3 by 3 separable kernel over 62 by 62 interior positions with integer rounding down. | Apply nine explicit weights to each cropped window. |
| sobel | Adds absolute horizontal and vertical responses. There is no Euclidean magnitude. | Convolve both masks directly in two coordinates. |
| crossmedian | The filter takes five cross samples, excluding diagonal neighbours. | Sort the five values with a standard median routine. |
| morph | Every interior pixel needs nine distinct offsets. A shifted row can preserve some global sums. | Form three row slices and sum the local ranges. |
| composite | The position supplies a repeating opacity ramp. Output pixels are discarded after accumulation. | Round the signed foreground difference over the background. |
| dither | A single in-place sweep diffuses signed error with a floor at each tap. | Gather previously emitted errors for each visited pixel. |
| luma | Uses 1,365 RGB triplets and ignores one trailing byte. | Zip three strided sequences and apply fixed integer weights. |
| summedarea | The four corners cover 7 by 7 windows with bottom-right coordinates starting at seven. | Multiply each pixel by the number of windows covering it. |
| equalize | Applies an inclusive cumulative histogram without subtracting the first nonzero bin. | Count values less than or equal to each distinct key. |
| bilinear | Uses fixed fractions over 63 by 63 positions. It returns a sum of interpolated samples. | Account for the exact rational area contributed by each border and interior pixel. |

## Physics

| Case | Scope and limitation | Independent check |
|---|---|---|
| spring | One symplectic update writes a position per particle. | Sum the two input columns before applying the linear update. |
| verlet | Updates only the interior of a chain, using current and previous positions. | Expand the damping and acceleration coefficients into a weighted stencil. |
| gravity | Accumulates squared horizontal force on 96 bodies. The self term is zero. | Evaluate each unordered pair once with opposite endpoint contributions. |
| pendulum | Advances 128 oscillators for 80 steps with a cubic restoring term. | Factor the acceleration and recompute each trajectory in the same step order. |
| impulses | Only adjacent, approaching particles within a strict distance contribute. | Convert the gap threshold to at most six byte levels. |
| wavegrid | One five-point wave update contributes squared height on interior cells. | Recombine the centre coefficient with the four neighbours. |
| heat | Four in-place sweeps use new top and left neighbours. Replacing the whole grid each pass changes the result. | Update by antidiagonals, preserving those dependencies. |
| inertia | The first column holds masses and the second positions. The zero-mass case has zero moment. | Compute the second moment from exact integer sums. |
| rk4 | Integrates 256 scalar logistic equations for 32 steps each. | Evaluate a factored derivative at the four intermediate states. |
| bounce | Gravity and signed quadratic drag precede a damped reflection, repeated 96 times. | Recompute each path with explicit paired reflection of position and velocity. |

## Geometry and voxels

| Case | Scope and limitation | Independent check |
|---|---|---|
| boxes | Two fixed half-column offsets define 2,048 pairs. Both overlap tests are strict. | Convert strict widths to inclusive integer limits. |
| disk | Includes the circle boundary for a fixed centre and radius. | Compare Euclidean distance using a library norm. |
| capsule | Sums signed distances to a fixed segment thickened by radius 0.07. | Use endpoint distances outside the segment and a perpendicular determinant inside. |
| area | Closes the contour. Signed contributions may cancel on self-intersections. | Integrate trapezoids along the oriented edges. |
| arclength | Sums an open polyline of 4,095 segments. | Compute byte-coordinate norms before rescaling once. |
| faces | The volume is 16 cubed and exterior faces count. The algorithm emits no triangles. | Start with six faces per solid and remove two per adjacent pair. |
| stencil | Uses only the interior cube of side 14 and sums absolute responses. | Address each neighbour by its three explicit coordinates. |
| skyline | A column is empty unless some sample reaches 236. Early exit depends on height. | Record the highest occupied layer during an ascending scan. |
| depthbuffer | Counts every strict improvement in 256 independent depth histories. | Process the arrivals separately for each addressed location. |
| polygon | Uses a 64-vertex path and 128 probes with a strict horizontal ray test. | Compare oriented integer determinants to avoid division at boundary crossings. |

## Linear algebra and learning

| Case | Scope and limitation | Independent check |
|---|---|---|
| matvec | Multiplies 64 rows by one vector and sums the resulting coordinates. | Reduce each matrix column before multiplying by its vector weight. |
| matmul32 | Computes a dense product and returns its squared Frobenius norm. | Contract two Gram matrices without forming the original product. |
| l2norm | Adds an epsilon inside the root. The return is the sum of normalized entries. | Divide the column sum by the common norm. |
| layernorm | Normalizes each row and applies the same 64 gain values. A constant gain can hide work by cancellation. | Derive the weighted centred sum and variance from row moments. |
| hardsigmoid | The clipped linear activation is summed across the input. | Use a piecewise integer numerator over 1,280. |
| quant | Uses one peak per row and truncates toward zero. It does not round to nearest. | Centre byte values at 128 and preserve the rounded scale before truncation. |
| gradient | Takes twelve full least-squares updates on the first 1,024 samples. | Reuse the four sufficient statistics of a linear fit. |
| kmeans | The first eight points are fixed centres. The routine neither moves them nor iterates training. | Minimize exact integer squared distances before dividing by the scale. |
| similarities | Computes 64 rowwise cosine scores with an epsilon in the denominator. | Rescale integer inner products and squared norms. |
| linearattention | A 16-feature, 128-position positive kernel uses the first 128 values of the second column as weights. | Form all query-key scores explicitly and normalize each query. |

## Signals

| Case | Scope and limitation | Independent check |
|---|---|---|
| window | Divides by 32 even before the first full window and rounds down. | Sum each clipped slice independently. |
| fir | Uses eight reversed coefficients. Only windows containing all eight samples count. | Square exact integer dot products and rescale the final energy. |
| highpass | Starts with zero filter state at the second sample. Repeated values need not imply zero state. | Filter the explicit first-difference sequence. |
| autocorr | Evaluates lags 1 through 32 on the first 1,024 samples and squares the correlations. | Dot each shifted integer prefix against its unshifted partner. |
| matched | Tests 512 starting offsets with a fixed 64-sample template. | Select the largest exact byte-coordinate dot product. |
| haar | Adds detail energies at all twelve levels. It leaves intermediate values in scratch. | Recover adjacent half-block means directly from prefix sums. |
| peaks | A peak must exceed 160 and both direct neighbours. Tied plateaus are excluded. | Scan overlapping triples against a common maximum. |
| envelope | Uses different attack and decay rates around the input midpoint. | Apply a convex blend with the appropriate retained fraction. |
| saturator | The soft clipper maps signed values before summing. Symmetric samples may cancel. | Divide each centred byte by 64 plus its magnitude. |
| biquad | A fixed second-order filter returns energy with zero initial state. | Use explicit input and output lags instead of delay registers. |

## Systems

| Case | Scope and limitation | Independent check |
|---|---|---|
| sieve | Only the first byte selects the upper bound. It lies between 3,800 and 4,055. | Test divisibility of each candidate through its square root. |
| cachemiss | Simulates 32 direct-mapped slots in memory. It does not count processor cache events. | Count runs in the address subsequence for each slot. |
| scheduler | Uses 128 jobs, quantum eight and a fixed traversal order. | Compute each completion clock from the service every job has received by then. |
| fenwick | Rebuilds the tree and performs 1,024 inclusive queries at multiples of four. | Read a plain prefix array at the same endpoints. |
| unions | Reports the component count on 256 nodes after 512 edges. The internal forest may have many equivalent representations. | Merge explicit sets and retain the number of disjoint groups. |
| arena | Computes aligned offsets for fixed requests. It does not allocate or free storage. | Add modular padding before each request. |
| probing | Counts occupied mismatching slots in a 2,048-entry table. Equal keys stop probing. | Model the occupied positions with a dictionary and a modular displacement. |
| heap | Counts parent moves during insertion. Neither extraction nor full sorting is included. | Count the winning ancestor levels before each library heap insertion. |
| intervals | Both integer endpoints count toward coverage. | Compute active intervals from sorted starts and earlier ends. |
| bucket | Refills before each admission and caps the available amount at 1,024. | Track the deficit from capacity rather than available tokens. |

## Simulation and planning

| Case | Scope and limitation | Independent check |
|---|---|---|
| lifecells | A single generation counts live interior cells. It does not store a next-generation board. | Accumulate neighbour counts from the set of occupied coordinates. |
| sand | Each interior site can topple once. The result depends on sweep order and need not be stable. | Account for earlier topplings above and to the left only. |
| inventory | Reorders before demand and bills holding cost on remaining stock. | Compute the signed post-demand balance before separating shortage and holding fees. |
| reservoir | Returns cumulative spill plus the final level. | Subtract total controlled discharge from total inflow in exact integer units. |
| traffic | Updates a 1,024-cell ring synchronously for twelve ticks. | Rotate an integer bitset and count incoming vehicles at empty sites. |
| pid | The integral term saturates and the error is measured before each control update. | Combine proportional and derivative coefficients, retaining the previous error. |
| bresenham | Traces 256 line segments from the origin. It accumulates coordinate XORs without storing pixels. | Round the shorter coordinate from a rational line parameter at every step. |
| tour | A greedy open route starts at zero and resolves ties by smallest index. There is no optimality claim. | Select the least Manhattan-distance and index pair in the unvisited set. |
| lifespan | A lifetime of zero does not recycle until the next decrement. | Count threshold crossings after a total decrement of 144. |
| bins | First-fit packing processes only 384 items in input order. | Track remaining space in each open bin, keeping the first feasible one. |
