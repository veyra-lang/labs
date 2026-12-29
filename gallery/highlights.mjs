// An excerpt is located in the shipped program during the build. The dialog,
// offline project and case study all show the same lines as the .vey download.
const selections = {
  play: [
    'Pilot.input[0] = error',
    10,
    'Fly with a smaller model',
    'Four numbers describe the approach to a gate. The same network controls both axes. predict8 reads weights packed into bytes.',
    'Compare both pilots on the same course.',
  ],
  islands: [
    'Land.fill(x - 7, 35, z - 2',
    4,
    'Build a station in four moves',
    'Clear the space, lay a brick base, draw a strip and place the beacon. A world supports a whole volume, a line and a single block in the same coordinate system.',
    'Replace Land.brick with Land.basalt to rebuild every station on dark rock.',
  ],
  rail: [
    'if elapsed < ticket[j].ready',
    9,
    'Catch a connecting train',
    'Every passenger has an arrival time. The ticket and train fields link each passenger to a train and update both counts as they board.',
    'Add two seconds to ticket[j].ready. How many passengers miss the connection?',
  ],
  echo: [
    'for j in 0..take {',
    5,
    'Play beside your past self',
    'Each take stores one path. One shared frame number puts every previous version of the player back in the right place.',
    'Offset one double by 12 pixels on the x axis and check if it can still reach the switch.',
  ],
  runes: [
    'for j in 0..3 {\n            Spell.target',
    4,
    'Teach the spellbook a gesture',
    'The stroke coordinates are already in the network. The matching rune gets a target of one, the other two get zero. One call to train updates the weights and returns the loss.',
    'Halve the first argument of train and compare the loss on the same stroke.',
  ],
  deep: [
    'if held >= .68',
    9,
    'Hold the flash too long',
    'At 0.68 seconds the flash scares the whole school. One each loop turns off the glow on every animal.',
    'Raise the threshold to .9 and try the same exposure.',
  ],
  silk: [
    'let radial = max(0.0, a * vx + b * vy)',
    5,
    'Keep the swing moving',
    'A taut thread pulls the runner back to the circle. Remove only the outward velocity and the runner keeps moving along the arc.',
    'Set radial to 0.0 and watch how the next release changes.',
  ],
  glass: [
    'let edge = 4 * k + dir',
    8,
    'Stop a beam from looping forever',
    'Three bits remember the colours that have crossed this edge. Only new colours join the queue, so the same beam cannot bounce forever.',
    'Make a loop, then inject a second colour and follow the new light.',
  ],
  frost: [
    'pub fn upgrade()',
    9,
    'Upgrade a post only if you can pay',
    'The guard checks level, coins and game phase before the first write. A rejected purchase leaves both the post and the wallet unchanged.',
    'Try to upgrade with one coin too few. Check the balance afterwards.',
  ],
  cards: [
    'if intent == 0 {\n        return min(hp',
    7,
    'Preview the next attack',
    'Read the active law, armour and attack power. The preview caps damage at the remaining health and leaves the match untouched.',
    'Increase the attack bonus from 3 to 5. Which card would you keep now?',
  ],
  radio: [
    'for i in 0..3 {\n            let df = (x + 400.0 - station[i].khz)',
    4,
    'Find a signal in the noise',
    'Each station adds a peak around its frequency. As the dial moves away from the centre, the station contributes less to the reading.',
    'Change 4.2 to 2.1 to make the station harder to tune.',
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
    'var total = 0.0f64\n    for i in 0..n {\n        let move',
    8,
    'Explore every legal reply',
    'For every legal move, push changes the board, recursion counts continuations and pop restores the position. The whole search reuses one board.',
    'From the opening position perft(2) counts 400 paths. Try perft(3) for 8,902.',
  ],
  maze: [
    'let turn = (shape >>',
    4,
    'Fold a different floor at every scale',
    'The fold function splits each floor into quarters and calls itself on each one. The tape count rotates selected rooms on the next level.',
    'Replace twist with 0 in the last line. Compare the map before and after finding a tape.',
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
    'for i in 0..beams {\n        let rope',
    7,
    'Build a bridge that can break',
    'A rope can pull. A bar can also push. Give each joint a strain limit and it will survive a short jolt but break under sustained load.',
    'Lower the delay from three steps to one and run the same train.',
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
