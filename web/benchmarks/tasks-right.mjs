// Questions follow tasks 60 through 119 in bench/atlas/generated/tasks.json.
// Counts refer to one call, independent of how many calls a timing batch runs.
export const rightTasks = {
  spring: [
    'Where will each spring be after one step?',
    'Update the velocities of 4,096 springs from their current positions, then move them with a time step of 0.016. Return the sum of the new positions.',
    'Each position uses the velocity just computed for that spring. Using the old velocity would change the result.',
  ],
  verlet: [
    'How will a stretched chain move next?',
    'Update the 4,094 inner points of a 4,096-point chain and sum their new positions. Each point keeps 93.5% of its last displacement and feels a pull from its two neighbours.',
    'Every point reads the same old chain. Writing to a separate array keeps a new position from affecting the next point.',
  ],
  gravity: [
    'How strongly do 96 particles pull one another sideways?',
    'For each of 96 particles, add the horizontal pulls from all 96 positions, including a zero pull from itself. Return the sum of the 96 squared net pulls.',
    'The 9,216 pair checks use both coordinates to measure separation. Adding 0.001 to squared distance keeps the denominator positive even when two positions coincide.',
  ],
  pendulum: [
    'Where will 128 swinging pendulums end up?',
    'Advance each pendulum by 80 steps and add the final angles. The restoring term approximates the sine of the angle by subtracting one sixth of the angle cubed from the angle.',
    'Each swing has 80 linked updates. The new velocity moves the angle, and that angle determines the next force.',
  ],
  impulses: [
    'Which neighbouring objects are close enough for a collision response?',
    'Check 4,095 adjacent pairs. If their positions differ by less than 0.025 and the first velocity is larger, add a weighted velocity difference to the returned total.',
    'The denominator uses both positions plus 0.01. This calculation scores candidate contacts without changing either velocity.',
  ],
  wavegrid: [
    'How much displacement will remain after a ripple moves one step?',
    'Update the 62 by 62 interior of a 64 by 64 grid using two successive wave patterns and the four neighbouring heights. Return the sum of all 3,844 new heights squared.',
    'The four neighbours all come from the same time step. A separate destination grid keeps the calculation independent of scan order.',
  ],
  heat: [
    'How does heat spread across a plate when its edges stay fixed?',
    'Copy a 64 by 64 grid and make four passes over the interior, replacing each cell with the average of its four neighbours. After 15,376 replacements, return the sum of all 4,096 cells, including the edges.',
    'Updates happen in place. The neighbours above and to the left already contain new values from the current pass.',
  ],
  inertia: [
    'How hard would it be to turn a row of weights around its balance point?',
    'Use 4,096 masses and positions to find the centre of mass. In a second pass, sum each mass multiplied by the square of its distance from that centre.',
    'Every distance depends on the completed first pass. A weight twice as far from the centre contributes four times as much for the same mass.',
  ],
  rk4: [
    'Where will 256 populations finish if growth slows as they approach a limit?',
    'Advance each starting value through 32 steps of logistic growth and sum the final values. Four slope estimates per step give 32,768 evaluations in total.',
    'Each estimate uses the slope from the previous estimate. The four slopes are combined with weights of one, two, two and one before advancing.',
  ],
  bounce: [
    'How high will a collection of balls be after repeated bounces?',
    'Advance 256 balls through 96 steps each, applying gravity and drag proportional to speed squared. Return the sum of their final heights.',
    'When a ball crosses the floor, its overshoot is reflected and its velocity reverses at 75% of the previous speed. The next step uses that changed velocity.',
  ],
  boxes: [
    'How many pairs of boxes overlap on both axes?',
    'Pair each of the first 2,048 positions with the corresponding position in the second half of the list. Count pairs whose horizontal separation is under 31 units and vertical separation is under 47.',
    'Only the assigned pairs are compared. A separation exactly equal to either threshold fails the test.',
  ],
  disk: [
    'How many points land in a circular target?',
    'Check 4,096 points against a circle of radius 72 centred at (122, 139). Return the number inside the circle or on its edge.',
    'Comparing squared distances with 5,184 avoids taking square roots. The inclusive comparison counts a point exactly 72 units away.',
  ],
  capsule: [
    'How far are points from the surface of a thick line with rounded ends?',
    'For 4,096 points, find the nearest point on a fixed segment, measure the distance and subtract a radius of 0.07. Return the sum of those signed distances.',
    'The nearest point can be an endpoint. Restricting the projection to the segment handles both rounded ends, and points inside contribute negative values.',
  ],
  area: [
    'How much area does a closed outline enclose, and which way does it run?',
    'Walk 4,096 edges, including the edge from the last vertex back to the first. Return half the sum of the signed cross products of consecutive vertices.',
    'Reversing the vertex order changes the sign. If the outline crosses itself, regions traced in opposite directions can cancel.',
  ],
  arclength: [
    'How far would a pen travel along a path?',
    'Join 4,096 ordered points with 4,095 straight segments and return the sum of their lengths.',
    'Every segment uses a square root of the squared coordinate differences. The path ends at the final point with no extra line back to the start.',
  ],
  faces: [
    'How many cube faces are exposed to air?',
    'Scan a 16 by 16 by 16 block of 4,096 cells. For each value of at least 128, count the faces that touch a lower value or the outside of the block.',
    'Each solid cell has six possible faces. Boundary checks keep the last cell of one row from being mistaken for a neighbour of the first cell in the next.',
  ],
  stencil: [
    'How sharply do values change inside a cube?',
    'Visit the 2,744 interior cells of a 16 by 16 by 16 cube. Sum the absolute differences between six times each centre value and the sum of its six neighbours.',
    'The neighbours are one, 16 or 256 places away in the stored array. Omitting the outer layer keeps all six reads inside the cube.',
  ],
  skyline: [
    'How high is the highest occupied cell in each column?',
    'Search 256 columns from the top down, stopping at the first value of at least 236. Sum those heights from 1 to 16, with zero for an empty column.',
    'A tall occupied cell can end the search immediately. An empty column needs all 16 checks, so the total depends on where the occupied cells are.',
  ],
  depthbuffer: [
    'How often does a new sample move closer to the camera?',
    'Start 256 pixel depths at 256 and process 4,096 samples. Replace a stored depth whenever the new one is smaller, and return the number of replacements.',
    'Several samples can update the same pixel. Their order affects the replacement count even when the final closest depth stays the same.',
  ],
  polygon: [
    'How many points lie inside an irregular outline?',
    'Test 128 points against a closed outline of 64 edges each, for 8,192 edge checks. Count points whose horizontal ray to the right crosses an odd number of edges.',
    'An edge must straddle the height of the point before the crossing position is calculated. This excludes horizontal edges and avoids division by zero.',
  ],
  matvec: [
    'What does a 64-input transformation produce?',
    'Multiply each of 64 rows by the same 64 input values and add up each row’s products. Return the sum of the 64 row results after 4,096 multiplications.',
    'The input vector is reused for every row. Each row accumulates one running sum while its matrix entries are read in order.',
  ],
  matmul32: [
    'How large are the values in the product of two small matrices?',
    'Combine every row of one 32 by 32 matrix with every column of another, doing 32,768 multiplications. Store the 1,024 results and return the sum of their squares.',
    'The first matrix is read along a row. The second is read down a column, jumping 32 places between successive values.',
  ],
  l2norm: [
    'What remains after scaling a vector to roughly unit length?',
    'Add the squares of 4,096 inputs and take the square root after adding 0.00001. Divide every input by that length and return the sum of the scaled values.',
    'All inputs contribute to the shared divisor, so it must be known before scaling starts. The small addition keeps an all-zero vector safe to divide.',
  ],
  layernorm: [
    'How do rows compare after removing each row’s average and adjusting its spread?',
    'Visit 64 rows of 64 values three times each. Find the row mean, measure its spread, then scale each centred value by the inverse spread and a column-specific gain, returning their total.',
    'The second pass needs the mean and the third needs the spread. Adding 0.00001 to the variance allows even a constant row to be scaled.',
  ],
  hardsigmoid: [
    'How much signal passes through a gate that saturates at one?',
    'Transform each of 4,096 values by multiplying by 1.8 and subtracting 0.4. Clamp each result to the interval from zero to one and add all the outputs.',
    'The middle region is a straight line. The two outer regions use fixed limits, so the calculation needs no exponential function.',
  ],
  quant: [
    'What integer values can represent each row on its own scale?',
    'For each of 64 rows, find the largest distance of its 64 entries from 0.5. Scale the signed deviations to fit from −127 to 127, truncate towards zero and return the sum of the 4,096 integers.',
    'The row maximum determines the multiplier for every entry in that row. The function adds the integer codes without writing a packed byte array.',
  ],
  gradient: [
    'How does a fitted straight line change after a dozen corrections?',
    'Start with slope and intercept at zero, then revisit 1,024 examples for 12 rounds. Use the 12,288 prediction errors to adjust the line and return the final slope plus the intercept.',
    'Each round must collect two sums before changing either parameter. The next 1,024 predictions use those updated parameters.',
  ],
  kmeans: [
    'How closely do points fit eight fixed centres?',
    'Use the first eight points as centres and compare each of the other 1,016 points with all eight. Return the sum of the closest squared distances after 8,128 comparisons.',
    'Each point keeps only the smallest distance seen so far. The centres stay fixed and the routine does not save cluster labels or train new centres.',
  ],
  similarities: [
    'Do corresponding rows point in the same direction?',
    'Compare 64 pairs of matching rows, each 64 values long. For each pair, divide the dot product by a stabilised product of lengths and add the 64 scores.',
    'Each pair needs three running sums over the same inputs. Row one is paired with row one, so there is no full table of all possible row pairs.',
  ],
  linearattention: [
    'How can 128 queries share the same summary of earlier calculations?',
    'Use 128 rows of 16 features to build two summaries, one weighted by a scalar per row and one unweighted. Combine each of 128 queries with both summaries and return the sum of the resulting ratios.',
    'The two passes visit 2,048 features each. Reusing the summaries avoids building a separate 128 by 128 table of pair scores.',
  ],
  window: [
    'How can a dashboard smooth a stream of readings as they arrive?',
    'Process 4,096 samples, keeping a running sum over the most recent 32. Divide each sum by 32 with an integer shift and return the total of those averages.',
    'After the first 32 samples, each update adds one value and removes one. Earlier averages still divide by 32, as if missing readings were zero.',
  ],
  fir: [
    'How much variation remains after applying an eight-sample filter?',
    'Slide eight fixed weights over 4,096 samples and form 4,089 weighted sums. Return the sum of the squares of those outputs.',
    'Neighbouring windows share seven samples, but each sample moves to a different weight. The filter uses 32,712 sample-weight products.',
  ],
  highpass: [
    'How much rapid change is present in a sequence of readings?',
    'Compute 4,095 changes between consecutive readings. Add each change to the prior filtered value, multiply by 0.98 and return the sum of the absolute outputs.',
    'The previous output feeds back into the next step. A flat stretch of input lets that stored value decay gradually.',
  ],
  autocorr: [
    'Does a signal resemble a slightly delayed copy of itself?',
    'Compare 1,024 samples with copies shifted by one through 32 samples. For each shift, sum products over the overlap and add the square of that sum to the returned total.',
    'The overlap shrinks from 1,023 to 992 samples, giving 32,240 products across all shifts. The returned total combines the shifts without identifying a winning delay.',
  ],
  matched: [
    'How closely does a short reference pattern match any part of a longer signal?',
    'Try 512 starting positions and multiply each 64-sample window by the reference values in order. Return the largest sum of products, with zero as the minimum result.',
    'The 32,768 products reuse most of the same input samples at neighbouring offsets. Only the highest score is retained, so the location of that match is lost.',
  ],
  haar: [
    'How much detail appears at different scales of a signal?',
    'Copy 4,096 samples and repeatedly replace neighbouring pairs with their averages until one value remains. Return the sum of the squared differences from all 4,095 pairs.',
    'Each of the 12 levels reads the averages made by the level before it. This exposes both fine changes between samples and broader changes between groups.',
  ],
  peaks: [
    'How many distinct spikes rise above a threshold?',
    'Check the 4,094 interior readings in a list of 4,096. Count each reading that exceeds 160 and is strictly larger than both neighbours.',
    'The first and last readings lack a neighbour. Tied values on a flat peak fail the strict comparisons, so a plateau contributes no spikes.',
  ],
  envelope: [
    'How would a level meter react to a sudden spike?',
    'Measure the distance of each of 4,096 readings from 0.5. Move the meter 40% of the way towards a higher level or 2% towards a lower one, then sum all the meter readings.',
    'The current meter level determines which rate applies next. The same incoming value can produce a fast rise or a slow fall depending on the recent history.',
  ],
  saturator: [
    'How can a sensor display compress extreme readings smoothly?',
    'Rescale 4,096 readings by multiplying by four and subtracting two. Divide each result by one plus its absolute value and return the sum.',
    'The divisor grows with the size of each reading. Large magnitudes approach one while the sign is preserved, so there is no abrupt cutoff.',
  ],
  biquad: [
    'How much signal remains after a filter with two pieces of memory?',
    'Pass 4,096 samples through a fixed second-order filter starting from two zero values. Update both stored values at each sample and return the sum of squared outputs.',
    'The new output uses the first stored value. Updating that value in turn needs the old second value, so the order of the two updates matters.',
  ],
  sieve: [
    'How many prime numbers are below a chosen limit?',
    'Set the upper limit to 3,800 plus the first input byte, giving 3,800 to 4,055 entries. Starting at two, count unmarked numbers and cross out their multiples, returning the prime count below the limit.',
    'Marking starts at the square of each prime because its smaller composite multiples have already been visited. The number of writes depends on the limit and the primes found.',
  ],
  cachemiss: [
    'How often does a small cache need to fetch a new value?',
    'Process 4,096 lookups in a 32-slot cache, using the lowest five bits to choose a slot. Replace each mismatched value and return the total number of misses.',
    'Values such as 3 and 35 both map to slot 3. Alternating them causes repeated misses even if every other slot is free.',
  ],
  scheduler: [
    'When do jobs finish if each gets only a short turn?',
    'Give 128 jobs up to eight units of processing time per turn for 32 rounds. Add the clock reading whenever a job finishes and return the sum of those completion times.',
    'The 4,096 visits skip completed jobs. A short final turn advances the clock only by the work left in that job, which changes later completion times.',
  ],
  fenwick: [
    'How can many running totals be queried without adding everything again?',
    'Insert 1,024 values into a tree of partial sums, then ask for 1,024 totals from the start of the list to selected endpoints. Return the sum of the query answers.',
    'Each index identifies the size of one stored block through its lowest set bit. An update visits larger blocks while a query takes disjoint blocks moving back towards zero.',
  ],
  unions: [
    'How many separate groups remain after a list of connections?',
    'Start with 256 individual items and process 512 pairs. Merge two groups only when the endpoints have different roots, then return the number of groups left.',
    'Following a parent link also redirects it to the grandparent. This shortens future searches, so the cost of each lookup depends on the earlier connections.',
  ],
  arena: [
    'How much memory would a list of aligned allocations occupy?',
    'Place 4,096 blocks of 1 to 256 bytes in order, rounding each starting offset up to a required alignment from 1 to 128 bytes. Return the final offset, including all padding.',
    'Every block starts from the previous end. The alignment is always a power of two, so a bit mask can round the offset without allocating any actual blocks.',
  ],
  probing: [
    'How often does a table have to skip an occupied slot?',
    'Make 1,536 insertions into 2,048 empty slots using keys formed from two input bytes. Return the number of times a search had to advance past a different key.',
    'The search moves one slot at a time and wraps at the end. An empty slot or an existing copy of the key ends the search without adding another skip.',
  ],
  heap: [
    'How much rearranging does a priority queue need as jobs arrive?',
    'Insert 4,096 values into a binary heap with the smallest value at the root. Count how many parent entries move down to make room for incoming values.',
    'A small value can climb several levels. If its parent is already smaller or equal, insertion ends immediately. Only moves by parents contribute to the total.',
  ],
  intervals: [
    'What is the largest number of jobs active at once?',
    'Record a start and an end marker for each of 2,048 intervals. Scan 512 time slots, keeping a running number of active intervals and returning its maximum.',
    'Subtracting one in the slot after each end keeps the last slot of a job inclusive. The result is peak concurrency, distinct from total busy time.',
  ],
  bucket: [
    'How many requests can a service admit under a refill limit?',
    'Start with 1,024 tokens and process 4,096 requests. Before each request, add half the refill value rounded down, cap the balance at 1,024 and return the number of affordable requests accepted.',
    'An accepted request spends its cost immediately. A rejected request leaves the balance available for the next arrival.',
  ],
  lifecells: [
    'How many cells will be alive after one generation?',
    'Check the 3,844 interior cells of a 64 by 64 board and return the count that will be alive next time. Three live neighbours make any cell live, and two keep an existing live cell alive.',
    'Each test reads a three-by-three patch and subtracts the centre cell from the count. All 34,596 patch reads refer to the unchanged starting board.',
  ],
  sand: [
    'How many piles topple in one sweep across a tray of sand?',
    'Start 4,096 piles with zero to seven grains each. Visit the 3,844 interior piles once and count how many give one grain to each of four neighbours.',
    'A pile topples when it has at least four grains. Updates are immediate, so a later pile may receive grains before its turn, while an earlier one must wait for another sweep.',
  ],
  inventory: [
    'What does a simple restocking rule cost over time?',
    'Start with 340 units and simulate 4,096 periods of demand. Order 200 more when stock falls below 56 and return the combined cost of orders, unmet demand and storage.',
    'Each order costs 20 and arrives before demand is served. Each missing unit costs five, and every full group of 16 units left over costs one to store.',
  ],
  reservoir: [
    'How much water spills from a small reservoir as inflow and release change?',
    'Start at one quarter of capacity and process 4,096 pairs of incoming and outgoing amounts. Return the accumulated overflow plus the water still stored at the end.',
    'Overflow is counted before water is released. Reversing those two operations could reduce the spill even with exactly the same inputs.',
  ],
  traffic: [
    'How many moves can cars make on a circular one-lane road?',
    'Simulate 12 rounds on 1,024 positions, making 12,288 occupancy checks. Count every one-place move into a space that was empty at the start of its round.',
    'Cars move simultaneously into a second array. A car cannot use a space vacated in the same round, and the final position connects back to the first.',
  ],
  pid: [
    'How well does a feedback controller follow a changing target?',
    'Track 4,096 target readings. Add the squared tracking error before every correction and return the total.',
    'Each correction combines the present error, its change since the last reading and an accumulated error limited to the range from −1 to 1. The updated value affects the next reading.',
  ],
  bresenham: [
    'Which grid positions does a straight line pass through?',
    'Follow 256 lines from the origin to integer endpoints. After each step, combine the two coordinates with bitwise XOR and add that value to the returned check total.',
    'A running integer error decides whether to move horizontally, vertically or both. Starting at the origin, the number of steps equals the larger of the two destination coordinates.',
  ],
  tour: [
    'How far does a courier travel by always choosing the nearest remaining stop?',
    'Start at stop zero and pick the next stop 95 times, comparing 4,560 distances in all. Sum horizontal and vertical travel along the chosen legs, ending at the last delivery.',
    'Each choice changes both the current position and the remaining stops. Ties go to the first candidate in list order, and the trip ends without returning to the depot.',
  ],
  lifespan: [
    'How often must a particle system recycle expired particles?',
    'Reduce 2,048 lifetime counters by nine for 16 rounds. Count how many of the 32,768 updates push a counter below zero and trigger a refill.',
    'A refill adds the particle’s assigned lifetime plus 16 to its balance. Overshooting zero reduces the next lifetime, while landing exactly on zero delays the refill until the next round.',
  ],
  bins: [
    'How many boxes are needed if each item goes into the first one with room?',
    'Place 384 items, each with a size from 1 to 128, in boxes of capacity 256. Open a new box only if every existing one is too full, then return the number opened.',
    'Every search starts with the first box. The input order determines which gaps remain and how many boxes a later item must check.',
  ],
}
