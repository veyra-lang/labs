// Exactly one module fits a rover. It tunes the final physical values. Nothing
// from a save or a packet gets to set percentages, costs or an unlock rule.
const rally = (id, name, price, color, plus, trade, fx) => ({
  id,
  name,
  price,
  color,
  plus,
  trade,
  fx,
})
const rare = (id, name, color, plus, trade, fx, goal, need, have) => ({
  ...rally(id, name, 0, color, plus, trade, fx),
  goal,
  need,
  have,
})
const earned = table => Object.values(table ?? {}).filter(v => v > 0).length
const snow = id => (id >= 30 && id <= 39) || id === 50
export const MODULES = [
  rally('launch', 'Launch relay', 240, '#ff7a48', '+6% torque', '−2% top speed', {
    torque: 1.06,
    free: 0.98,
  }),
  rally('stretch', 'Long gear', 380, '#54d5ff', '+4% top speed', '−6% torque', {
    free: 1.04,
    torque: 0.94,
  }),
  rally('rain', 'Rain fins', 450, '#37f0d1', '+10% wet grip', '−2% asphalt grip', {
    grip: { 7: 1.1, 0: 0.98 },
  }),
  rally('rally', 'Gravel pack', 540, '#ffba50', '+8% grip on sand, mud & stone', '−3% top speed', {
    grip: { 3: 1.08, 4: 1.08, 8: 1.08 },
    free: 0.97,
  }),
  rare(
    'slipstream',
    'Slipstream',
    '#bd9aff',
    '+12% turbo capacity',
    '−2% torque',
    { cap: 1.12, torque: 0.98 },
    'Win with 5 different models',
    5,
    p => earned(p.won),
  ),
  rare(
    'snow',
    'Snow grip',
    '#9feaff',
    '+11% grip on snow & ice',
    '−3% asphalt grip',
    { grip: { 5: 1.11, 6: 1.11, 0: 0.97 } },
    'Win on 3 circuits in Blue Hour or New Year Isle',
    3,
    p => Object.keys(p.victories).filter(id => p.victories[id] && snow(+id)).length,
  ),
  rare(
    'gold',
    'Gold rush',
    '#ffcb36',
    '+8% turbo thrust',
    '+5% turbo drain',
    { thrust: 1.08, thirst: 1.05 },
    'Earn Gold or Author on 15 circuits',
    15,
    p => Object.values(p.tops).filter(v => v >= 3).length,
  ),
  rare(
    'enduro',
    'Endurance',
    '#ff719a',
    '−10% turbo drain',
    '−5% turbo thrust',
    { thrust: 0.95, thirst: 0.9 },
    'Complete 7 different daily challenges',
    7,
    p => earned(p.dailyBest),
  ),
  rare(
    'coil',
    'Air ride',
    '#9dff5d',
    '+8% grip on brick, timber & stone',
    '−3% torque',
    { grip: { 1: 1.08, 2: 1.08, 8: 1.08 }, torque: 0.97 },
    'Win on 12 different circuits',
    12,
    p => earned(p.victories),
  ),
  rare(
    'tour',
    'World tour',
    '#edff00',
    '+4% grip on every surface',
    '−2% top speed',
    { all: 1.04, free: 0.98 },
    'Earn a Time Attack medal on every circuit',
    null,
    (p, n) =>
      Object.keys(p.tops).filter(k => Number.isInteger(+k) && +k >= 0 && +k < n && p.tops[k] > 0)
        .length,
  ),
]
const index = new Map(MODULES.map(m => [m.id, m]))
export const moduleOf = id => index.get(id)
export const needsTurbo = item => !!(item.fx.cap || item.fx.thrust || item.fx.thirst)
export function tune(at, id) {
  const item = moduleOf(id)
  if (!item || (!at.turbo.on && needsTurbo(item))) return at
  const fx = item.fx
  at.free *= fx.free ?? 1
  at.torque *= fx.torque ?? 1
  for (const key of ['cap', 'thrust', 'thirst']) at.turbo[key] *= fx[key] ?? 1
  if (fx.grip || fx.all)
    for (let k = 0; k < at.grip.length; k++) at.grip[k] *= fx.all ?? fx.grip[k] ?? 1
  return at
}
export function withoutModule(build) {
  if (!build?.module) return build
  const { module, ...base } = build
  return base
}
export function progressOf(item, p, n) {
  const need = item.need ?? n
  const count = Math.min(need, item.have?.(p, n) ?? 0)
  return { need, count }
}
// Once collected a prize survives future additions to the calendar and tracks.
export function unlockModules(p, n) {
  const got = []
  for (const m of MODULES) {
    if (!m.have || p.modules[m.id] || !n) continue
    const { need, count } = progressOf(m, p, n)
    if (count < need) continue
    p.modules[m.id] = true
    got.push(m.name)
  }
  return got
}
