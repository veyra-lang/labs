// Browse the original screenshots as local side-by-side contact sheets.
// Run jury-paths and studio-playtest with --visual and each of --direct and --legacy first.
import { chromium } from 'playwright-core'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const args = process.argv.slice(2)
const root = resolve('.tmp/visual-review/games')
const phases = args.includes('--compare')
  ? ['before', 'after']
  : args.includes('--after')
    ? ['after']
    : ['before']
const only = args.filter(x => !x.startsWith('--'))
const map = {
  play: 'menu gate-12 finish',
  islands: 'menu flight-1 final',
  bridge: 'menu moving-3 crossed-5',
  rail: 'menu platform complete',
  echo: 'menu handover-3 success-3',
  runes: 'menu conduction awakened',
  deep: 'menu wave collected',
  silk: 'menu rewound landed-1',
  glass: 'menu flight rosette',
  frost: 'menu halfway complete',
  cards: 'menu seal-0 crown',
  radio: 'menu forecast home',
  chess: 'menu idea mate',
  maze: 'menu map escaped',
}
const academy = ['orchard', 'midnight', 'crossing', 'tidepost', 'prism', 'sparks']
for (const id of academy) {
  map['studio-' + id] = (id === 'orchard' ? 'library' : 'chooser') + ' start end editor'
  map['timing-' + id] = 'grid matrix preview large'
}
const sources = Object.fromEntries(
  phases.flatMap(phase =>
    ['timing', 'gallery'].map(key => {
      const dir = phase + '/' + key
      return [dir, new Set(readdirSync(root + '/' + dir))]
    }),
  ),
)
const out = root + '/' + phases.join('-') + '/sheets'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === 'darwin' ? { channel: 'chromium' } : {}),
})
const page = await browser.newPage()
const article = (name, file) =>
  '<figure><figcaption>' +
  name +
  '</figcaption><img src="data:image/png;base64,' +
  readFileSync(file).toString('base64') +
  '"></figure>'
for (const id of only.length ? only : Object.keys(map))
  for (const width of [320, 1440]) {
    const timing = id.startsWith('timing-')
    const key = timing ? 'timing' : 'gallery'
    const prefix = timing
      ? 'chromium-' + id.slice(7) + '-' + width + '-'
      : 'path-chromium-' + width + '-' + id + '-'
    const names =
      args
        .find(a => a.startsWith('--shots='))
        ?.slice(8)
        .split(',') ??
      ((id.startsWith('studio-') || timing ? '' : 'opening ') + map[id])
        .split(' ')
        .map(shot => (timing && width === 1440 && shot === 'matrix' ? 'guide' : shot))
    const shots = []
    for (const phase of phases)
      for (const routeMode of ['direct', 'legacy'])
        for (const name of names) {
          const file = prefix + routeMode + '-' + name + '.png',
            dir = phase + '/' + key
          if (!sources[dir].has(file)) continue
          shots.push({ name, routeMode, phase, file: root + '/' + dir + '/' + file })
        }
    if (!shots.length) continue
    if (width === 1440) shots.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name))
    const columns = width === 320 ? Math.min(names.length, 4) : 2
    const w = width === 320 ? 320 : 580,
      h = width === 320 ? 568 : 363
    await page.setViewportSize({
      width: columns * (w + 6),
      height: Math.ceil(shots.length / columns) * (h + 28),
    })
    await page.setContent(
      '<style>body{display:grid;grid-template-columns:repeat(' +
        columns +
        ',1fr);margin:0;color:white;background:#17171a;font:13px/22px monospace}figure{margin:0 3px 6px}img{width:' +
        w +
        'px;height:' +
        h +
        'px;display:block}</style>' +
        shots.map(s => article([s.phase, id, s.routeMode, s.name].join(' · '), s.file)).join(''),
    )
    await page.screenshot({
      path: out + '/' + id + '-' + width + (args.includes('--extra') ? '-extra' : '') + '.png',
    })
  }
await browser.close()
