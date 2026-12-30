// A trail has a left-to-right carving line, a rhythm of short and long
// arcs and its own sequence of physical manoeuvres. Each digit from 1 to 7
// is a gate across the piste. A dot after a gate signals a narrow approach,
// a plus gives the rider a longer traverse.
export const ranges = [
  'Fir Hollow',
  'Glass Ravine',
  'Bell Valley',
  'Sawmill Heights',
  'Northern Lights',
]
export const signs = ['', 'n', 't', 's', 'j', 'b', 'l', 'r', 'i', 'p', 'a', 'h', 'v']
export const tasks = [
  'Through the arch',
  'Thread the centre',
  'Tuck low',
  'Stand tall',
  'Jump the log',
  'Brake at the mark',
  'Carve left',
  'Carve right',
  'Ice · glide',
  'Deep snow',
  'Jump for the bell',
  'Brake and stand',
  'Straighten',
]
const scripts = [
  ['Letter to dawn', '3 5 4 2 4+ 6'],
  ['The thimble', '5 n4 2 3. n5 6 3'],
  ['Low boughs', '4 t3 2+ 4 t6 4. 3'],
  ['Bellflowers', '5 t6 s5 3. t4 s3 2'],
  ['First timber', '4 2 j3 4+ 6 j5 3'],
  ['Photo stop', '3 4+ b5 6 4 b2 4'],
  ['Fir needles', '5 6 n4 2. n3 4+ n6 5'],
  ['Firefly bank', '4 j5 s6 t4 2+ s3 j4 6'],
  ['Soft shoulder', '3 p2 t3 v5 6 p5 t4 2'],
  ['Open the pass', '5 s3 2 j3 5+ b6 t5 n3 v4'],

  ['A river below', '4 i3 2+ v4 i6 t5 3'],
  ['Frost teeth', '5 n4 i3 n2 3+ i5 n6 4'],
  ['Pine and glass', '3 p2 i3 v4 5 i6 p5 3+'],
  ['Break the ice', '4 i5 6 j5 v3 2 j3 i4 5'],
  ['Glacier bell', '3+ a4 6 s5 4 j3 2 v4'],
  ['The landing', '4 s6 j5 b4 3+ i2 3 b5 6'],
  ['Glass chimes', '5 i4 n3 2 a3 s5 i6 5 a4'],
  ['No footprints', '3+ i5 j6 4 v3 2 i3 j4 t6'],
  ['Through the reeds', '4 i3 p2 s4 6 p5 t3 i2 n4'],
  ['Overnight mail', '5 i6 a5 b4 2+ p3 t5 j6 v4 s3'],

  ['Bow left', '5 6 l4 2 v3 5+ l3 2'],
  ['Bow right', '3 2 r4 6 t5 n3+ r5 6'],
  ['Take a picture', '4 s3 l2 h4 r6 5+ b4 h3 5'],
  ['Heartwood', '3 r5 v6 l4 t3 2+ s3 r5 b4'],
  ['Chorus line', '5 l3 a2 s3 n4 r6 v5 l3 2'],
  ['Bridge keeper', '4+ t6 b5 i3 l2 s3 j4 5 r6'],
  ['Two bells', '3 i4 a5 6+ l4 t2 r4 6 a5 h3'],
  ['Red fox', '5 p4 l2 v3 j5 6 i5 l3 n4 r6'],
  ['Falling leaves', '4 r6 5 s4 h2 n3+ i4 t5 l3 b2'],
  ['All together', '3 l2 s4 r6 j5 4+ i3 a2 t4 b6 v5'],

  ['Band saw', '4 j3 t2 j3 5+ t6 j5 t4 j3'],
  ['High branches', '5 s4 a2 h3 v4 6+ a5 s4 b3'],
  ['Needle and thread', '3 n2 t3 l2 n4 r6 i5 n3 2+ a4'],
  ['Wind-up', '4+ r6 l4 p3 h2 i3 r5 t6 v4 j3'],
  ['Gatehouse', '5 s6 h4 r5 t4 l2 t4 s6 b5 n3'],
  ['Loose timber', '3 p2 j4 v6 a5 l3 h2 n4 r6 i5'],
  ['Cross grain', '4 i6 t5 l3 j2+ s4 v6 a5 p4 r6 5'],
  ['Post horn', '5 l3 t2 s3 a4 n5 h6 l4 v2 r4 j5'],
  ['One at a time', '4 j3 b2 v3 i4 r6 t5 s4 h2 a3 n5'],
  ['Cloud cutter', '3 r5 j6 h5 n4+ t3 l2 i4 a5 b6 s4 l3'],

  ['Green flame', '5 i4 n3 a2 r4 t6 l5 v3 p2 j4 6'],
  ['Cameo', '4 v2 h3 s5 a6 t5 j4 i3 l2 r4 n6'],
  ['Moondial', '3 r6 v4 i3 b2 t4 p6 s5 n4 a3 h2'],
  ['Whiteout', '5 t3 n2 j4 i5 r6 p4 l2 v3 b5 a6'],
  ['Cradle song', '4 l2 h4 s6 n5 t3 v2 a4 b6 i5 j3 4'],
  ['Ring the ridge', '3 a4 r6 h5 t3 j2 s4 n6 l4 i2 r5 a4'],
  ['Night shift', '5 s6 l4 v2 b4 n6 i5 p3 t2 r4 j5 h3'],
  ['Long exposure', '4 j2 h4 a6 b5 l3 t2 r5 6 i4 s2 v4'],
  ['Solar return', '3 i5 n6 l3 p2 j4 t5 r6 h4 a2 s3 v5'],
  ['North star', '5 a4 s2 r5 i6 v4 h2 j3 t5 l4 n3 a4'],
]

export const almanac = scripts.map(([name, pattern], index) => {
  const stops = pattern.split(' ').map(code => {
    const m = /^([ntsjblripahv]?)([1-7])([+.])?$/.exec(code)
    if (!m) throw Error('Unknown slope symbol ' + code)
    return {
      action: signs.indexOf(m[1]),
      lane: Number(m[2]) - 4,
      gap: m[3] === '+' ? 1 : m[3] === '.' ? -1 : 0,
    }
  })
  return { id: index + 1, range: Math.floor(index / 10), name, stops }
})
export function planDescent(game, id, mode = 0) {
  const card = almanac[id - 1],
    e = game.api
  if (!Number.isInteger(id) || !card || !e.surveyTrail(id, card.stops.length, mode)) return false
  for (const [i, p] of card.stops.entries())
    if (!e.surveyArch(i, p.lane, p.gap, p.action)) return false
  return !!e.sealTrail()
}

export function snowLog(storage = () => localStorage) {
  const key = 'lastlight.signals.v1'
  const pages = almanac.map(() => ({ best: 0, stars: 0 }))
  let saved = true
  function read() {
    try {
      const data = JSON.parse(storage().getItem(key) ?? 'null')
      if (data?.version !== 1 || !Array.isArray(data.runs)) return
      for (let i = 0; i < pages.length; i++) {
        const prior = data.runs[i],
          p = pages[i]
        if (!prior || !Number.isInteger(prior.best) || prior.best < 1 || prior.best > 8100) break
        p.best = p.best ? Math.min(p.best, prior.best) : prior.best
        p.stars = Math.max(
          1,
          p.stars,
          Number.isInteger(prior.stars) && prior.stars <= 3 ? prior.stars : 0,
        )
      }
    } catch {
      saved = false
    }
  }
  read()
  function newest() {
    const n = pages.findIndex(p => !p.best)
    return n === -1 ? pages.length : n + 1
  }
  function visit(game, imported = false) {
    const s = game.state,
      rank = game.api.trailRank()
    if (!rank || s.phase !== 3 || s.tick !== s.tip || s.expedition > newest() || imported)
      return false
    read()
    const page = pages[s.expedition - 1]
    if (page.best && page.best <= s.tick && page.stars >= rank) return false
    page.best = page.best ? Math.min(page.best, s.tick) : s.tick
    page.stars = Math.max(page.stars, rank)
    try {
      storage().setItem(key, JSON.stringify({ version: 1, runs: pages }))
      saved = true
    } catch {
      saved = false
    }
    return true
  }
  return {
    pages,
    newest,
    visit,
    get saved() {
      return saved
    },
  }
}
