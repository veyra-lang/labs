// An excerpt is located in the shipped program during the build. The dialog,
// offline project and case study all show the same lines as the .vey download.
const selections = {
  play: [
    'pub fn legPosition(',
    8,
    'Keep two flights together',
    'A gate number plus the fraction of the open leg gives both pilots a shared position along the course. The lead can replay at the new pilot’s pace.',
    'Open Wing relay and slow down between two gates.',
  ],
  islands: [
    'let n = min(95, int(streamProgress))',
    8,
    'Ride the path you planted',
    'The skiff samples neighbouring points along the stream. Steering moves it across the path. Slip and sideways drift lower its flight.',
    'Open Cloud Orchard, raise one bed and check the curve in Scout.',
  ],
  rail: [
    'pub fn reroute(',
    11,
    'Move a whole passenger group',
    'The two connections form a pair. Flip the low bit to change stations. Subtract the group from one seat count and add it to the other.',
    'Open Sky lifts and switch one row. Which cable car fills first?',
  ],
  echo: [
    'if take > 0 && footsteps[tick]',
    9,
    'Let an old footstep draw the guard away',
    'A brass plate records a crossing. On the next take the guard heads to the position in that frame of film.',
    'Try IV · Footsteps. Move the first crossing later and watch the guard.',
  ],
  runes: [
    'pub fn reverseCue(',
    7,
    'Draw a wave towards the other bank',
    'Compare the ends of the learned stroke with the slope. A wave can still count as Tide when you draw it backwards.',
    'Choose Guardian and start the next stroke at the gold dot.',
  ],
  deep: [
    'pub fn callSchool(',
    8,
    'Call the school back together',
    'A call lasts 108 updates. The guard stops a second call from consuming another chance while the first one is active.',
    'Use Guide school and call the group before a tide.',
  ],
  silk: [
    'pub fn path(',
    8,
    'Choose the next branch',
    'A fork must still be ahead. The runner sets the high or low route and the moving branches update together.',
    'Take the low branch in Wind forks. Miss the next grip and watch the net.',
  ],
  glass: [
    'fn changeEcho(',
    9,
    'Delay part of a beam',
    'A dial has six positions. Add five to step back one beat. A mirror flips direction instead. Both edits recompute the arrival times.',
    'Enter Echo rooms. Turn the first dial backwards, then forwards.',
  ],
  frost: [
    'origin = sled',
    5,
    'Move an upgraded tower',
    'An occupied plot blocks the sled. A free plot receives the tower type and its current level. The travel and firing clocks continue below.',
    'Choose River run and move a tower just before the ice opens.',
  ],
  cards: [
    'pub fn appeal(',
    11,
    'Stop one reply',
    'The appeal spends one action and marks this reply as skipped. The earlier law stays in force.',
    'Try Rival court. Compare the next hit before and after the appeal.',
  ],
  radio: [
    'pub fn viable(',
    3,
    'Can the cutter make it?',
    'One check combines three conditions. The cutter must cover the distance, beat the fog and have fuel for the planned crossing.',
    'Change the last leg to Full. Check the fuel before departure.',
  ],
  link: [
    'packet Pulse[37]',
    1,
    'Define a packet once',
    '37 identifies the message type. The compiler builds the encoder, validator and decoder from this line. The same bytes travel over different transports.',
    'Change the message ID on one end and watch the receiver reject the packet.',
  ],
  wind: [
    'each p in dust {\n        let i = clamp',
    10,
    'Make the airflow visible',
    'Each speck of dust picks up the velocity of its own grid cell. Specks that hit a wall or leave the channel return to the inlet.',
    'Build a wall with a narrow gap and follow the specks through it.',
  ],
  loop: [
    'test "a pinned collision',
    10,
    'Resolve a scheduling conflict',
    'Two requests use the same wire at once. Both are pinned, so no schedule works. Release the second request and check that every bit arrives.',
    'Remove the pin assertion. The following apply assertion will fail.',
  ],
  rows: [
    'pub fn combine()',
    6,
    'Filter a million rows',
    'Each mask spends one bit per row. The & operator keeps rows that pass every filter. Drawing a lasso adds one more condition.',
    'Try (horizontal | vertical) to keep points in either strip.',
  ],
  ink: [
    'let dx = x - startX(k)',
    7,
    'Pick the next stroke',
    'Compare squared distances to the next pen position. No square root is needed. A lower stroke number settles a tie.',
    'Compare the distance the pen travels off the paper before and after sorting.',
  ],
  orbit: [
    'let a = GM * gravity /',
    8,
    'Pull each star towards two galaxies',
    'This part of a kernel updates one star. No star reads another star’s result, so the same formula can run on a CPU or GPU.',
    'Set companion to zero and compare the paths.',
  ],
  routes: [
    'pub fn bridge(i:',
    6,
    'Reroute around a closed bridge',
    'One bit represents each bridge. Flip just that bit, then let solve reassign the remaining stops without undoing completed deliveries.',
    'Close the middle bridge before and after the first delivery. Compare late stops.',
  ],
  sound: [
    'for i in 1..=harmonics {',
    4,
    'Cut the hum and its harmonics',
    'For each frequency the filter runs forwards and backwards over the selection. The inclusive range keeps the final harmonic.',
    'Compare the spectrum with one harmonic and with three.',
  ],
  stack: [
    'for dy in -8..=8 {',
    10,
    'Align two night exposures',
    'Two inclusive ranges give 289 shifts. Keep the one with the least error, then check its neighbours more carefully.',
    'Narrow both ranges to -2..=2 and check the sharpness of the moving stars.',
  ],
  attention: [
    'pub fn visible(i:',
    1,
    'Hide the next word',
    'Row i looks at word j. The mask hides words to the right of i. A word you mute by hand stays hidden either way.',
    'Switch off the mask and look above the diagonal for new weights.',
  ],
  draw: [
    'fn teach(k:',
    6,
    'Teach four shapes',
    'The network already holds features from a drawing. Mark the correct class with a one. The built-in train call updates the weights of the whole network.',
    'Correct one mistake. Draw the same shape at a different size.',
  ],
  loom: [
    'warp[x + 16 * y] = value',
    7,
    'Mirror one stitch twice',
    'One write changes a cell. In mirror mode three more complete the pattern. inspect then checks for long runs of loose thread.',
    'Turn mirroring off, edit one cell and check the longest loose thread.',
  ],
  voice: [
    'for j in lo..=hi {\n            let warp',
    5,
    'Match a gesture at a different speed',
    'Compare your movement with a saved example. Advance either recording by one step, or advance both together. The smaller cost wins. Only two rows of numbers are needed for the next step.',
    'Raise the .00045 penalty for slipping out of sync. Try the same movement at half speed.',
  ],
  islet: [
    'pub fn survey(mode:',
    7,
    'Rebuild just the cut',
    'One stroke changes only part of the cliff. Coast.dirty yields the affected chunks, including neighbours that share the edited surface. mesh returns a triangle count.',
    'Cut a tunnel across a boundary and check the number of rebuilt chunks.',
  ],
  chess: [
    'fn givesMate(',
    6,
    'Try a move without changing the game',
    'Play the candidate, then test for a checked king with no legal reply. Restoring the position lets the next candidate start on the same board.',
    'Open Missed mates and check the escape squares after a different move.',
  ],
  maze: [
    'rewound = used - forkAt',
    9,
    'Rewind to a safe fork',
    'Return the playhead, room and facing to the branch. A master picked up after that frame goes back on its stand.',
    'Choose Side B. Take the gold master and immediately rewind.',
  ],
  coral: [
    'let steps = min(MAX_STEPS, budget)',
    10,
    'Colour one point by its orbit',
    'Each pixel starts with two coordinates. Square the complex number and add an offset at each step. The point at which it escapes determines the colour.',
    'Zoom into an edge, increase the step budget and compare the fine strands.',
  ],
  bulb: [
    'let eps = max(.000035, t * scale)',
    8,
    'Find a surface without a mesh',
    'fieldAt estimates the distance to the fractal. Shade a nearby point, or advance the ray by a fraction of that distance.',
    'Reduce .88 to .5 and compare frame time and edge detail.',
  ],
  parallax: [
    'let control = edges ?',
    3,
    'Keep the brush inside an edge',
    'A colour unlike the centre of the brush receives less of the depth edit. One value, alpha, controls the strength at each pixel.',
    'Paint the same outline with edge protection on and off.',
  ],
  verse: [
    'repeat count {\n        shuffle',
    6,
    'Learn to predict the next letter',
    'Pick a span of text. objective computes the error and gradients for both attention heads. update changes the weights. A separate passage stays out of training.',
    'Halve the learning rate. Compare error on the held-out text after 100 steps.',
  ],
  bridge: [
    'pub fn schedule(',
    7,
    'Choose when blue leaves',
    'Only a paired plan accepts a departure. Zero sends both trains together. A value of −1 leaves the signal in your hands.',
    'Choose Twin and compare two departures on the same bridge.',
  ],
}

export function highlightFor(id, source, strict = true) {
  const entry = selections[id]
  if (!entry) throw Error('Missing source focus for ' + id)
  const [marker, count, title, explanation, experiment] = entry
  const at = source.indexOf(marker)
  if (at < 0 || at !== source.lastIndexOf(marker)) {
    if (!strict) return null
    throw Error('Ambiguous source excerpt in ' + id)
  }
  const before = source.slice(0, at)
  const start = before.split('\n').length - 1
  const lines = source.split('\n').slice(start, start + count)
  const indent = Math.min(...lines.filter(s => s.trim()).map(s => s.length - s.trimStart().length))
  const excerpt = lines.map(s => s.slice(indent)).join('\n')
  const fn = excerpt.startsWith('test ')
    ? undefined
    : [...source.slice(0, at + marker.length).matchAll(/^(?:pub )?(?:kernel )?fn (\w+)\(/gm)].at(
        -1,
      )?.[1]
  if (lines.length !== count || !excerpt.trim() || count > 12)
    throw Error('Invalid source focus for ' + id)
  return { start, count, title, explanation, experiment, excerpt, fn }
}

// A case page links to the authoring file, so its line numbers must be
// local to that file even when the game joins several units for display.
export function focusFile(id, paths, read) {
  const matches = []
  for (const path of paths) {
    const focus = highlightFor(id, read(path), false)
    if (focus) matches.push({ path, focus })
  }
  if (matches.length !== 1) throw Error('Expected one source file for ' + id)
  return matches[0]
}
