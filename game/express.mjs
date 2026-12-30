// Hand-authored sky charts. A-G run west to east, 1-5 climb from foam
// to the cloud shelf. A bar is a safe harbour after the preceding gate.
// Each symbol ahead of a position is an operation executed by express.vey.
export const ports = [
  'The mail run',
  'Switchyard',
  'Glass currents',
  'Storm lanterns',
  'Night watch',
]
export const symbols = [
  '',
  'x',
  't',
  'h',
  'v',
  'e',
  'w',
  'a',
  'b',
  '?',
  'm',
  's',
  'd',
  'y',
  'r',
  'f',
  'p',
]
export const actions = [
  'Fly through',
  'Find the centre',
  'Hold boost',
  'Coast in',
  'Track the drift',
  'Wind pushes right',
  'Wind pushes left',
  'Pick up blue',
  'Pick up gold',
  'Pick a parcel',
  'Match the parcel',
  'Swap its colour',
  'Deliver the parcel',
  'Gold shortcut',
  'Keep charge',
  'Opposite lane',
  'Track the lift',
]

const charts = [
  ['First post', 'Turn toward the coast. Tap each blue ring or press G.', 'D2 B3 C4 | E3 F2 D1'],
  [
    'Lighthouse',
    'The white bands mark tight centre shots. Climb for the last light.',
    'D1 E2 xF3 D4 | C3 B4 xB5',
  ],
  [
    'Wake the mills',
    'Hold boost for a quarter second as you cross each orange turbine.',
    'D2 tD2 G3 | E4 tE3 C2 A1',
  ],
  [
    'Sea birds',
    'Glide quietly under the birds. Release boost well before each pink gate.',
    'E2 hC1 B2 D4 | tE4 D3 hC2 hE1',
  ],
  [
    'A moving address',
    'Follow the sliding rings. A tap follows only the current gate.',
    'C3 vD4 F4 | vF2 D1 B2 vC3',
  ],
  [
    'Two chimneys',
    'Climb one shaft and drop through the other. The vertical gates ride updrafts.',
    'D1 C2 pC3 C5 | F5 pF4 F2 xF1',
  ],
  [
    'The spare battery',
    'Leave enough charge for the green scanner after the boost.',
    'C2 tD3 tE3 D2 | rD1 B2 xC4 rE5',
  ],
  [
    'Dockside bet',
    'Take wide blue or try smaller gold. A gold line shortens the next leg.',
    'B2 yC3 G4 xF2 | D1 yE2 B4 D3',
  ],
  [
    'Silent sprint',
    'Switch between the fast line and quiet checkpoints. No boost near a pink gate.',
    'D2 tE2 hD3 vB4 | xA3 tC2 F1 hG1 D2',
  ],
  [
    'Last ferry',
    'Split at both tower pairs. Restore energy before the home scanner.',
    'C1 yB2 tF4 rE5 | pD4 hB3 xB2 yE2 | G3 vD4 D2',
  ],

  [
    'Blue satchel',
    'Take the blue side of the fork. Return the parcel to a matching ring.',
    'D2 aD3 C4 B2 | E3 dD2 G1',
  ],
  [
    'Brass bell',
    'A gold delivery uses B or the gold button at both forks.',
    'E2 bD2 G2 | xE4 vD3 dC3 B1',
  ],
  [
    'Choose a coast',
    'Keep your chosen colour through the relay post and at delivery.',
    'D2 ?D3 E4 mD4 | C3 vC2 dD2 D1',
  ],
  [
    'Switch house',
    'A violet ring swaps your parcel. Take the other colour home.',
    'B2 aC3 D2 sF3 | mE4 tE3 dD2 C1',
  ],
  [
    'Second envelope',
    'Make a short gold run, then a longer blue one past the dunes.',
    'C1 bB2 E2 dE3 | aE4 A5 pB3 dC2 F1',
  ],
  [
    'Twin mirrors',
    'Each mirror swaps the colour again. Keep count through the dive.',
    'E1 ?E2 sG2 sF4 | mC4 hB3 xA2 dC2 E1',
  ],
  [
    'Rail crossing',
    'At striped forks, choose the side opposite your last crossing.',
    'D3 ?D3 C2 fC3 | E4 fD4 B3 dD2 D1',
  ],
  [
    'Customs desk',
    'A charged scanner guards a moving exchange between freight towers.',
    'D2 bC3 tE4 rF4 | vC3 sB3 mD2 xA1 dC1',
  ],
  [
    'Open ticket',
    'Choose both pickups yourself. The second parcel changes colour en route.',
    'B2 ?B3 G4 dF4 | pD3 ?C3 hA1 sC2 | mE4 dD3 B1',
  ],
  [
    'Double manifest',
    'Carry two parcels through the switchyard. The mirrored lane never changes the load.',
    'D2 bD2 fE3 C4 mC4 | sD3 dB3 B1 aD2 | yD3 xF4 dE4 C1',
  ],

  [
    'Crosswind class',
    'Compensate for wind pushing to the right as the shelf bends west.',
    'D2 eE3 D4 eC4 | B3 eB2 xA1 D1',
  ],
  [
    'Leeward',
    'The return current pulls left. Stay high until the last bend.',
    'C2 wB3 C5 xD4 | wE4 tF3 wG3 pD2',
  ],
  [
    'Washing line',
    'Pairs of sliding rings meet at different heights over open water.',
    'B2 vC3 vD3 E2 | pF3 pC3 xB2 hE1',
  ],
  [
    'Three gusts',
    'Read the crosswind before taking a gold shortcut back through it.',
    'D2 eB3 wE3 eC4 | yD4 E2 tF1 hD2 wD3',
  ],
  [
    'Frozen locks',
    'Use a measured boost between two quiet, drifting locks.',
    'E1 hD1 vC2 pC3 | tF4 wF4 hC2 vD3 rD4',
  ],
  [
    'Mail chute',
    'Carry blue through the crosswind. Drop a gold parcel on the lower shelf.',
    'D3 aE4 eC4 vB2 | sA1 tC1 pC3 dD2 F1',
  ],
  [
    'Hushed turbines',
    'Climb past a silent scanner, then power down at the mirrored junction.',
    'C2 tD4 hC4 pD3 | ?F3 hE2 fE2 mD2 | vB3 dC4 A3',
  ],
  [
    'Salt and sparks',
    'The shortest route feeds two turbines. Save charge at the coast.',
    'D1 yB2 tE3 tF3 | eE4 rD4 pB3 yC2 | wG1 rE2 xD3',
  ],
  [
    'Sky loom',
    'Weave through moving threads while carrying a parcel through two relays.',
    'B1 ?C2 vE3 mF4 | pE3 sD3 eB4 mC3 | hC2 dE2 vF3 G2',
  ],
  [
    'Breakwater',
    'A tight white gate ends each section. Watch for both kinds of moving ring.',
    'E1 wE3 vD4 xB5 | tA4 eB2 hE2 xF1 | yE3 pD3 rC4 xD3',
  ],

  [
    'Thunder keeper',
    'Restart the orange beacons. The green scanners run on your reserve.',
    'D1 tD2 rC3 tB4 rD5 | eF4 tF3 wE2 hC1 rB1',
  ],
  [
    'Black kite',
    'Cross three mirrors with a gold envelope and deliver the resulting colour.',
    'C3 bC3 sE4 wG3 mE2 | sD1 eB2 sA3 vC4 dF4',
  ],
  [
    'Northbound local',
    'Pass a moving ridge. Two different pickup lanes share a single destination.',
    'B1 aC1 pC3 vD3 dD4 | E5 bE3 fC3 hD2 dD2 F1',
  ],
  [
    'Lantern chain',
    'Alternate turbo and coast through a four-lantern slalom.',
    'D3 tC4 hB4 tA3 hD1 | pE3 yD4 tF3 vG2 hD2 xE3',
  ],
  [
    'Cold current',
    'Switch lanes without switching the parcel. Exchange it only at the violet gate.',
    'E1 ?E2 fD3 vD4 fB3 | mC3 eD4 sF4 wE3 dD1 C1',
  ],
  [
    'Echo chamber',
    'Quiet approaches inside the chamber. Sprint out along a moving spine.',
    'B3 hD4 xF5 hF3 vE2 | hB1 pC3 tE3 tD4 | pF3 rD2 xB2',
  ],
  [
    'Third rail',
    'Combine a coloured pickup, a shortcut and a lane inversion before each drop.',
    'C1 bB2 yC3 fF3 dE4 | wC4 aC3 yD2 fC3 | dC2 hB1 xD1',
  ],
  [
    'Heat sink',
    'Deliver gold under power, then carry blue through the quiet side.',
    'D2 bD3 tD4 tE3 dE2 | aD2 hB2 hC3 pB3 mD4 | wG4 dF3 D2',
  ],
  [
    'Prism run',
    'Three transfer posts divide a single flight. Choose your first lane carefully.',
    'D1 ?C2 sB3 mC4 xD5 | sF4 eE3 fE2 pD3 | sC3 vB2 mD2 dE2 E1',
  ],
  [
    'Signal bonfire',
    'Restore a dark station by passing its charge scanner after the double transfer.',
    'C1 yD2 bE3 fC3 wB4 | sB4 pC3 tE4 sG3 | rE2 mC2 xF1 dD2 D3',
  ],

  [
    'A narrow hour',
    'Use the moving rings to line up three tight centre gates.',
    'D2 vB3 xD4 pD3 xE2 | wE3 tD4 eC3 xB2 | hC1 rE2 vG3 D4',
  ],
  [
    'Intercept',
    'Catch each drift before matching the parcel. Two swaps precede the drop.',
    'F2 aE3 vD4 mC4 sB3 | eA2 vC3 mD3 sE3 | wE2 pC3 dB2 xA1',
  ],
  [
    'Coin toss',
    'Three open pickups. Match the first, exchange the second and mirror the third.',
    'D2 ?D3 mB3 dC2 | ?C3 sE4 vF3 dE2 | ?E3 fE3 pC3 mC4 dD4 B2',
  ],
  [
    'Faraday quay',
    'Recover after every turbine. Accelerating continuously drains the reserve.',
    'C1 tB2 rC3 tD4 vF4 | tE3 rC2 eD2 hE1 | wG2 tF3 xC4 rB5 xD3',
  ],
  [
    'Shadow escort',
    'Keep one parcel through a four-turn mirror tunnel. Coast at both doors.',
    'B2 ?D2 hC3 fD3 fC4 | eE4 fF3 pD3 fD2 | mC3 hB2 dE2 tF1 xG2',
  ],
  [
    'Deep switch',
    'Deliver a blue parcel. Return with a gold parcel that changes twice.',
    'F2 aD3 eD4 hC3 dC1 | bB2 sD2 vF3 mE4 | yE4 fB3 sD3 rE2 dF2 G1',
  ],
  [
    'Twin engines',
    'Charge twin turbines between opposite currents and return the cargo in silence.',
    'D1 bC2 eB3 tE4 tF4 | wG3 rE3 fC2 sA2 | tB3 hC3 mC4 wE3 dD2 hB1',
  ],
  [
    'Two evenings',
    'A vertical weave over the first harbour leads to a horizontal chase over the second.',
    'B1 pC3 pE3 xD5 aD4 | sF3 vF2 vC3 dC3 | eB3 yD4 fF4 tG3 rE2 xD1',
  ],
  [
    'Starlight dispatch',
    'A tight delivery on each coast, then a final free choice through the mirrors.',
    'D1 aB2 xA3 dD3 | bE3 xG4 sE4 dC3 | ?D3 fF3 vE2 sD2 fB2 | pC3 mE4 dF3 xD2',
  ],
  [
    'Home before dawn',
    'Carry three parcels over the night sea. Coast through pink before the last centre shot.',
    'C1 bC2 tF3 fF4 dD4 | aE4 wC3 sB3 vD3 mE3 dC2 | ?C2 yE3 pF3 fC4 sD4 | rE3 mD3 dE2 hD1 xD2',
  ],
]

function unpack([name, mission, chart], n) {
  const stops = []
  for (const stamp of chart.split(' ')) {
    if (stamp === '|') {
      stops.at(-1).dock = true
      continue
    }
    const match = /^([xthvewab?msdyrfp]?)([A-G])([1-5])$/.exec(stamp)
    if (!match) throw Error('Unknown flight symbol ' + stamp)
    const [, op, col, height] = match
    stops.push({
      kind: symbols.indexOf(op),
      col: col.charCodeAt(0) - 68,
      row: Number(height),
      dock: false,
    })
  }
  return { id: n + 1, port: Math.floor(n / 10), name, mission, stops }
}
export const deliveries = charts.map(unpack)
export function layPost(vm, delivery) {
  const f = vm.exports
  if (!f.postRoute(delivery.id, delivery.stops.length)) throw Error('Invalid delivery route')
  for (const [i, { kind, col, row, dock }] of delivery.stops.entries())
    if (!f.postRing(i, kind, col, row, +dock))
      throw Error('Invalid ring ' + (i + 1) + ' in ' + delivery.name)
  if (!f.postReady()) throw Error('An incomplete delivery slipped through')
}
