// Explanations use the inputs from tools/lib/demo-work.mjs. The returned
// number is a correctness check, never the elapsed time.
const tests = {
  bridge: [
    'Can this paper bridge carry the train?',
    'Join the three deck supports to the same point above the river. Send the loaded train across. Stop as soon as the engine reaches the far bank.',
    'The train made it across in {n} simulation steps. The time below covers construction and the full crossing.',
  ],
  chess: [
    'How many ways can a game start?',
    'From the opening board, enumerate one white move, one black reply and the next white move. Discard lines that put the moving side in check.',
    'The game found {n} legal three-move sequences.',
  ],
  maze: [
    'Can you escape the moving floor?',
    'Generate floor 1987. Follow one suggested turn at a time through all three corridor changes, then return to the lift.',
    'The guided trip took {n} steps.',
  ],
  islet: [
    'How many triangles make the coast?',
    'Keep the rock density unchanged and rebuild all 108 chunks at full resolution. This deliberately does more work than a single brush stroke.',
    'The mesh contained {n} triangles.',
  ],
  verse: [
    'How well does the model predict unseen characters?',
    'Train for twelve updates, then calculate mean next-character loss on a separate suffix. Lower loss means the model gave the correct characters more probability.',
    'On this fixed input the model lost {n} nats per character. This is a correctness check, separate from the elapsed time.',
  ],
  parallax: [
    'How much of a new view was hidden?',
    'Generate a still life with known depth and move the camera sideways. Project a 256 × 144 depth grid onto a 320 × 180 image.',
    'The background layer filled {n} pixels that the foreground mesh no longer covered.',
  ],
  coral: [
    'How much red is in this crop?',
    'Sample a 128 × 80 patch of the Mandelbrot set in double precision. Add the red channel across all 10,240 pixels to check the render.',
    'The red values added up to {n}. This sum checks the image. The time below measures the calculation.',
  ],
  bulb: [
    'How long does a small ray march take?',
    'Cast 3,072 rays at a power-eight Mandelbulb. Shade the hits with soft shadows and add the red values to check the result.',
    'The red values added up to {n} across a 64 × 48 image.',
  ],
  voice: [
    'Can it match a new motion?',
    'Train three trajectory classes with two synthetic examples each. Match a seventh path with a different scale and speed.',
    'It selected class {n} of three. Camera capture and video decoding are outside the timer.',
  ],
  play: [
    'How far did the pilot fly?',
    'Start the same race and advance the pilot and ship through 240 simulation steps.',
    'The ship travelled {n} course units.',
  ],
  islands: [
    'How much geometry did the island need?',
    'Start Expedition in world 902. Rebuild all the surfaces in its 2,048,000 cells, even the regions a normal edit would skip.',
    'The renderer received {n} rectangles. Faces touching another solid block are hidden.',
  ],
  rail: [
    'Where is the first train?',
    'Start the opening timetable and run the tracks and signals for ten simulated seconds.',
    'The first train reached position {n} along its track.',
  ],
  echo: [
    'Can three past selves replay together?',
    'Record three routes of 200 steps each. Keep each double standing at its last position for the remaining 520 steps so the three recordings have the same length.',
    'All {n} routes are ready to replay on the next attempt.',
  ],
  runes: [
    'Can the book learn the three gestures?',
    'Reset the model and run 1,560 training updates. Read its final training error.',
    'The training loss was {n}. A lower loss means a closer fit to the practice strokes. New handwriting needs a separate test.',
  ],
  deep: [
    'How quickly does the camera adapt?',
    'Follow nine jellyfish for two simulated seconds. Switch off the lamp just before the halfway mark.',
    'The camera reached {n} on its 0–1 night vision scale.',
  ],
  silk: [
    'How far does the first swing travel?',
    'Attach the scarf to the first anchor and advance the character through 120 steps.',
    'The runner reached horizontal position {n} in the level.',
  ],
  glass: [
    'How many rays does the chamber trace?',
    'Load the seventh chamber and try rotating each of its 49 tiles once.',
    'The final lighting calculation queued {n} light rays.',
  ],
  frost: [
    'How many raiders did two towers stop?',
    'Place the same two towers and advance the first wave through 600 simulation steps.',
    'The towers stopped {n} raiders.',
  ],
  cards: [
    'How much health did the opponent keep?',
    'Deal the first hand. Try each card in slot order and finish the turn. Repeat for three turns.',
    'The opponent ended with {n} health points.',
  ],
  radio: [
    'Can the receiver lock onto three stations?',
    'Set the receiver to each known broadcast frequency and let it settle for 48 steps. This test supplies the frequencies in advance.',
    'The receiver recorded {n} bearings for the map.',
  ],
  link: [
    'Did any messages go missing?',
    'Encode and decode 512 messages in the same process, then match the replies to their request numbers. This test never opens a socket.',
    'The receiver accepted {n} of 512 replies.',
  ],
  wind: [
    'What changed in the wind tunnel?',
    'Set up the channel, move the fluid forward five steps and update the tracer paths. Read one fixed cell to check the calculation.',
    'The sampled fluid density was {n}. A density of 1 is the resting reference.',
  ],
  loop: [
    'How far do the start times have to move?',
    'Check 64 ticks in Double write and schedule 11 packets in queue order. Add the absolute shifts of their start times.',
    'The smallest legal repair shifts the starts by {n} ticks in total.',
  ],
  rows: [
    'How many records passed both filters?',
    'Start with 1,048,576 records. Keep horizontal bins 7–44 and vertical bins 17–58, then count the records that satisfy both ranges.',
    'Both builds selected {n} records.',
  ],
  ink: [
    'How much work reaches the pen?',
    'Take the same generated 600 × 600 image and turn its dark regions into groups of parallel lines.',
    'The plotter received {n} line segments.',
  ],
  orbit: [
    'Did both simulations move the same stars?',
    'Restart 131,072 stars from one seed. Move them forward five steps and inspect star 1,212.',
    'Its horizontal coordinate was {n}. The test also checks the position buffers for all the other stars.',
  ],
  routes: [
    'Can a dispatcher change a route already in progress?',
    'Let both couriers travel for 12 minutes. Close the centre bridge and then the north bridge. Each new schedule starts at the current positions and preserves completed deliveries.',
    'The resulting schedule completes {n} of 9 stops on time.',
  ],
  sound: [
    'How much power reaches the centre of the filter?',
    'Compute the response of three notches across 341 bins. Sample each one-hertz bin at four frequencies and average their power.',
    'The model predicts a reduction of {n} dB in the bin centred at 60 Hz. A recording can give a different result.',
  ],
  stack: [
    'Did eight exposures reconstruct the reference?',
    'Shift and add noise to eight copies of a known 720 × 405 image. Align and average them, then compare the result with the original.',
    'The root mean square colour error was {n} on a 0–255 scale. Smaller values mean a closer match.',
  ],
  attention: [
    'What colour reaches the final token?',
    'Mix eight input colours using attention. Each position sees only itself and the tokens to its left. Read the blue component of the eighth output.',
    'The final blue channel was {n} on a scale of 0–255.',
  ],
  draw: [
    'Which shape did the model see?',
    'Train the small classifier for 2,800 updates and submit one new diamond stroke.',
    'The predicted class was {n}. This example uses 2 for a diamond. One prediction cannot establish accuracy.',
  ],
  loom: [
    'How long is the longest loose thread?',
    'Start from the diamond repeat and apply one edit across both axes. Scan rows and columns for unbroken runs.',
    'The longest thread passes over {n} crossings before it binds again.',
  ],
}
const formatValue = v =>
  Number.isInteger(v)
    ? v.toLocaleString('en-US')
    : Number(v.toPrecision(5)).toLocaleString('en-US', { maximumFractionDigits: 8 })
export function describeTrial(id, s) {
  const [title, task, outcome] = tests[id] ?? [
    'What did the program calculate?',
    s.work + '.',
    'The calculation returned {n} ' + s.unit + '.',
  ]
  const seconds = s.optimized / 1e6
  const gap = Math.abs(s.optimized - s.scalar) / Math.max(s.optimized, s.scalar)
  const isLower = s.optimized < s.scalar
  const sameDirection = s.samples.filter((value, i) =>
    isLower ? value < s.scalarSamples[i] : value > s.scalarSamples[i],
  ).length
  const close = gap < 0.05 || sameDirection < Math.ceil(0.75 * s.samples.length)
  const label = close
    ? 'No clear speed difference'
    : isLower
      ? 'Less time with optimisations'
      : 'More time with optimisations'
  const difference = Math.abs(100 * (s.optimized / s.scalar - 1))
  const short =
    difference < 0.05 ? 'under 0.05%' : difference.toFixed(difference < 10 ? 1 : 0) + '%'
  const reading = close
    ? 'The two times differ by ' +
      short +
      '. This run does not show a reliable benefit from enabling the compiler optimisations for this task.'
    : 'Turning on the optimisations took ' +
      short +
      (isLower ? ' less' : ' more') +
      ' time for this task. The difference went in the same direction in ' +
      sameDirection +
      ' of ' +
      s.samples.length +
      ' rounds.'
  return {
    title,
    task,
    outcome: outcome.replace('{n}', formatValue(s.value)),
    label,
    reading,
    sameDirection,
    close,
    seconds,
  }
}
export function timeLabel(us) {
  return us >= 1000
    ? (us / 1000).toFixed(2) + ' ms'
    : us >= 1
      ? us.toFixed(2) + ' µs'
      : (us * 1000).toFixed(1) + ' ns'
}
