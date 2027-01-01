import { moduleOf, tune } from './modules.mjs'
// Everything the garage sells that changes how a rover drives: lines, levels,
// effects and prices. No browser code here: the game, the tests, the models
// and a server can all read it.
//
// A build is plain data: { tire: 'mud', turbine: 2, motor: 1, ... }. Zero means
// that the rover does not have the part. `spec` turns a build into the numbers
// of the simulation, `outfit` writes them into a race. The simulation in
// rally.wasm reads ten numbers per rover and a grip and a drag for each of the
// nine kinds of road, and it takes any value for them. The turbo lives in
// race.mjs, so its numbers are ours. No turbine means no turbo at all.
//
// Prices follow what a part gives. A test driver measures how much time each
// part saves, in thousandths of a second per lap: measure.mjs runs the same
// races on the circuits of the game before and after, and writes gains.mjs.
//
//   price = gain x RATE[level] x SCALE, rounded to 5 credits
//
// SCALE is one number for the whole shop: it makes the sum of all lines BUDGET
// credits. So the way through the garage stays as long as it is when circuits get
// longer or the simulation changes, and only the prices between parts move.
//
// So parts of the same level cost the same for the same gain, and each level
// asks for much more than the level before. Half of the gain in this
// sum is the mean of the line, so that prices rise evenly from step to step.
//
// A driver starts with 60 credits after their first rover. The turbine
// should be in reach within two short races. Full builds use a flatter
// price curve than vehicle purchases. Other rovers keep the 50% discount.
import { GAINS } from './gains.mjs'
import { natureOf } from './kinds.mjs'

const BUDGET = 5150 // every step of every line
const RATE = [1.2, 2.2, 3.7, 5.5, 7]
const FIRST = 85
const LEAST = 20
// Tires and engines are measured where they are at home, against the set that
// every rover starts with. The right tires save whole seconds, an engine two or three
// on the circuits that suit it and much less elsewhere.
const TIRE_RATE = 0.08
const ENGINE_RATE = 0.45
/** The gains of a line for its prices: half its own, half the mean of the line. */
const even = list => {
  const mean = list.reduce((a, b) => a + b, 0) / Math.max(1, list.length)
  return list.map(g => (g + mean) / 2)
}
/** The gains of the steps of a line, as its prices use them. */
const fairly = id => {
  const steps = GAINS.steps[id]
  // The first turbine opens a whole new thing; the others are compared with each other.
  return id === 'turbine' ? [0, ...even(steps.slice(1))] : even(steps)
}

export const ROADS = ['Asphalt', 'Brick', 'Timber', 'Sand', 'Mud', 'Snow', 'Ice', 'Wet', 'Stone']

// The original garage: what a rover weighs and pulls without any part.
const STOCK = { mass: 27.1, torque: 26.9, free: 8.98, range: 93 }
// Rolling drag of the roads. Sand, mud and snow give way under a tire.
const DRAG = [0.022, 0.033, 0.039, 0.159, 0.192, 0.118, 0.016, 0.045, 0.066]

// Roads with bumps, where the springs count: brick, timber, sand, mud, stone.
const BUMPY = new Set([1, 2, 3, 4, 8])
// What a kind of rover calls each road, see natureOf in kinds.mjs.
const GROUND = ['firm', 'rough', 'rough', 'loose', 'loose', 'loose', 'ice', 'firm', 'rough']

// grip: one number per road. sink: how much of the drag of sand, mud and snow
// a tire keeps. old: the part of the original game with the same or the
// nearest behaviour, for races on a server that knows only those.
export const TIRES = [
  {
    id: 'road',
    name: 'Road',
    old: 0,
    text: 'Rolls easily on asphalt and brick. Lost on ice.',
    look: 'Low tread with three straight grooves. The tire a new rover has.',
    grip: [1.06, 0.94, 0.82, 0.53, 0.42, 0.48, 0.29, 0.72, 0.89],
    sink: 1,
    roll: 0,
    mass: 0,
  },
  {
    id: 'mud',
    name: 'Mud',
    old: 1,
    text: 'Deep lugs dig into clay and throw it out again.',
    look: 'Tall, open lugs in a V, set far apart. Brown sidewall.',
    grip: [0.91, 0.86, 0.81, 0.76, 1.08, 0.65, 0.34, 0.68, 0.94],
    sink: 0.66,
    roll: 0.019,
    mass: 0.82,
  },
  {
    id: 'rain',
    name: 'Rain',
    old: 0,
    text: 'Deep channels push the water out. Grips wet planks too.',
    look: 'Deep curved channels from the middle to the edges, blue ring.',
    grip: [0.92, 0.9, 0.89, 0.47, 0.44, 0.52, 0.32, 0.88, 0.81],
    sink: 1,
    roll: 0.004,
    mass: 0.2,
  },
  {
    id: 'studs',
    name: 'Studs',
    old: 2,
    text: 'Rows of short studs for hard snow with ice in it.',
    look: 'Medium blocks with rows of short bright metal studs.',
    grip: [0.87, 0.83, 0.77, 0.51, 0.58, 0.96, 0.78, 0.64, 0.81],
    sink: 0.85,
    roll: 0.016,
    mass: 0.59,
  },
  {
    id: 'cobble',
    name: 'Cobble',
    old: 0,
    text: 'Soft blocks wrap around brick and stone.',
    look: 'Wide soft square blocks close together, tan sidewall.',
    grip: [0.93, 1.1, 0.87, 0.55, 0.5, 0.5, 0.3, 0.76, 1.1],
    sink: 1,
    roll: 0.008,
    mass: 0.35,
  },
  {
    id: 'terrain',
    name: 'All-terrain',
    old: 1,
    text: 'Never the best, never lost. For circuits that mix everything.',
    look: 'Chunky blocks that also climb over the shoulder, white letters.',
    grip: [0.97, 0.92, 0.85, 0.71, 0.7, 0.7, 0.44, 0.78, 0.95],
    sink: 0.84,
    roll: 0.01,
    mass: 0.6,
  },
  {
    id: 'tracks',
    name: 'Tracks',
    old: 3,
    text: 'Float over everything soft. Heavy, and slow on a hard road.',
    look: 'Rubber belts around the three wheels of each side.',
    grip: [0.85, 0.8, 0.77, 0.95, 0.94, 0.88, 0.47, 0.68, 0.92],
    sink: 0.5,
    roll: 0.034,
    mass: 2.6,
    free: 0.96,
    tread: 3,
  },
  {
    id: 'winter',
    name: 'Winter',
    old: 2,
    text: 'Steel pins in soft, finely cut blocks: for snow, slush and a wet road.',
    look: 'Small blocks full of fine cuts, steel pins stand out of them.',
    grip: [0.95, 0.91, 0.84, 0.5, 0.55, 0.9, 0.58, 0.84, 0.86],
    sink: 0.88,
    roll: 0.007,
    mass: 0.3,
  },
  {
    id: 'slick',
    name: 'Slick',
    old: 0,
    text: 'Bare soft rubber. Nothing holds dry asphalt better, or water worse.',
    look: 'Perfectly smooth and a little wider, yellow ring on the side.',
    grip: [1.42, 1.06, 1.0, 0.42, 0.32, 0.36, 0.22, 0.62, 1.0],
    sink: 1.1,
    roll: -0.003,
    mass: -0.2,
  },
  {
    id: 'balloon',
    name: 'Balloon',
    old: 3,
    text: 'Low pressure and a wide belly. Swallows bumps and does not sink.',
    look: 'Fat and round, bulges out at the sides, almost no tread.',
    grip: [0.84, 0.85, 0.87, 0.87, 0.8, 0.83, 0.4, 0.66, 0.96],
    sink: 0.5,
    roll: 0.018,
    mass: 1.4,
    free: 0.97,
  },
  {
    id: 'paddle',
    name: 'Paddle',
    old: 3,
    text: 'Scoops shovel sand backwards. A bumpy ride anywhere else.',
    look: 'Nine tall scoops across a smooth tire.',
    grip: [0.74, 0.71, 0.72, 1.08, 0.78, 0.74, 0.31, 0.55, 0.77],
    sink: 0.55,
    roll: 0.026,
    mass: 1.1,
  },
  {
    id: 'spikes',
    name: 'Ice spikes',
    old: 2,
    text: 'Long steel spikes bite glare ice. They skate on a hard road.',
    look: 'Thin tire with long steel spikes all around.',
    grip: [0.68, 0.66, 0.79, 0.52, 0.62, 0.88, 1.05, 0.52, 0.62],
    sink: 0.85,
    roll: 0.024,
    mass: 0.9,
  },
]

// A kind of rover on belts wears the same rubber as pads on its belts: the same
// numbers, but it has no tires, and it has tracks already.
export const BELTS = {
  road: ['Road pads', 'Flat rubber pads. They roll easily on asphalt and brick. Lost on ice.'],
  mud: ['Mud bars', 'Tall bars dig into clay and throw it out again.'],
  rain: ['Rain pads', 'Deep channels push the water out. Grips wet planks too.'],
  studs: ['Studded pads', 'Rows of short studs for hard snow with ice in it.'],
  cobble: ['Soft pads', 'Soft pads wrap around brick and stone.'],
  terrain: ['All-terrain pads', 'Never the best, never lost. For circuits that mix everything.'],
  tracks: ['Wide belts', 'Float over everything soft. Heavy, and slow on a hard road.'],
  winter: ['Winter pads', 'Steel pins in finely cut pads: for snow, slush and a wet road.'],
  slick: ['Slick belts', 'Bare soft rubber. Nothing holds dry asphalt better, or water worse.'],
  balloon: ['Air pads', 'A cushion of air in every link. Swallows bumps and does not sink.'],
  paddle: ['Paddles', 'Tall scoops shovel sand backwards. A bumpy ride anywhere else.'],
  spikes: ['Ice spikes', 'Long steel spikes bite glare ice. They skate on a hard road.'],
}

// The engine is a choice, like the tires, and each one has three steps of its
// own. Step 0 is the engine itself. `fx` holds the numbers with that step.
// curve: how hard it pulls from a standstill and at top speed.
// tops: where each gear ends, as a part of the top speed. Electric has one.
// hold: how well the tires hold on each road with this engine. A soft pull
// keeps its grip on ice, a hard one spins the wheels.
// pipes: exhaust pipes. The sound of the motor and the smoke follow `id`.
export const ENGINES = [
  {
    id: 'electric',
    name: 'Electric',
    text: 'Quiet and light. All its pull at once, so it is easy to place on ice.',
    pipes: 0,
    curve: [1, 1],
    hold: [1, 1, 1, 1, 1, 1, 1, 1, 1],
    tops: [1],
    steps: [
      {
        name: 'Electric motor',
        text: 'The motor every rover starts with. Its battery runs low in a long race.',
        look: 'Closed body, no pipes. The rover as it is.',
        fx: { torque: 1, free: 1, range: 1 },
      },
      {
        name: 'Hot coils',
        text: 'New copper and a second battery.',
        look: 'Copper coils show through slots in both sides. A battery box on the left.',
        fx: { torque: 1.08, free: 1.012, range: 1.4, mass: 0.2 },
      },
      {
        name: 'Twin motors',
        text: 'One motor for each end.',
        look: 'A finned motor at the front and one at the back, orange cables, a battery on each side.',
        fx: { torque: 1.17, free: 1.027, range: 2, mass: 0.5 },
      },
      {
        name: 'Race motor',
        text: 'Open coils that glow, and batteries for the longest race.',
        look: 'A big open motor with glowing copper rings, stacked batteries with small lights.',
        fx: { torque: 1.28, free: 1.045, range: 3, mass: 0.9 },
      },
    ],
  },
  {
    id: 'petrol',
    name: 'Petrol',
    text: 'Loves to rev. Light and eager at speed. Needs room to get going.',
    pipes: 2,
    curve: [0.86, 1.2],
    hold: [1.01, 1.01, 1, 0.97, 0.95, 0.95, 0.94, 0.97, 1.01],
    tops: [0.3, 0.52, 0.76, 1],
    steps: [
      {
        name: 'Petrol four',
        text: 'Four small cylinders that scream.',
        look: 'A small four in line on the lid, a pipe along each side to the tail.',
        fx: { torque: 1, free: 1.06, range: 5, mass: 0.9 },
      },
      {
        name: 'Twin carburettors',
        text: 'More air, more fuel, more noise.',
        look: 'Two open brass trumpets stand on the engine.',
        fx: { torque: 1.08, free: 1.078, range: 5, mass: 0.9 },
      },
      {
        name: 'Race cam',
        text: 'It coughs at idle and flies at the top.',
        look: 'A red valve cover, four polished headers that join into one pipe on each side.',
        fx: { torque: 1.17, free: 1.1, range: 5, mass: 0.9 },
      },
      {
        name: 'Straight pipes',
        text: 'Nothing between you and the engine.',
        look: 'Four trumpets, fat open pipes that turn up at the tail and spit small flames.',
        fx: { torque: 1.27, free: 1.13, range: 5, mass: 0.9 },
      },
    ],
  },
  {
    id: 'diesel',
    name: 'Diesel',
    text: 'Pulls like a tractor uphill, in sand and in mud. Not fast on a straight.',
    pipes: 1,
    curve: [1.3, 0.85],
    hold: [1, 1, 1.03, 1.12, 1.16, 0.97, 0.94, 0.99, 1.04],
    tops: [0.4, 0.7, 1],
    steps: [
      {
        name: 'Diesel',
        text: 'Heavy, calm and strong.',
        look: 'A square cast block, one tall pipe with a flap on the right side.',
        fx: { torque: 1.17, free: 1, range: 5, mass: 1.5 },
      },
      {
        name: 'Big pump',
        text: 'More fuel, blacker smoke.',
        look: 'A big pump with six thin steel lines on the block. A thicker pipe.',
        fx: { torque: 1.28, free: 1.012, range: 5, mass: 1.6 },
      },
      {
        name: 'Turbo diesel',
        text: 'A whistle, and then the hill is gone.',
        look: 'A snail-shaped charger beside the block, a cooler in the nose.',
        fx: { torque: 1.41, free: 1.027, range: 5, mass: 1.7 },
      },
      {
        name: 'Twin stacks',
        text: 'Two chargers and two chimneys.',
        look: 'Two chargers and two tall chrome stacks behind the lid.',
        pipes: 2,
        fx: { torque: 1.56, free: 1.045, range: 5, mass: 1.8 },
      },
    ],
  },
  {
    id: 'v8',
    name: 'V8',
    text: 'Punchy on dry asphalt. Heavy, and it spins the wheels wherever grip is low.',
    pipes: 4,
    curve: [1.02, 1.16],
    hold: [1.05, 1.04, 1.02, 0.94, 0.91, 0.9, 0.87, 0.93, 1.03],
    tops: [0.42, 0.72, 1],
    steps: [
      {
        name: 'V8',
        text: 'Eight cylinders, one deep voice.',
        look: 'A big V8 through the lid, a round air filter, two short pipes on each side.',
        fx: { torque: 1.18, free: 1.06, range: 3.5, mass: 1.9 },
      },
      {
        name: 'Headers',
        text: 'Every cylinder gets its own pipe.',
        look: 'Four curved headers on each side that join into two side pipes.',
        fx: { torque: 1.27, free: 1.088, range: 3.5, mass: 2 },
      },
      {
        name: 'Big block',
        text: 'More of everything, weight too.',
        look: 'A taller block with chrome covers and a scoop with two flaps.',
        fx: { torque: 1.37, free: 1.12, range: 3.5, mass: 2.1 },
      },
      {
        name: 'Race V8',
        text: 'It shakes the whole rover when it idles.',
        look: 'Eight open trumpets, eight short pipes that point up and spit fire.',
        pipes: 8,
        fx: { torque: 1.47, free: 1.158, range: 3.5, mass: 2.2 },
      },
    ],
  },
  // Keep the four original entries in order, including their save keys.
  {
    id: 'v6',
    name: 'V6',
    text: 'Short and light. Digs out of wet bends but runs out of revs on a long straight.',
    pipes: 2,
    curve: [1.145, 1.015],
    hold: [1.003, 1.015, 0.995, 0.937, 0.903, 0.895, 0.861, 1.063, 0.989],
    tops: [0.314, 0.493, 0.666, 0.835, 1],
    steps: [
      {
        name: 'Compact V6',
        text: 'A narrow block with a strong first gear.',
        look: 'Teal valve covers and a low ribbed silver plenum between two banks of three.',
        fx: { torque: 1.108, free: 1.049, range: 4.6, mass: 1.18, drag: 0.0008 },
      },
      {
        name: 'Split intake',
        text: 'Two short intake runners sharpen the response after a hairpin.',
        look: 'Two black intake pods, bright hose clamps and a polished balance tube.',
        fx: { torque: 1.204, free: 1.068, range: 4.5, mass: 1.21, drag: 0.0008 },
      },
      {
        name: 'Twin turbos',
        text: 'A small blower on each bank brings boost in early.',
        look: 'A mirrored pair of snail housings and copper boost pipes feed a compact cooler.',
        fx: { torque: 1.316, free: 1.092, range: 4.4, mass: 1.4, drag: 0.001 },
      },
      {
        name: 'Rally V6',
        text: 'A shorter inlet and a larger cooler keep the pull through the shifts.',
        look: 'A turquoise cross-flow cooler, red couplings and twin heat-wrapped exhausts.',
        fx: { torque: 1.414, free: 1.119, range: 4.3, mass: 1.45, drag: 0.0012 },
      },
    ],
  },
  {
    id: 'v10',
    name: 'V10',
    text: 'Six close gears and a high redline. Quickest down a long straight, slow to launch.',
    pipes: 2,
    curve: [0.875, 1.245],
    hold: [0.993, 0.966, 0.943, 0.91, 0.89, 0.866, 0.846, 0.91, 0.955],
    tops: [0.24, 0.382, 0.531, 0.686, 0.846, 1],
    steps: [
      {
        name: 'Sprint V10',
        text: 'Five cylinders per side, with short intake runners.',
        look: 'Violet cam covers, two narrow black air boxes and a centre brace.',
        fx: { torque: 1.134, free: 1.071, range: 3.7, mass: 2.09, drag: 0.0012 },
      },
      {
        name: 'Ten throttles',
        text: 'A separate throttle for each cylinder lets the engine rev higher.',
        look: 'Ten silver intake mouths in two rows under violet rails.',
        fx: { torque: 1.226, free: 1.104, range: 3.5, mass: 2.12, drag: 0.0012 },
      },
      {
        name: 'Equal headers',
        text: 'Equal-length exhausts keep the engine pulling near the redline.',
        look: 'Polished five-into-one collectors, gold trumpets and a dark central spine.',
        fx: { torque: 1.35, free: 1.139, range: 3.3, mass: 2.23, drag: 0.0014 },
      },
      {
        name: 'Formula V10',
        pipes: 10,
        text: 'A raised air box and the highest redline in the V range.',
        look: 'A bright violet roof intake with a forward scoop, carbon rims and five pipes per bank.',
        fx: { torque: 1.47, free: 1.185, range: 3.1, mass: 2.34, drag: 0.0018 },
      },
    ],
  },
  {
    id: 'v12',
    name: 'V12',
    text: 'Smooth pull through fast bends. Carries speed over stone and timber but adds weight.',
    pipes: 4,
    curve: [0.988, 1.157],
    hold: [1.006, 1.018, 1.055, 0.917, 0.874, 0.884, 0.839, 0.94, 1.043],
    tops: [0.37, 0.577, 0.783, 1],
    steps: [
      {
        name: 'Touring V12',
        text: 'A pair of six-cylinder banks share one long crank.',
        look: 'Black cam covers with brass caps and two polished intake rails.',
        fx: { torque: 1.226, free: 1.059, range: 3.9, mass: 2.87, drag: 0.002 },
      },
      {
        name: 'Long runners',
        text: 'Longer inlets spread the pull over a wider range.',
        look: 'Twelve curved induction tubes crossing the valley into twin bronze chambers.',
        fx: { torque: 1.318, free: 1.084, range: 3.75, mass: 2.97, drag: 0.002 },
      },
      {
        name: 'Dry sump',
        text: 'A lighter crank and a shallow sump cut weight.',
        look: 'Brass oil reservoir, bright braided lines and a red-gold inlet bridge.',
        fx: { torque: 1.405, free: 1.111, range: 3.7, mass: 2.69, drag: 0.0018 },
      },
      {
        name: 'Endurance V12',
        text: 'Two intake banks feed all twelve cylinders through long turns.',
        look: 'Twelve gold-rimmed air horns over dark manifolds and four burnished outlets.',
        fx: { torque: 1.536, free: 1.149, range: 3.65, mass: 2.81, drag: 0.0019 },
      },
    ],
  },
]

// Each line has steps, bought one after the other. Every step is a part you
// can see on the rover. `look` tells the artist what it is, `at` where it sits.
// `fx` holds the numbers of the rover with that step (not what it adds).
export const GROUPS = [
  { id: 'turbo', name: 'Turbo' },
  { id: 'engine', name: 'Engine' },
  { id: 'body', name: 'Body' },
  { id: 'tires', name: 'Wheels' },
]
export const LINES = [
  {
    id: 'turbine',
    group: 'turbo',
    name: 'Turbine',
    text: 'No turbine, no turbo.',
    at: 'tail',
    show: ['fast', 'burst'],
    steps: [
      {
        name: 'Single turbine',
        text: 'Your first turbo: hold the button and it burns.',
        look: 'One small turbine in the middle of the tail, with a short bell.',
        fx: { peak: 13, thrust: 3.2, thirst: 1, mass: 0.5 },
      },
      {
        name: 'Twin turbines',
        text: 'Two side by side push harder.',
        look: 'Two small turbines side by side, a fuel pipe to each.',
        fx: { peak: 14, thrust: 4.2, thirst: 1.08, mass: 0.8 },
      },
      {
        name: 'Big bore twins',
        text: 'Wide bells, a long flame, more speed.',
        look: 'Two large turbines with wide heat-blued bells. They stick out past the tail.',
        fx: { peak: 15.1, thrust: 5.4, thirst: 1.16, mass: 1.3 },
      },
      {
        name: 'Quad turbines',
        text: 'Four in a block, two above two.',
        look: 'Four turbines in a square frame that fills the whole tail.',
        fx: { peak: 16.4, thrust: 6.9, thirst: 1.21, mass: 1.8 },
      },
      {
        name: 'Afterburners',
        text: 'Four big ones and one on each side. Hold on.',
        look: 'Four large turbines with a ring burner each, and a pod turbine on each side of the body.',
        fx: { peak: 17.8, thrust: 8.8, thirst: 1.24, mass: 2.4 },
      },
    ],
  },
  {
    id: 'tank',
    group: 'turbo',
    needs: 'turbine',
    name: 'Fuel tank',
    text: 'More fuel under more pressure: the turbo burns longer and wastes less.',
    at: 'back, on top and at the sides',
    show: ['burn'],
    steps: [
      {
        name: 'Fuel bottle',
        text: 'One bottle on the back.',
        look: 'One bottle lying across the back, held by two straps.',
        fx: { cap: 1.3, lean: 0.95, mass: 0.3 },
      },
      {
        name: 'Twin bottles',
        text: 'Two bottles and a longer burn.',
        look: 'Two bottles side by side with braided hoses to the turbines.',
        fx: { cap: 1.65, lean: 0.9, mass: 0.6 },
      },
      {
        name: 'Saddle tanks',
        text: 'A long tank along each side.',
        look: 'The two bottles, and a long tank along each side of the body.',
        fx: { cap: 2.05, lean: 0.85, mass: 1 },
      },
      {
        name: 'Pressure rack',
        text: 'Six bottles under pressure.',
        look: 'A rack of six bottles behind the lid, valves and gauges, and the side tanks.',
        fx: { cap: 2.5, lean: 0.8, mass: 1.5 },
      },
    ],
  },
  {
    id: 'intake',
    group: 'turbo',
    needs: 'turbine',
    name: 'Air intake',
    text: 'Makes turbo fuel out of air while you drive. The faster, the more.',
    at: 'lid, sides and nose',
    show: ['refill'],
    steps: [
      {
        name: 'Air scoop',
        text: 'A scoop on the lid.',
        look: 'One low scoop on the lid.',
        fx: { trickle: 0.011, mass: 0.2 },
      },
      {
        name: 'Side ducts',
        text: 'A duct on each side catches more air.',
        look: 'The scoop, and a duct with a mesh on each side.',
        fx: { trickle: 0.023, mass: 0.4 },
      },
      {
        name: 'Ram air',
        text: 'Open mouths at the nose.',
        look: 'Two round intakes at the nose with fat pipes along the body to the tail.',
        fx: { trickle: 0.038, mass: 0.7 },
      },
      {
        name: 'Blower',
        text: 'A big blower on the lid presses in far more air than the wind does.',
        look: 'A big supercharger with three butterflies on top. A belt from the crank turns it, on an electric rover a small motor.',
        fx: { trickle: 0.06, mass: 1.2 },
      },
    ],
  },
  {
    id: 'gears',
    group: 'engine',
    name: 'Gears',
    text: 'A higher top speed.',
    at: 'the hubs of the wheels',
    show: ['top'],
    steps: [
      {
        name: 'Long gears',
        text: 'New gears in the hubs.',
        look: 'Small machined hub caps on every wheel.',
        fx: { free: 1.025, mass: 0.2 },
      },
      {
        name: 'Hub drives',
        text: 'A gearbox in every wheel.',
        look: 'A round gearbox with bolts sticks out of every wheel.',
        fx: { free: 1.055, mass: 0.5 },
      },
      {
        name: 'Drive shafts',
        text: 'Open shafts to every wheel.',
        look: 'The hub gearboxes, and shafts from the body to every wheel that spin with it.',
        fx: { free: 1.09, mass: 0.8 },
      },
      {
        name: 'Race gearbox',
        text: 'The longest gears there are.',
        look: 'Large gold planetary hubs with open gear teeth, and the shafts.',
        fx: { free: 1.13, mass: 1.1 },
      },
    ],
  },
  {
    id: 'springs',
    group: 'tires',
    name: 'Suspension',
    text: 'All six wheels stay down on planks, stone, sand and mud.',
    at: 'the legs, between body and wheels',
    show: ['bumps'],
    steps: [
      {
        name: 'Firm springs',
        text: 'No more wobble.',
        look: 'A thin coil spring on every leg.',
        fx: { springs: 0.6, rough: 1.025 },
      },
      {
        name: 'Coilovers',
        text: 'A damper inside every spring.',
        look: 'A thick yellow coilover on every leg.',
        fx: { springs: 0.7, rough: 1.05 },
      },
      {
        name: 'Long arms',
        text: 'More travel for every wheel.',
        look: 'Tube arms in a triangle to every wheel, coilovers with a bottle beside them.',
        fx: { springs: 0.8, rough: 1.075 },
      },
      {
        name: 'Desert suspension',
        text: 'Two coilovers a wheel. Drives over anything.',
        look: 'Two coilovers and long tube arms at every wheel. The body stands a little higher.',
        fx: { springs: 0.9, rough: 1.1 },
      },
    ],
  },
  {
    id: 'wing',
    group: 'body',
    name: 'Wing',
    text: 'Pushes the rover down: more grip in fast corners.',
    at: 'above the tail, later the nose too',
    show: ['corner'],
    steps: [
      {
        name: 'Lip',
        text: 'A small edge on the tail.',
        look: 'A low spoiler lip along the back edge of the lid.',
        fx: { press: 0.03, wing: 0.5, mass: 0.1 },
      },
      {
        name: 'Wing',
        text: 'A real wing on two legs.',
        look: 'A wing on two legs above the tail, as wide as the body.',
        fx: { press: 0.065, wing: 1.1, mass: 0.3 },
      },
      {
        name: 'Double wing',
        text: 'Two blades and end plates.',
        look: 'A wing with two blades and tall end plates, wider than the body.',
        fx: { press: 0.1, wing: 1.8, mass: 0.5 },
      },
      {
        name: 'Race wing',
        text: 'Huge at the back, and small wings at the nose.',
        look: 'A huge wing on swan necks, as wide as the wheels, a small wing on each side of the nose.',
        fx: { press: 0.14, wing: 2.6, mass: 0.8 },
      },
    ],
  },
  {
    id: 'kit',
    group: 'body',
    name: 'Body kit',
    text: 'Less air in the way, and walls hurt less. All of it weighs something.',
    at: 'all around the body',
    show: ['top', 'knock'],
    steps: [
      {
        name: 'Bumpers',
        text: 'Steel at both ends.',
        look: 'A tube bumper at the front and at the back.',
        fx: { air: -1.5, plate: 0.5, mass: 0.4 },
      },
      {
        name: 'Side skirts',
        text: 'Skirts guide the air past the wheels.',
        look: 'The bumpers, and a sharp skirt along each side.',
        fx: { air: -2.6, plate: 1, mass: 0.8 },
      },
      {
        name: 'Wide arches',
        text: 'An arch over every wheel.',
        look: 'Bolted wide arches over every wheel, a splitter under the nose, skirts, bumpers.',
        fx: { air: -3.6, plate: 1.5, mass: 1.2 },
      },
      {
        name: 'Full armour',
        text: 'Plates over the nose and the tail.',
        look: 'Angular plates over both ends of the body, a diffuser at the back, arches, splitter.',
        fx: { air: -4.6, plate: 2, mass: 1.9 },
      },
    ],
  },
  {
    id: 'frame',
    group: 'body',
    name: 'Light frame',
    text: 'Less weight to pull, to stop and to turn.',
    at: 'the body itself and a cage above it',
    show: ['mass'],
    steps: [
      {
        name: 'Drilled frame',
        text: 'Holes where steel is not needed.',
        look: 'Rows of round holes along both edges of the body.',
        fx: { mass: -1.5 },
      },
      {
        name: 'Alloy frame',
        text: 'Aluminium in place of steel.',
        look: 'Raw aluminium edges and corners with bolts.',
        fx: { mass: -3 },
      },
      {
        name: 'Truss frame',
        text: 'Thin rods in place of solid walls.',
        look: 'Ribs along both edges of the lid and an open truss on each side.',
        fx: { mass: -4.7 },
      },
      {
        name: 'Tube cage',
        text: 'Tubes carry the load, so everything else can be thin.',
        look: 'A cage of thin tubes over the lid and what stands on it, ribs and trusses.',
        fx: { mass: -6.5 },
      },
    ],
  },
  {
    id: 'wheels',
    group: 'tires',
    name: 'Wheels',
    text: 'Bigger wheels roll over what small ones fall into. They lift the rover, too.',
    at: 'the wheels, and the body rises with them',
    show: ['wheel', 'clear', 'loose'],
    steps: [
      {
        name: 'Steel wheels',
        text: 'A size up, on painted steel.',
        look: 'Painted steel wheels with slots, a little bigger.',
        fx: { rough: 1.012, loose: 1.02, free: 1.004, mass: 0.4 },
      },
      {
        name: 'Alloy wheels',
        text: 'Wide, light and polished.',
        look: 'Machined spokes and a bright lip, wider tires.',
        fx: { rough: 1.025, loose: 1.045, free: 1.009, mass: 1 },
      },
      {
        name: 'Forged wheels',
        text: 'Deep dish, bead locks, big brakes.',
        look: 'A deep dish with a ring of bolts and a brake disc behind the spokes.',
        fx: { rough: 1.04, loose: 1.075, free: 1.016, mass: 2 },
      },
      {
        name: 'Monster wheels',
        text: 'Taller than some of your rivals. Drives over the rest.',
        look: 'Huge wheels with thick spokes and portal hubs. The body stands high above them.',
        fx: { rough: 1.06, loose: 1.11, free: 1.024, mass: 3.4 },
      },
    ],
  },
  // ---- lines with a price by hand ----
  // What these give is not seconds per lap on an empty circuit: light, sight, looks and
  // a little armour. So each step has its `cost` here, outside of BUDGET and SCALE, and
  // the prices of all other lines stay as they are. New lines go to the end: see `code`.
  {
    id: 'nose',
    group: 'body',
    name: 'Nose',
    text: 'Cuts the air, cools the motor and takes the first hit.',
    at: 'the front of the body, below the lamps',
    show: ['air', 'range'],
    steps: [
      {
        name: 'Slotted nose',
        text: 'A new face in satin black.',
        look: 'A satin nose with one wide slot and a thin bright line.',
        cost: 35,
        fx: { air: -0.2, range: 1.03, plate: 0.1, mass: 0.1 },
      },
      {
        name: 'Alloy nose',
        text: 'Bare aluminium, riveted.',
        look: 'Brushed aluminium with two slots and rows of rivets.',
        cost: 55,
        fx: { air: -0.35, range: 1.06, plate: 0.3, mass: 0.2 },
      },
      {
        name: 'Carbon nose',
        text: 'A lip below, and air for the brakes.',
        look: 'Carbon with a round duct on each side and a lip under it.',
        cost: 90,
        fx: { air: -0.6, range: 1.1, plate: 0.25, mass: 0.3 },
      },
      {
        name: 'Race nose',
        text: 'A wedge with an open mouth.',
        look: 'A carbon wedge with mesh in its mouth, stripes and small wings at the corners.',
        cost: 140,
        fx: { air: -0.9, range: 1.16, plate: 0.35, mass: 0.45 },
      },
    ],
  },
  {
    id: 'shell',
    group: 'body',
    name: 'Body shell',
    text: 'What the body is made of. Your paint and stickers stay on it.',
    at: 'the skin of the body and the lid',
    show: ['mass', 'armour'],
    steps: [
      {
        name: 'Gloss composite',
        text: 'Smooth, deep and shiny.',
        look: 'Paint like glass, with fine panel lines.',
        cost: 45,
        fx: { mass: -0.3, plate: 0.05 },
      },
      {
        name: 'Aluminium shell',
        text: 'Metal under the paint.',
        look: 'Brushed metal shines through the paint. A bare edge with rivets.',
        cost: 75,
        fx: { mass: -0.6, plate: 0.25 },
      },
      {
        name: 'Carbon shell',
        text: 'Light and stiff.',
        look: 'Woven carbon under the lacquer, bare carbon along the edges.',
        cost: 120,
        fx: { mass: -1.3, plate: 0.15 },
      },
      {
        name: 'Titanium shell',
        text: 'As light as carbon, and walls hurt less.',
        look: 'Panels of satin titanium with edges that heat has turned gold and blue.',
        cost: 185,
        fx: { mass: -1.4, plate: 0.5 },
      },
    ],
  },
  {
    id: 'lights',
    group: 'body',
    name: 'Lights',
    text: 'See further at night, in fog and in rain. By day they only look good.',
    at: 'the nose and a rack above it',
    show: ['light'],
    steps: [
      {
        name: 'Light bars',
        text: 'Two bright bars under the lamps.',
        look: 'A row of small lamps on each side of the nose.',
        cost: 40,
        fx: { reach: 16, mass: 0.1 },
      },
      {
        name: 'Rally spots',
        text: 'Four big lamps on a rack.',
        look: 'Four round lamps on a tube above the nose, and the light bars.',
        cost: 70,
        fx: { reach: 21, mass: 0.4 },
      },
      {
        name: 'Roof bar',
        text: 'A wall of light.',
        look: 'One long bar under the four lamps.',
        cost: 110,
        fx: { reach: 28, mass: 0.6 },
      },
      {
        name: 'Laser lights',
        text: 'Cold light, almost to the next corner.',
        look: 'Square lamps with a blue cross, and a double bar of cold light.',
        cost: 170,
        fx: { reach: 37, mass: 0.7 },
      },
    ],
  },
  {
    id: 'lidar',
    group: 'body',
    name: 'Lidar',
    text: 'Sees what you cannot, and tells you. It never steers.',
    at: 'the top of the rover',
    show: ['sight'],
    steps: [
      {
        name: 'Fast lidar',
        text: 'Marks a rover right beside you.',
        look: 'A wider drum with a bright ring.',
        cost: 45,
        fx: { sight: 12, air: -0.1, mass: 0.1 },
      },
      {
        name: 'Double lidar',
        text: 'Warns of a rover that comes fast from behind.',
        look: 'Two drums, one on top of the other.',
        cost: 80,
        fx: { sight: 20, air: -0.15, mass: 0.15 },
      },
      {
        name: 'Dome',
        text: 'Tells how sharp the next corner is.',
        look: 'A glass dome with a sensor on each side.',
        cost: 130,
        fx: { sight: 30, air: -0.2, mass: 0.2 },
      },
      {
        name: 'Mast head',
        text: 'Shows where to brake.',
        look: 'A wide head on a mast of carbon, high above everything.',
        cost: 200,
        fx: { sight: 45, air: -0.25, mass: 0.3 },
      },
    ],
  },
]
const byHand = l => l.steps[0].cost > 0
const SCALE =
  (BUDGET - FIRST) /
  LINES.filter(l => !byHand(l))
    .flatMap(l => fairly(l.id).map((g, k) => g * RATE[k]))
    .reduce((a, b) => a + b, 0)
const price = (gain, rate) => Math.max(LEAST, Math.round((gain * rate * SCALE) / 5) * 5)
for (const t of TIRES) {
  t.gain = GAINS.homes[t.id] ?? 0
  t.price = t.gain ? price(t.gain, TIRE_RATE) : 0
}
for (const e of ENGINES) {
  const fair = fairly(e.id)
  e.steps.forEach((step, k) => {
    step.level = k
    step.gain = (k ? GAINS.steps[e.id][k - 1] : GAINS.homes[e.id]) ?? 0
    if (k) step.price = price(fair[k - 1], RATE[k - 1])
    else step.price = step.gain ? price(step.gain, ENGINE_RATE) : 0
  })
}
for (const l of LINES) {
  if (byHand(l)) {
    l.steps.forEach((step, k) => Object.assign(step, { level: k + 1, gain: 0, price: step.cost }))
    continue
  }
  const steps = GAINS.steps[l.id]
  const fair = fairly(l.id)
  l.steps.forEach((step, k) => {
    step.level = k + 1
    step.gain = steps[k]
    step.price = l.id === 'turbine' && !k ? FIRST : price(fair[k], RATE[k])
    // Two steps at the lowest price: the second still costs a little more.
    if (k) step.price = Math.max(step.price, l.steps[k - 1].price + 5)
  })
}

export const line = id => LINES.find(l => l.id === id)
export const tire = id => TIRES.find(t => t.id === id) ?? TIRES[0]
export const engine = id => ENGINES.find(e => e.id === id) ?? ENGINES[0]

/** A rover as it leaves the shop. */
export const plain = () => ({
  tire: 'road',
  engine: 'electric',
  stage: 0, // the step of the engine
  ...Object.fromEntries(LINES.map(l => [l.id, 0])),
})
/** A rover with the last step of every line. */
export const full = (tire = 'road', engine = 'electric') => ({
  tire,
  engine,
  stage: 3,
  ...Object.fromEntries(LINES.map(l => [l.id, l.steps.length])),
})

const whole = (n, most) => (Number.isInteger(n) && n >= 0 && n <= most ? n : 0)
/** Keep only what a build may hold. */
export function tidy(build) {
  const out = plain()
  if (!build || typeof build !== 'object') return out
  if (TIRES.some(t => t.id === build.tire)) out.tire = build.tire
  if (ENGINES.some(e => e.id === build.engine)) out.engine = build.engine
  out.stage = whole(build.stage, 3)
  if (moduleOf(build.module)) out.module = build.module
  for (const l of LINES) out[l.id] = whole(build[l.id], l.steps.length)
  // Fuel and air are for a turbine.
  if (!out.turbine) for (const l of LINES) if (l.needs) out[l.id] = 0
  return out
}
/** A build as one short word, for keys and for the wire. */
export const code = build => {
  const b = tidy(build)
  return [
    b.tire,
    b.engine,
    b.stage + LINES.map(l => b[l.id]).join(''),
    ...(b.module ? [b.module] : []),
  ].join('.')
}
export function decode(text) {
  const [tire, engine, levels, module] = String(text ?? '').split('.')
  return tidy({
    tire,
    engine,
    module,
    stage: Number(levels?.[0] ?? 0),
    ...Object.fromEntries(LINES.map((l, k) => [l.id, Number(levels?.[k + 1] ?? 0)])),
  })
}

/** The numbers of the simulation for a build. */
export function spec(build, kind) {
  const b = tidy(build)
  const t = tire(b.tire)
  const e = engine(b.engine)
  let rough = 1
  let loose = 1
  let lean = 1
  const at = {
    mass: STOCK.mass + t.mass,
    torque: STOCK.torque,
    free: STOCK.free * (t.free ?? 1),
    range: STOCK.range,
    springs: 0.5,
    bias: 0.5,
    drag: t.roll,
    wing: 0,
    plate: 0,
    tread: t.tread ?? t.old,
    press: 0,
    reach: 12, // metres of light at night
    sight: 0, // metres around the rover that a lidar watches
    curve: e.curve,
    engine: e.id,
    grip: t.grip,
    road: DRAG.map((d, k) => d * (k >= 3 && k <= 5 ? t.sink : 1)),
    turbo: { on: b.turbine > 0, cap: 1, peak: 0, thrust: 0, thirst: 1, trickle: 0 },
  }
  const parts = [e.steps[b.stage].fx, ...LINES.map(l => (b[l.id] ? l.steps[b[l.id] - 1].fx : {}))]
  for (const fx of parts)
    for (const [key, v] of Object.entries(fx))
      if (key === 'mass' || key === 'plate' || key === 'wing' || key === 'press' || key === 'drag')
        at[key] += v
      else if (key === 'air') at.wing += v
      else if (key === 'torque' || key === 'free' || key === 'range') at[key] *= v
      else if (key === 'springs' || key === 'reach' || key === 'sight') at[key] = v
      else if (key === 'rough') rough *= v
      else if (key === 'loose') loose *= v
      else if (key === 'lean') lean = v
      else at.turbo[key] = v
  at.turbo.thirst *= lean
  at.grip = at.grip.map(
    (g, k) => g * e.hold[k] * (BUMPY.has(k) ? rough : 1) * (GROUND[k] === 'loose' ? loose : 1),
  )
  if (kind) {
    const n = natureOf(kind)
    at.torque *= n.torque
    at.free *= n.free
    at.drag = Math.max(0, at.drag + n.roll)
    at.plate += n.plate
    at.grip = at.grip.map((g, k) => g * n[GROUND[k]])
    at.road = at.road.map((d, k) => (GROUND[k] === 'loose' ? d * n.sink : d))
  }
  return tune(at, b.module)
}

const KIT = ['mass', 'torque', 'free', 'range', 'springs', 'bias', 'drag', 'wing', 'plate', 'tread']
/**
 * Write the builds of a grid into a race, each on its kind of rover. A rover
 * without a build stays as it is.
 */
export function outfit(race, builds, kinds = []) {
  const { kit, rubber } = race.data
  return builds.map((build, i) => {
    if (!build || i >= race.cars.length) return null
    const s = spec(build, kinds[i])
    if (kit.mass) for (const key of KIT) kit[key][i] = s[key]
    if (rubber)
      for (let k = 0; k < 9; k++) {
        rubber.grip[i * 9 + k] = s.grip[k]
        rubber.drag[i * 9 + k] = s.road[k]
      }
    return s
  })
}

/**
 * The rev counter of a rover, for the sound, the exhaust and the screen.
 * part: speed as a part of the top speed. was: the last answer, so that it does
 * not hunt between two gears.
 */
export function tach(id, part, throttle = 0, was = null) {
  const { tops } = engine(id)
  const x = Math.max(0, Math.min(1.1, part))
  let gear = 0
  while (gear < tops.length - 1 && x > tops[gear] * 0.96) gear++
  if (was && gear === was.gear - 1 && x > tops[gear] * 0.84) gear = was.gear
  const idle = tops.length > 1 ? 0.14 : 0
  const free = x < 0.04 ? throttle * 0.5 : 0 // it revs against the clutch
  return { gear, revs: Math.min(1, Math.max(idle + free, x / tops[gear])) }
}
