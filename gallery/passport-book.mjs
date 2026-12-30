// What the passport knows about each game: a name, a colour, a small drawing,
// the extra modes it offers and the tasks and stamps it can report.
// A daily or a rush entry means the game opens that mode from its address.
const campaign = '?campaign=1'
export const games = {
  rail: {
    name: 'Last Train Home',
    url: 'd/rail/',
    tone: '#ffe980',
    line: 'Turn the switches in time.',
    campaign,
    daily: 'Daily express',
    rush: 'Night express',
    glyph:
      'M7 3h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2ZM5 10h14M9 13.500h.01M15 13.500h.01M8 17l-3 4M16 17l3 4',
  },
  echo: {
    name: 'Second Take',
    url: 'd/echo/',
    tone: '#ffc959',
    line: 'Rob a bank with your past selves.',
    campaign,
    daily: 'Daily rushes',
    rush: 'Night shoot',
    glyph:
      'M4 8h16v12H4zM4 8l2.500-4 4 .5L8 8M10.500 4.500 15 5l-2.500 3M15 5l5 .5V8M10 12l4.500 2-4.500 2.500z',
  },
  glass: {
    name: 'Prism Abbey',
    url: 'd/glass/',
    tone: '#ffc771',
    line: 'Bend light into every window.',
    campaign,
    daily: 'Daily window',
    rush: 'Vespers',
    glyph: 'M12 3 21 19H3ZM1 13l7-1.500M16 12l7-2M16.500 14l6.500 1M15.500 10.500 22 6',
  },
  bridge: {
    name: 'Paper Bridge',
    url: 'd/bridge/',
    tone: '#ffb35f',
    line: 'Fold paper until a train can cross.',
    campaign,
    daily: 'Daily line',
    rush: 'Mail run',
    glyph: 'M2 9h20M2 9v10M22 9v10M5 9c1 6 3 8 7 8s6-2 7-8M12 9v8M8.500 9v6.500M15.500 9v6.500',
  },
  islands: {
    name: 'Skyloam',
    url: 'd/islands/',
    tone: '#9fdc8a',
    line: 'Bend the wind and ride it.',
    glyph: 'M4 11h16l-3 6-5 4-5-4ZM8 11V7l4-3 4 3v4M12 11V8',
  },
  play: {
    name: 'Skyline Rush',
    url: 'play/',
    tone: '#75f9ee',
    line: 'Fly 24 gates over an alien sea.',
    glyph: 'M2 13 12 4l10 9-7-1.500L12 20l-3-8.500Z',
    daily: 'Daily flight',
    rush: 'Endless sky',
  },
  arcade: {
    name: 'Fizz Riot',
    url: 'arcade/',
    tone: '#ffdf4a',
    line: 'Pop the other team.',
    glyph: 'M9 2h6v4l2 3v12H7V9l2-3ZM7 12h10M7 17h10M10 6h4',
  },
  powder: {
    name: 'Last Light',
    url: 'powder/',
    tone: '#ff9a62',
    line: 'Carve down before the sun sets.',
    glyph: 'M2 19 9 7l4 6 3-4 6 10M4 21.500c4 1 12 1 16-1M17 4a2 2 0 1 0 .01 0',
  },
  chess: {
    name: 'Chess',
    url: 'd/chess/',
    tone: '#ffd085',
    line: 'Find the mate.',
    campaign,
    daily: 'Daily ten',
    rush: 'Mate rush',
    glyph: 'M8 21h9M9 18h7l-1-5c2-6-2-9-6-9l.5 2.500L6 10l1 2.500 3-.5c0 2-1.500 3-1 6',
  },
  frost: {
    name: 'Winter Post',
    url: 'd/frost/',
    tone: '#9fd4ff',
    line: 'Guard the winter mail.',
    campaign,
    daily: 'Daily post',
    rush: 'Long winter',
    glyph:
      'M12 2v20M3.500 7l17 10M20.500 7l-17 10M9.500 3.500 12 6l2.500-2.500M9.500 20.500 12 18l2.500 2.500',
  },
  maze: {
    name: 'Backstage',
    url: 'd/maze/',
    tone: '#fff1a7',
    line: 'Find three tapes and the lift.',
    campaign,
    daily: 'Daily floors',
    rush: 'Night shift',
    glyph: 'M3 3h18v18H3zM8 3v9h5M13 8v8H8M17 8v13M17 12h4',
  },
  deep: {
    name: 'Below the Blue',
    url: 'd/deep/',
    tone: '#77ffed',
    line: 'Photograph what glows.',
    campaign,
    daily: 'Daily roll',
    rush: 'Night descent',
    glyph:
      'M4 11a8 7 0 0 1 16 0c-2 1.500-3-.5-4 0s-3 1-4 0-3-.5-4 0-2 1.500-4 0ZM8 13c-1 3 1 4 0 8M12 13c1 3-1 5 0 8M16 13c-1 3 1 4 0 8',
  },
  silk: {
    name: 'Red Thread',
    url: 'd/silk/',
    tone: '#ff7a5e',
    line: 'Swing across a painted valley.',
    campaign,
    daily: 'Daily road',
    rush: 'Long road',
    glyph: 'M4 4h7M7 4c0 8 3 13 11 13M18 17a2 2 0 1 0 .01 0M15 20l-3 2M20 21l1 1',
  },
  runes: {
    name: 'Runeweaver',
    url: 'd/runes/',
    tone: '#f6cc80',
    line: 'Draw a rune in one stroke.',
    campaign,
    daily: 'Daily night',
    rush: 'Spirit night',
    glyph: 'M12 2 20 12 12 22 4 12ZM8.500 14.500 12 8l3.500 6.500',
  },
  cards: {
    name: 'Borrowed Crown',
    url: 'd/cards/',
    tone: '#f3ce89',
    line: 'Pass a law that binds the king.',
    campaign,
    daily: 'Daily court',
    rush: 'Long reign',
    glyph: 'M3 18h18M4 18 3 7l5 4 4-7 4 7 5-4-1 11M9 14.500h6',
  },
  radio: {
    name: 'Dead Air',
    url: 'd/radio/',
    tone: '#ffb748',
    line: 'Find a lost ship by its signal.',
    campaign,
    glyph: 'M4 9h16v11H4zM6 9l10-6M8 14.500a2 2 0 1 0 .01 0M14 13h3M14 16h3',
  },
  loop: {
    name: 'Pocket Circuit',
    url: 'd/loop/',
    tone: '#81f3bd',
    line: 'Two queues share one wire.',
    daily: 'Daily circuit',
    rush: 'Live wire',
    glyph: 'M7 7h10v10H7zM10 7V3M14 7V3M10 21v-4M14 21v-4M7 10H3M7 14H3M21 10h-4M21 14h-4',
  },
  sound: {
    name: 'Deep Frequency',
    url: 'd/sound/',
    tone: '#8fe9ff',
    line: 'Follow a whale song.',
    daily: 'Daily dive',
    rush: 'Song watch',
    glyph: 'M3 13c3 0 3-6 5-6s2 11 4 11 2-14 4-14 2 9 5 9',
  },
}

// group 0 asks for a finished run, 1 for a level and 2 for one good moment.
const run = (game, text, rule) => ({ id: game + '-run', group: 0, game, text, ...rule })
const clear = (game, text, rule = {}) => ({
  id: game + '-level',
  group: 1,
  game,
  text,
  event: 'won',
  to: games[game].campaign ?? '',
  ...rule,
})
const moment = (game, id, text, rule = {}) => ({
  id: game + '-' + id,
  group: 2,
  game,
  text,
  event: 'feat',
  ...rule,
  ...(rule.event ? {} : { feat: id }),
})
const daily = { event: 'medal', mode: 'daily', medal: 1, to: '?daily=1' }

export const tasks = [
  run('glass', 'Earn a medal in the daily window', daily),
  run('rail', 'Finish a shift', { event: 'won' }),
  run('silk', 'Reach the far ledge', { event: 'won' }),
  run('maze', 'Bring the tapes back to the lift', { event: 'won' }),
  run('arcade', 'Win a match', { event: 'won' }),
  run('powder', 'Finish a slope before dark', { event: 'won' }),
  run('play', 'Reach the finish with a shield left', { event: 'won' }),
  clear('echo', 'Clear a campaign job'),
  clear('bridge', 'Get a train across'),
  clear('chess', 'Solve a case or beat the computer'),
  clear('deep', 'Clear a dive'),
  clear('runes', 'Win a duel'),
  clear('cards', 'Win a hearing'),
  clear('radio', 'Find a ship'),
  clear('frost', 'Keep a route safe'),
  moment('glass', 'shortest', 'Find two shortest solutions', { times: 2, to: '?rush=1' }),
  moment('powder', 'arches', 'Pass every arch on a slope'),
  moment('rail', 'latehour', 'Reach hour 5 on the Night express', { to: '?rush=1' }),
  moment('rail', 'three', 'Earn three stars on a shift', { event: 'won', stars: 3, to: campaign }),
  moment('echo', 'three', 'Earn three stars on a job', { event: 'won', stars: 3, to: campaign }),
  moment('bridge', 'three', 'Earn three stars on a site', { event: 'won', stars: 3, to: campaign }),
  moment('frost', 'tenwaves', 'Hold ten waves of the Long winter', { to: '?rush=1' }),
  moment('chess', 'eight', 'Solve eight in a row in Mate rush', { to: '?rush=1' }),
  moment('maze', 'thirdfloor', 'Clear floor 3 of the Night shift', { to: '?rush=1' }),
  moment('bridge', 'sixrivers', 'Cross six rivers on one Mail run', { to: '?rush=1' }),
  moment('echo', 'fourscenes', 'Print four scenes on one Night shoot', { to: '?rush=1' }),
  moment('cards', 'fiverulers', 'Dethrone five rulers in one Long reign', { to: '?rush=1' }),
  moment('play', 'thirdleg', 'Reach leg 3 of the Endless sky', { to: '?rush=1' }),
  moment('loop', 'fiveshifts', 'Hold the Live wire for five shifts', { to: '?rush=1' }),
  moment('loop', 'twelvelinks', 'Link 12 packets in a row on the Live wire', { to: '?rush=1' }),
  moment('sound', 'fourwaters', 'Hear four waters on one Song watch', { to: '?rush=1' }),
  moment('sound', 'fivesongs', 'Record five good songs in a row on a dive', { to: '?rush=1' }),
  moment('deep', 'abyss', 'Fill eighteen orders in the Night descent', { to: '?rush=1' }),
  moment('deep', 'watcher', 'Photograph the Watcher', { to: '?rush=1' }),
  moment('runes', 'sixwaves', 'Hold six waves of the Spirit night', { to: '?rush=1' }),
  moment('runes', 'king', 'Send the Drowned King home', { to: '?rush=1' }),
  moment('runes', 'pair', 'Win two duels', { event: 'won', times: 2 }),
  moment('silk', 'chain', 'Make 12 releases on cue in a row', { to: '?rush=1' }),
]

// facts holds the whole page after the event. count shows how far a stamp is.
const general = (id, name, text, glyph, count) => ({
  id,
  name,
  text,
  glyph,
  count,
  when: f => {
    const [n, all] = count(f)
    return n >= all
  },
})
const signature = (game, id, name, text, when, count) => ({
  id: game + '-' + id,
  name,
  text,
  game,
  when,
  count,
})
const cup =
  'M7 3h10v5a5 5 0 0 1-10 0ZM7 5H3c0 4 2 5 4 5M17 5h4c0 4-2 5-4 5M12 13v4M8 21h8M9 21c0-3 1-4 3-4s3 1 3 4'
const star =
  'm12 3 2.700 5.800 6.300.7-4.700 4.300 1.300 6.200L12 16.900 6.400 20l1.300-6.200L3 9.500l6.300-.7Z'
const door = 'M5 21V4l9-2v20ZM14 5h5v16M10.500 12h.01'
const flame =
  'M12 2.500c.6 3.400 5.600 5.300 5.600 10.600A5.700 5.700 0 0 1 12 19a5.700 5.700 0 0 1-5.600-5.900c0-2.400 1.300-3.700 2.200-5 .5 1.600 1.400 2.400 2.200 2.600C10.300 8.200 10.200 5.200 12 2.500Z'
const check = 'M4 4h16v16H4zM8 12l3 3 5.500-6'
const three = (game, name, text) =>
  signature(
    game,
    'stars',
    name,
    text,
    f => Object.values(f.page.stars[game] ?? {}).filter(n => n === 3).length >= 5,
    f => [Object.values(f.page.stars[game] ?? {}).filter(n => n === 3).length, 5],
  )

export const badges = [
  general('first', 'First stamp', 'Win any game.', door, f => [f.won, 1]),
  general('three', 'Getting around', 'Play three games.', door, f => [f.played, 3]),
  general('eight', 'Half the town', 'Play eight games.', door, f => [f.played, 8]),
  general('every', 'Every door', 'Play every game.', door, f => [f.played, f.all]),
  general('days3', 'Three days', 'Play three days in a row.', flame, f => [f.page.streak.best, 3]),
  general('days7', 'Whole week', 'Play seven days in a row.', flame, f => [f.page.streak.best, 7]),
  general('days30', 'Whole month', 'Play thirty days in a row.', flame, f => [
    f.page.streak.best,
    30,
  ]),
  general('sweep', 'Clean sweep', 'Finish all three tasks in a day.', check, f => [
    f.page.sweeps,
    1,
  ]),
  general('sweeps', 'Dependable', 'Finish all three tasks on seven days.', check, f => [
    f.page.sweeps,
    7,
  ]),
  general('level5', 'Known face', 'Reach level 5.', star, f => [f.level, 5]),
  general('level10', 'Frequent traveller', 'Reach level 10.', star, f => [f.level, 10]),
  general('level20', 'Old hand', 'Reach level 20.', star, f => [f.level, 20]),
  general('stars30', 'Star chart', 'Collect 30 stars.', star, f => [f.stars, 30]),
  general('stars150', 'Full sky', 'Collect 150 stars.', star, f => [f.stars, 150]),
  general('gold', 'Gold today', 'Earn a daily gold.', cup, f => [f.page.gold, 1]),
  general('gold10', 'Gold standard', 'Earn ten daily golds.', cup, f => [f.page.gold, 10]),
  signature(
    'glass',
    'vespers',
    'Night office',
    'Light 11 windows in one Vespers.',
    f => (f.page.best.glass?.rush ?? 0) >= 11,
    f => [f.page.best.glass?.rush ?? 0, 11],
  ),
  three('rail', 'On the minute', 'Earn three stars on five shifts.'),
  three('echo', 'Perfect alibi', 'Earn three stars on five jobs.'),
  three('bridge', 'Master folder', 'Earn three stars on five sites.'),
  three('chess', 'Sharp eye', 'Earn three stars on five cases.'),
  three('frost', 'Warm hands', 'Earn three stars on five routes.'),
  three('maze', 'Stagehand', 'Earn three stars on five floors.'),
  three('deep', 'Steady lamp', 'Earn three stars on five dives.'),
  three('silk', 'Light feet', 'Earn three stars on five climbs.'),
  three('runes', 'One stroke', 'Earn three stars on five storms.'),
  three('cards', 'Silver tongue', 'Earn three stars on five writs.'),
  three('radio', 'Night watch', 'Earn three stars on five watches.'),
  three('islands', 'Full bloom', 'Earn three stars on five gardens.'),
  three('arcade', 'House special', 'Earn three stars on five orders.'),
  three('powder', 'Express post', 'Earn three stars on five trails.'),
  three('play', 'Air mail', 'Earn three stars on five deliveries.'),
]
