// Tasks 0–59 in bench/atlas/generated/tasks.json. Each count describes one call.
// Where a task returns a check value, spell out how the result is combined.
export const leftTasks = {
  total: [
    'How many units did the meter record in all?',
    'Read 4,096 observations and return their sum.',
    'Every observation contributes once. The running total must span many more values than the 0–255 range of a single reading.',
  ],
  span: [
    'How far apart are the highest and lowest readings?',
    'Check 4,096 readings against a running minimum and maximum. Return the largest reading minus the smallest.',
    'Both limits come from the same pass. An extreme near the start still matters after thousands of ordinary readings.',
  ],
  sse: [
    'How much do two sets of readings disagree?',
    'Subtract each of 4,096 pairs of readings, square each difference and return the sum of those squares.',
    'Squaring keeps positive and negative errors from cancelling. An error twice as large adds four times as much to the total.',
  ],
  mad: [
    'How far do the readings stray from their average in total?',
    'Average 4,096 readings and round down to a whole number. Visit them again and return the sum of their absolute distances from that number.',
    'Every distance needs the average from the first pass. The function stops before dividing the total by 4,096 to get a mean deviation.',
  ],
  mode8: [
    'Which byte value occurs most often?',
    'Clear 256 counters, count 4,096 bytes and search the counters. Return the value with the largest count.',
    'Several values can tie. The search starts at zero and changes its choice only for a larger count, so the smallest tied value wins.',
  ],
  welford: [
    'How spread out are the readings as they arrive?',
    'Update the mean and the accumulated squared variation once per reading for 4,096 readings. Divide by 4,095 to return the sample variance.',
    'Each update uses the distance from the old mean and the distance from the new mean. Their product keeps the calculation valid as the mean moves.',
  ],
  covariance: [
    'Do two sensors tend to rise and fall together?',
    'Find both averages over 4,096 pairs. In a second pass, multiply the two deviations in each pair and return their sum divided by 4,095.',
    'The pairing matters. Two readings on the same side of their respective averages contribute a positive amount, and opposite sides contribute a negative amount.',
  ],
  weighted: [
    'What is the average when some readings count more than others?',
    'Multiply 4,096 readings by their individual weights. Return the sum of the products divided by the total weight, with a minimum divisor of 0.000001.',
    'Both totals must cover the same pairs. The lower bound keeps the division defined even when every weight is zero.',
  ],
  rms: [
    'What steady reading would have the same average squared strength?',
    'Square 4,096 readings, average the squares and return the square root.',
    'The square root is taken once at the end. Large readings influence the result more strongly because the averaging happens after squaring.',
  ],
  equalpairs: [
    'How many pairs of records carry the same code?',
    'Track 256 possible codes across 4,096 records. For each record, add the number of earlier records with its code and return the total.',
    'The count must be read before it increases. A fourth copy of a code makes three new pairs, and no record pairs with itself.',
  ],
  population: [
    'How many switches are on across all the bytes?',
    'Read 4,096 bytes and clear the lowest set bit repeatedly in each one. Return the total number of bits cleared.',
    'Each pass through the inner loop removes exactly one set bit. A zero byte needs no passes and a byte with all bits set needs eight.',
  ],
  parity: [
    'How many bytes have an odd number of switches on?',
    'For each of 4,096 bytes, combine it with copies shifted right by four, two and one bit using exclusive OR. Add the final low bits to count bytes with odd parity.',
    'Each shift uses the preceding result. After the third step, the lowest bit reflects whether an odd number of the original eight bits were set.',
  ],
  gray: [
    'What positions do these Gray-coded sensor readings represent?',
    'Decode 4,096 eight-bit Gray codes and return the sum of their ordinary binary values.',
    'In Gray code, consecutive positions differ in one bit. Three successive exclusive OR steps with shifts of one, two and four spread the information from higher bits to lower ones.',
  ],
  morton: [
    'How can each point on a square grid become a single lookup key?',
    'Turn 4,096 pairs of eight-bit coordinates into 16-bit keys by alternating their bits. Return the sum of the keys.',
    'Three rounds of shifts and masks spread each coordinate into alternate positions. The first coordinate occupies the even bit positions and the second fills the gaps.',
  ],
  bitrun: [
    'How long is the longest stretch with the first flag switched on?',
    'Check the lowest bit in each of 4,096 successive bytes. Return the largest number of consecutive bytes where that bit is one.',
    'Only the low bit of each byte matters. An even value ends the current stretch, but the longest stretch seen so far must survive the reset.',
  ],
  thresholdbits: [
    'How can eight threshold checks fit in one byte?',
    'Split 4,096 readings into 512 groups of eight. Pack each group into a byte with one bit per reading at or above 128, then return the sum of the 512 packed values.',
    'A reading’s position determines the bit it sets. Passing the first check adds 1 to the packed value, while passing the eighth adds 128.',
  ],
  backwards: [
    'What if a device expects the bits of every byte in reverse order?',
    'Reverse the eight bits inside each of 4,096 bytes. Return the sum of the reversed values.',
    'Swap neighbouring bits, then adjacent pairs, then the two halves of each byte. The order of the bytes themselves stays the same.',
  ],
  hamming: [
    'How many individual bits differ between two recordings?',
    'Build a 16-entry table of bit counts. Compare 4,096 byte pairs with exclusive OR and return the total of 8,192 table lookups.',
    'A one in the comparison marks a difference. Splitting each comparison into two four-bit halves lets both halves use the same small table.',
  ],
  unique: [
    'How many different codes did the scanner see?',
    'Start with 16 empty groups of 16 flags. Mark the matching flag for each of 4,096 bytes and return the number of flags set for the first time.',
    'The upper four bits of the byte choose a group. The lower four select one flag in it, so a repeated code finds its own flag already set.',
  ],
  transitions: [
    'How often does a stream of bits switch between zero and one?',
    'For each of the last 4,095 bytes, compare seven adjacent bit pairs inside the byte and one pair across the previous byte boundary. Return the number of changes among those 32,760 pairs.',
    'Bits are read from low to high. The previous byte supplies its highest bit for the boundary check, so the seven internal pairs of the very first byte are omitted.',
  ],
  insertion: [
    'How do the values rank within each small batch?',
    'Sort 64 independent batches of 64 values by inserting each value into its place. Multiply each sorted value by its position from 1 to 64 and return the total across all batches.',
    'Each insertion shifts larger values to the right. The number of shifts depends on how far that item is from its final place in the sorted portion.',
  ],
  counting: [
    'Can a frequency table tell us the order of the readings?',
    'Count 4,096 bytes in 256 bins. Visit the bins from low to high, multiplying each occurrence by its sorted position starting at 1, and return the sum.',
    'Repeated values take successive positions. The counters give the order directly, so the function can calculate the total without storing a second list of sorted readings.',
  ],
  shellsort: [
    'Can we move faraway items closer to their sorted positions first?',
    'Copy 1,024 values and sort them in ten passes, halving the gap from 512 to 1. Return the sum of each sorted value multiplied by its position starting at zero.',
    'The ten passes start 9,217 insertions in all. Each item can move back several gaps, depending on how much the earlier passes have already put in order.',
  ],
  lowerbound: [
    'Where should each new value enter an ordered list?',
    'Build 4,096 running totals starting at zero with increments from 0 to 3. For each of 512 targets formed by multiplying a byte by 24, find the first position at or above the target and return the sum of those positions.',
    'A zero increment creates equal neighbours. Binary search must keep looking left when it finds a match, and returns position 4,096 if all values are smaller.',
  ],
  merging: [
    'How do we combine two ordered lists while keeping their order?',
    'Build two lists of 2,048 running totals each. Merge the 4,096 entries, multiply them by repeating weights from 0 to 63 in merged order and return the sum.',
    'Each choice advances only the list that supplied the next item. Equal entries come from the first list first, and either list can run out before the other.',
  ],
  partition: [
    'Can we separate low and high readings without scrambling either group?',
    'Scan 4,096 bytes twice, copying values below 128 first and the rest second. Read the grouped values with repeating weights from 0 to 31 and return the sum of the weighted values.',
    'Each pass writes matches in arrival order. Both passes share the next free output position, so the high group begins immediately after the low group.',
  ],
  topk: [
    'What are the eight highest scores seen so far?',
    'Combine each of 4,096 byte pairs into one score by multiplying the first byte by 256 and adding the second. Keep the eight highest scores and return their sum.',
    'The eighth score acts as a moving cutoff. A new qualifying score shifts lower scores down and drops the former last entry. Equal scores can occupy several places.',
  ],
  nearest: [
    'How close is each request to the nearest available size?',
    'Compare each of 128 requested values with all 512 choices, for 65,536 comparisons. Return the sum of the 128 smallest absolute differences.',
    'Each request starts a fresh search. Even after an exact match, this version still checks the remaining choices and keeps the best distance.',
  ],
  linearsearch: [
    'How far into the list is the first matching record?',
    'Look up 128 keys in the same 512-entry list and add their first matching positions, counting from zero. A missing key contributes 512 to the returned sum.',
    'A search stops at its first match. The total number of comparisons can reach 65,536 if every search needs the entire list.',
  ],
  knockout: [
    'Which entry wins a knockout contest?',
    'Score each entry as three times its first value plus its second. Run 4,095 matches over 12 rounds starting with 4,096 entries and return the original index of the winner.',
    'Each match advances one original index into the next round. On equal scores the left entry wins, so the earliest tied entry survives.',
  ],
  runs: [
    'How many bytes would it take to store repeated symbols in groups?',
    'Read the top two bits of 4,096 bytes as symbols from 0 to 3. Charge two bytes for each group of identical neighbours and return the estimated encoded size.',
    'One byte holds the symbol and one holds the repeat count. A sequence longer than 255 must start another group even if the symbol stays the same.',
  ],
  unpackruns: [
    'How do short repeat instructions expand into individual readings?',
    'Take 512 value and count pairs. Repeat each value one to eight times, then return the sum of the expanded values multiplied by repeating weights from 0 to 15.',
    'The lowest three bits of each count byte give the number of extra copies. The next output position depends on every earlier repeat count, and the final length ranges from 512 to 4,096.',
  ],
  delta: [
    'What readings do we get if each byte records a change?',
    'Start at zero and add 4,096 successive changes, keeping only the lowest eight bits after each addition. Return the sum of all 4,096 reconstructed readings.',
    'Each reading starts from the preceding one. A value of 255 followed by a change of 2 wraps around to 1, while the overall sum keeps growing.',
  ],
  leadbytes: [
    'What sequence lengths do these possible UTF-8 start bytes suggest?',
    'Inspect 4,096 bytes independently. Return the sum of the lengths indicated by possible start bytes, from one byte for ASCII to four for values 240 through 244.',
    'Continuation bytes and invalid starting values contribute zero. The scan never checks that any following bytes complete a character, so the sum cannot establish that the text is valid UTF-8.',
  ],
  nesting: [
    'How deep do the brackets get, and how many still need closing?',
    'Examine the lowest four bits of 4,096 bytes, treating 0–2 as opens and 3–5 as closes. Return the deepest level multiplied by 4,097 plus the final number of unclosed brackets.',
    'A close at depth zero leaves the depth at zero. Since the final depth cannot exceed 4,096, division by 4,097 and the remainder recover the two answers.',
  ],
  linebreaks: [
    'What is the longest stretch between line breaks?',
    'Scan 4,096 bytes and treat any byte whose lowest five bits equal 10 as a break. Return the largest number of consecutive non-break bytes.',
    'High bits are ignored, so several byte values act as line breaks. The last line can also win even if it has no closing break.',
  ],
  uppercase: [
    'How do the character codes change when lowercase letters become capitals?',
    'Scan 4,096 bytes, subtract 32 from lowercase ASCII codes 97 through 122 and return the sum of all resulting byte values.',
    'The two range checks leave punctuation, existing capitals and bytes above 127 untouched. This operation only handles the 26 lowercase ASCII letters.',
  ],
  crlf: [
    'How can two ways of ending a line give the same result?',
    'Read the lowest five bits of 4,096 input bytes. Replace code 13 with 10, consume a following 10 as part of the same break and return the sum of the resulting codes.',
    'The scan sometimes moves ahead by two bytes. It must check that another byte exists before looking past a final code 13.',
  ],
  quoted: [
    'Which commas separate fields instead of appearing inside quotes?',
    'Take the lowest six bits of 4,096 bytes. Toggle the quoted state on code 34 and return the number of commas, code 44, encountered outside quotes.',
    'The meaning of a comma depends on all earlier quote marks. Every quote toggles the state here, with no check for a malformed field or an unclosed quote.',
  ],
  words: [
    'How many groups of consecutive letters are in this stream?',
    'Read the lowest seven bits of each of 4,096 bytes and count the starts of runs of ASCII letters. Return that count.',
    'Uppercase and lowercase letters can belong to the same run. A digit, space or punctuation mark ends it, so the next letter starts a new group.',
  ],
  minpath: [
    'What is the cheapest way across a grid if each step goes right or down?',
    'Read the costs of all 4,096 squares in a 64 by 64 grid and return the lowest total from the upper left to the lower right, including both endpoints.',
    'Every inner square can be reached from above or from the left. One row of stored costs is enough because the current entry still holds the cost from above when the entry to its left has already been updated.',
  ],
  editdistance: [
    'How many single edits will turn one sequence into the other?',
    'Compare two sequences of 128 bytes across 16,384 pairs of prefix lengths. Return the smallest number of insertions, deletions and replacements needed to make them match.',
    'Each update needs the costs to the left, above and diagonally above. The diagonal must be saved before the next write replaces it in the 129-entry working row.',
  ],
  lcs: [
    'How many symbols can the two sequences keep in the same order?',
    'Reduce each of two 128-byte sequences to symbols from 0 to 15 and compare all 16,384 position pairs. Return the longest shared length when gaps are allowed.',
    'Matching symbols extend the best result for the earlier prefixes. A mismatch keeps the better result from skipping one symbol on either side.',
  ],
  knapsack: [
    'What is the most valuable load that fits in a bag?',
    'Try 96 items with weights from 1 to 32 and a capacity of 256. Track the best value at each of 257 capacities including zero, and return the best value at 256.',
    'For each item, capacities are visited from 256 down to its weight. Reading a smaller capacity before updating it for this item prevents the same item from being taken twice.',
  ],
  lis: [
    'How long a rising sequence can we find if we may skip readings?',
    'Compare each of 256 readings with all earlier readings, for 32,640 pairs. Return the longest strictly increasing length found.',
    'A reading can extend the best sequence ending at an earlier, smaller value. Equal values cannot extend it, and each earlier length must already be known.',
  ],
  bfs: [
    'How many steps does it take to reach the connected stops from stop zero?',
    'Search a network of 64 stops, checking 64 possible outgoing links per reached stop. A byte below 19 marks a link. Return the sum of the minimum step counts for all reachable stops.',
    'The queue processes nearer stops first, so the first visit gives the shortest step count. Unreachable stops stay out of the queue, limiting the search to at most 4,096 link checks.',
  ],
  floyd: [
    'What would it cost to travel between every pair of towns?',
    'Start with 1,024 direct costs for 32 towns, setting travel to the same town to zero. Try each town as a stopover for every ordered pair and return the sum of the final shortest costs.',
    'The 32,768 route checks reuse earlier improvements. A route through the current stopover may already include several towns considered on previous passes.',
  ],
  dijkstra: [
    'What is the combined cost of the cheapest route from one depot to each stop?',
    'Start at node zero in a 64-node network with positive travel costs. In each of 64 rounds scan 64 candidate nodes, check 64 outgoing routes from the closest remaining node and return the sum of the final distances.',
    'The selected distance is final because adding another positive-cost edge cannot shorten a route to that node. Each new distance estimate combines the whole trip so far with the next edge.',
  ],
  prim: [
    'How cheaply can we connect all the sites with cables?',
    'Starting at site zero, run 64 rounds, each scanning 64 candidates and 64 connection costs. Return the sum of the 63 cable costs chosen to connect all 64 sites.',
    'The stored cost is the cheapest single cable into the growing network. Looking up each pair in the same half of the cost table makes a cable cost the same from either end.',
  ],
  chain: [
    'How should we group matrix products to do the least arithmetic?',
    'Use 33 dimensions to describe 32 matrices. Try 5,456 ways to split the 496 contiguous groups of two or more matrices and return the minimum count of scalar multiplications for the full chain.',
    'Each possible split combines two best costs for shorter groups with the cost of joining their results. Only the dimensions are used, so no matrix entries need to be multiplied.',
  ],
  gaussian: [
    'What happens when a photo is softened with a weighted blur?',
    'For each of 3,844 inner pixels in a 64 by 64 image, weight the centre by four, its four direct neighbours by two and the corners by one. Divide each sum by 16, round down and return the sum of the blurred values.',
    'Adjacent windows reuse many source pixels. The one-pixel border supplies neighbours but receives no output of its own.',
  ],
  sobel: [
    'How strong are the edges in this small image?',
    'At 3,844 inner pixels, compare weighted left and right columns and weighted top and bottom rows in a 3 by 3 window. Add the absolute values of both changes and return the total.',
    'A dark-to-light change and a light-to-dark change contribute equally. The score uses the sum of the two absolute changes, so it needs no square root.',
  ],
  crossmedian: [
    'How can a single bright speck be suppressed using nearby pixels?',
    'Take each of 3,844 inner pixels and its four direct neighbours. Use nine comparisons per group to find the middle of the five values and return the sum of all the middle values.',
    'The first three selection passes put the three smallest values in order. The middle value is then known even though the two largest need no final ordering.',
  ],
  morph: [
    'How much contrast is there in the patches of a photo?',
    'Inspect nine values around each of 3,844 inner pixels of a 64 by 64 image. Return the sum of the 3,844 differences between the local brightest and darkest values.',
    'Both extremes must be reset for each window. One bright or dark speck can affect several overlapping windows even if every other pixel is unchanged.',
  ],
  composite: [
    'What happens as one layer fades into another?',
    'Blend 4,096 pairs of channel values. Repeat a 256-step opacity ramp 16 times, round each blend to the nearest whole value and return the sum of the blended values.',
    'The two weights add to 255. At opposite ends of each ramp one layer contributes everything, while the intermediate positions mix the two layers.',
  ],
  dither: [
    'How many pixels turn white when a grey image is reduced to black and white?',
    'Copy a 64 by 64 image, then make 3,906 black-or-white decisions across 63 rows and 62 columns. Values above 127 become white. Return the number of white decisions.',
    'Each decision distributes its rounding error to the next pixel and three pixels below. The first and last columns and the last row can receive error without being counted.',
  ],
  luma: [
    'How bright is an image after its colours are converted to greyscale?',
    'Read 1,365 groups of red, green and blue bytes, weighting them by 77, 150 and 29. Divide each weighted sum by 256, round down and return the sum of the resulting brightness values.',
    'Green contributes the largest share. The input has 4,096 bytes, so one trailing byte is left over after the last complete colour triple.',
  ],
  summedarea: [
    'How do we total thousands of overlapping square patches?',
    'Build a table of running rectangular sums for a 64 by 64 image. Read four table entries for each of 3,249 squares of 7 by 7 pixels and return the sum of their totals.',
    'Subtracting two rectangles removes their shared corner twice, so it must be added back once. The chosen corners leave the first row and first column outside every sampled square.',
  ],
  equalize: [
    'How does the distribution of brightness change the shade assigned to each pixel?',
    'Count 4,096 pixels in 256 brightness bins. Build a conversion table from the cumulative counts, apply it to all 4,096 pixels and return the sum of their new brightness values.',
    'A pixel takes 255 times the fraction of pixels at or below its original brightness, rounded down. The darkest occupied bin can therefore map to a value above zero.',
  ],
  bilinear: [
    'What value should a pixel have between four sample points?',
    'In each of the 3,969 adjacent two-by-two groups of a 64 by 64 grid, sample 35% across and 67% down. Return the sum of the interpolated values.',
    'First blend the two values on each row horizontally, then blend those two results vertically. Every sample needs a neighbour to the right and below, which sets the 63 by 63 bounds.',
  ],
}
