// Every published game has one address: https://veyra-lang.github.io/veyra/games/<name>/.
// `from` is the folder that the build writes, `site` the repository that builds it. The old
// address stays as a redirect. `campaign` opens the campaign when the address has no options.
export const home = 'https://veyra-lang.github.io/veyra/games/'
const at = (name, title, line, from, options = {}) => ({
  name,
  title,
  line,
  from,
  site: 'veyra',
  campaign: false,
  ...options,
})
const engine = { site: 'engine' }
const campaign = { campaign: true }
export const games = [
  at('mimo', 'Mimo & the Moonwheel', 'Ride a wheel of cheese across 50 islands.', 'wheel', engine),
  at('rover-rally', 'Rover Rally', 'Race six-wheel delivery robots.', 'rover'),
  at('fizz-riot', 'Fizz Riot', 'Pop the other team with soda.', 'arcade'),
  at('skyloam', 'Skyloam', 'Bend the wind and ride it.', 'd/islands', campaign),
  at('last-light', 'Last Light', 'Carve down before the sun sets.', 'powder'),
  at('kite-post', 'Kite Post', 'Fly 50 letters from roof to roof.', 'character', {
    ...engine,
    ...campaign,
  }),
  at('skyline-rush', 'Skyline Rush', 'Fly a jet through 24 gates over the sea.', 'play', {
    ...campaign,
    // Older links without options led to the free flight with the autopilot.
    bare: '?campaign=0',
  }),
  at('winter-post', 'Winter Post', 'Guard the winter mail.', 'd/frost', campaign),
  at('chess', 'Chess', 'Find the mate.', 'd/chess', campaign),
  at('backstage', 'Backstage', 'Find three tapes and the lift.', 'd/maze', campaign),
  at('second-take', 'Second Take', 'Rob a bank with your past selves.', 'd/echo', campaign),
  at('paper-bridge', 'Paper Bridge', 'Fold paper until a train can cross.', 'd/bridge', campaign),
  at('last-train-home', 'Last Train Home', 'Turn the switches in time.', 'd/rail', campaign),
  at('runeweaver', 'Runeweaver', 'Draw a rune in one stroke.', 'd/runes', campaign),
  at('below-the-blue', 'Below the Blue', 'Photograph what glows.', 'd/deep', campaign),
  at('red-thread', 'Red Thread', 'Swing across a painted valley.', 'd/silk', campaign),
  at('prism-abbey', 'Prism Abbey', 'Bend light into every window.', 'd/glass', campaign),
  at('borrowed-crown', 'Borrowed Crown', 'Pass a law that binds the king.', 'd/cards', campaign),
  at('dead-air', 'Dead Air', 'Find a lost ship by its signal.', 'd/radio', campaign),
]
