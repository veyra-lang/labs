import { buildBed, pickedLeg } from './orchard-log.mjs'
export const districtNames = [
  'Honey lanes',
  'Glacier pass',
  'Copper sky',
  'Night ferry',
  'Star comb',
]
export const duties = ['Flower', 'Ring', 'Slow', 'Boost', 'Gold', 'Avoid']
export const instructions = [
  'Catch green flowers. Use Slow to turn.',
  'Fly through the marked white arch.',
  'Hold Slow as you pass through blue.',
  'Save charge. Hold Boost through orange.',
  'Build the star bed to three. Catch its gold ring.',
  'Steer away from the thorn ring.',
]
// Route: name, dock, left and right pump heights, soil, gold plot,
// quota, five garden clues, planted heights, five flight lanes, duties
// and a signed bend. Docks face north, east, south and west.
const patterns = '.123+-=',
  tasks = '.!-+*X'
const sheets = [
  ['Milkweed', 0, 2, 1, 9, 2, 2, '.....', '10101', '34555', '.....', 1],
  ['Soft reed', 1, 2, 3, 8, 4, 2, '...2.', '10101', '33345', '.!...', -1],
  ['Clover fan', 2, 2, 1, 8, 0, 2, '....1', '20101', '65543', '..!.!', 0],
  ['Sun dial', 3, 2, 3, 9, 3, 2, '....2', '11010', '33256', '!...!', 2],
  ['Honey lock', 1, 3, 1, 9, 1, 2, '...1.', '21001', '66533', '..!!.', -2],
  ['Field glass', 2, 1, 2, 9, 4, 2, '2....', '01030', '53235', '!...*', 3],
  ['Rain lily', 3, 2, 3, 9, 0, 2, '..1..', '20112', '56632', '*....', -2],
  ['Twin stems', 0, 2, 3, 9, 4, 2, '.2...', '01201', '33265', '!.!.!', 1],
  ['Lake wing', 2, 1, 2, 9, 4, 2, '..2..', '30100', '32525', '.!.!*', -1],
  ['Bright hive', 3, 2, 1, 9, 0, 2, '...21', '22020', '66522', '*.!.!', -3],
  ['Pearl ice', 0, 2, 3, 10, 4, 3, '.+2..', '02102', '53436', '.-...', 2],
  ['Long hush', 1, 2, 1, 10, 0, 3, '.=...', '30103', '66423', '.-.!.', -2],
  ['Frost vane', 3, 2, 1, 10, 2, 3, '=....', '20103', '23426', '..*-.', 3],
  ['Tin flute', 0, 3, 1, 10, 3, 3, '-....', '10031', '54526', '!-...', 1],
  ['Halo farm', 1, 1, 2, 10, 1, 3, '....+', '10202', '23367', '..-.!', -1],
  ['Cold ring', 2, 2, 1, 10, 0, 3, '..2.-', '01203', '55452', '*-...', 0],
  ['Fir gum', 0, 2, 3, 10, 3, 3, '....=', '13100', '64322', '!.-*!', -2],
  ['White arch', 1, 1, 3, 10, 2, 3, '.+...', '01203', '23257', '.-*.!', -3],
  ['Drift net', 2, 2, 3, 10, 0, 3, '...+.', '03011', '55623', '*.-!-', 2],
  ['Last thaw', 3, 3, 2, 10, 4, 3, '..-..', '12100', '63236', '-.!-*', 4],
  ['Copper jar', 1, 1, 2, 11, 1, 4, '+.=..', '10103', '25563', '.+...', 0],
  ['Kiln row', 2, 2, 3, 11, 2, 4, '-...+', '13010', '26526', '...+!', 1],
  ['Ember pool', 3, 3, 1, 11, 3, 4, '-.=..', '02103', '63562', '!+.-.', -2],
  ['Hot roof', 0, 2, 1, 11, 0, 4, '.-+..', '03301', '67323', '*..+!', 2],
  ['Fox ore', 2, 3, 2, 11, 4, 4, '..==.', '30031', '33726', '.-+.!', -3],
  ['Cinder mill', 3, 3, 2, 11, 3, 4, '-...=', '31003', '25655', '!+.*.', 4],
  ['Ash scoop', 0, 1, 2, 11, 2, 4, '+...=', '22030', '53257', '.-*.+', -1],
  ['Brass bowl', 1, 2, 1, 11, 0, 4, '.=..-', '13100', '22166', '+!-.!', 0],
  ['Bell forge', 3, 3, 1, 11, 1, 4, '...==', '00222', '23522', '!*.+-', 2],
  ['Cloud fire', 0, 2, 3, 11, 0, 4, '...++', '21032', '66626', '*.+-!', -4],
  ['Moth musk', 1, 2, 3, 12, 0, 4, '.-.=3', '00213', '62256', '..X..', -2],
  ['Indigo', 2, 3, 1, 12, 3, 4, '-+...', '21023', '33257', '.X..!', -1],
  ['Olive moth', 0, 2, 1, 11, 0, 4, '.=..+', '03011', '56735', '!-..X', 2],
  ['Tide glass', 1, 2, 3, 12, 2, 4, '.=.=.', '30102', '62425', '.X*.-', -3],
  ['Ghost kite', 2, 3, 1, 12, 0, 4, '..=+.', '22001', '23562', '*.X.+', 3],
  ['Owl lamp', 3, 1, 2, 11, 2, 4, '.+.=.', '01033', '62326', '.X!+.', 2],
  ['Cold loom', 1, 2, 3, 12, 1, 4, '...=+', '03101', '33652', '+.X-!', 1],
  ['Blue hour', 2, 3, 1, 12, 1, 4, '.==..', '13030', '67251', '!*-X.', -1],
  ['Moss ink', 3, 3, 2, 12, 3, 4, '..=.=', '23001', '63226', 'X.-*+', 4],
  ['Star veil', 0, 2, 3, 12, 0, 4, '..+-.', '01003', '22577', '-.+X!', -3],
  ['Quiet sun', 2, 3, 1, 12, 1, 4, '-.=.=', '31002', '66515', '-.X+!', 3],
  ['Star comb', 3, 1, 2, 12, 2, 4, '+.+.+', '30210', '52725', '.X*!+', -4],
  ['Red giant', 0, 2, 3, 13, 2, 4, '.+=.-', '01030', '63227', '!+*X-', -1],
  ['Ray string', 1, 3, 1, 13, 0, 4, '.=-+.', '30101', '22523', '*-+!X', 4],
  ['Prism well', 3, 2, 3, 13, 4, 4, '+-+..', '10212', '52367', '.+-X*', -2],
  ['Dust gate', 0, 2, 3, 13, 3, 4, '+-..=', '03011', '67521', '!X.*-', 2],
  ['Blue pulse', 1, 3, 2, 13, 4, 4, '-+.-.', '13013', '23763', 'X+-.*', -3],
  ['Halo knot', 2, 2, 3, 13, 4, 4, '+.-=.', '31301', '66163', '+!X-*', 3],
  ['Night tide', 0, 2, 3, 13, 0, 4, '.-+.-', '01032', '63326', '*X!+-', -4],
  ['Last harvest', 1, 3, 1, 13, 1, 4, '.==.=', '31013', '37626', '-*X+!', 4],
]
export const atlas = sheets.map(
  ([name, dock, left, right, stock, rare, quota, clues, bed, lanes, mission, bend], i) => {
    const region = Math.floor(i / 10)
    const row = Array.from(clues, (clue, index) => ({
      rule: patterns.indexOf(clue),
      start: +bed[index],
      lane: +lanes[index] - 4,
      task: tasks.indexOf(mission[index]),
    }))
    const stars = row.filter(g => g.task === 5).length
    return {
      name,
      id: i + 1,
      dock,
      left,
      right,
      stock,
      rare,
      quota,
      region,
      bend,
      clues,
      mission,
      row,
      place: districtNames[region],
      full: 5 - stars,
    }
  },
)
export const chartKey = 'skyloam.atlas.1'
function valid(ok) {
  if (!ok) throw Error('Use a complete Seed Atlas flight.')
}
export function chartGarden(vm, course) {
  const e = vm.exports
  valid(atlas[course.id - 1] === course)
  valid(
    e.chartRoute(
      course.id,
      course.dock,
      course.left,
      course.right,
      course.stock,
      course.rare,
      course.quota,
      course.bend,
    ),
  )
  for (const [i, entry] of course.row.entries())
    valid(e.chartGate(i, entry.rule, entry.start, entry.lane, entry.task))
  valid(e.chartIssue())
}
export function chartRecord(vm) {
  const e = vm.exports
  valid(e.atlas.value > 0)
  const leg = pickedLeg(vm)
  return {
    id: e.atlas.value,
    leg,
    flowers: e.groveYield.value,
    ticks: e.groveTicks.value,
    full: !!e.chartFull(),
    seed: !!e.rareSeed.value,
  }
}
export function chartProof(vm, card, text) {
  valid(typeof text === 'string' && text.length < 19000)
  const data = JSON.parse(text)
  valid(
    data?.id === card.id &&
      Object.keys(data).length === 3 &&
      Array.isArray(data.words) &&
      data.words.length > 0 &&
      data.words.length <= 3600,
  )
  chartGarden(vm, card)
  buildBed(vm, data.bed)
  const e = vm.exports
  valid(e.launchOrchard())
  for (const word of data.words)
    valid(Number.isInteger(word) && word >= 0 && word <= 190 && e.flightWord(word))
  valid(e.orchard.value === 4)
  return chartRecord(vm)
}
export const encodeChart = result => JSON.stringify({ id: result.id, ...result.leg })
const better = (a, b) =>
  !b ||
  a.flowers > b.flowers ||
  (a.flowers === b.flowers && (a.seed !== b.seed ? a.seed : a.ticks < b.ticks))
export function seedBook(vm, store) {
  const e = vm.exports
  valid(e.beginOrchard(902))
  const wins = [],
    drafts = new Map()
  let durable = !!store
  const put = (name, data) => {
    try {
      store?.setItem(chartKey + '.' + name, data)
    } catch {
      durable = false
    }
  }
  const read = name => {
    try {
      return store?.getItem(chartKey + '.' + name)
    } catch {
      durable = false
      return null
    }
  }
  for (const card of atlas) {
    const text = read(card.id)
    if (!text) break
    try {
      wins.push(chartProof(vm, card, text))
    } catch {
      break
    }
  }
  const open = () => Math.min(atlas.length, wins.length + 1)
  function load(id = open(), reset = false) {
    valid(Number.isInteger(id) && id >= 1 && id <= open())
    const card = atlas[id - 1]
    chartGarden(vm, card)
    const draft = drafts.get(id) ?? read('garden' + id)
    if (!reset && draft && draft.length < 48) {
      try {
        buildBed(vm, JSON.parse(draft))
      } catch {
        chartGarden(vm, card)
      }
    }
    if (reset) checkpoint()
    return card
  }
  function checkpoint() {
    const id = e.atlas.value
    valid(e.orchard.value === 1 && id >= 1 && id <= open())
    const text = JSON.stringify([...vm.arrays['shoot.height']])
    drafts.set(id, text)
    put('garden' + id, text)
  }
  function complete() {
    const receipt = chartRecord(vm)
    valid(receipt.id >= 1 && receipt.id <= open())
    const best = better(receipt, wins[receipt.id - 1])
    if (best) {
      wins[receipt.id - 1] = receipt
      put(receipt.id, encodeChart(receipt))
    }
    return { receipt, best }
  }
  return {
    get persistent() {
      return durable
    },
    wins,
    load,
    open,
    checkpoint,
    complete,
  }
}
