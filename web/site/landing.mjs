import { installationInfo } from '../../tools/npm/choices.mjs'
import { plan } from './selection.mjs'
import { common, page, file, html, highlight, code, number, size, repo } from './base.mjs'
import { text, bundle } from '../../tools/build.mjs'
import { catalog } from '../../gallery/catalog.mjs'
import { samples, languages, extensions } from './examples.mjs'
import { compile, instantiate } from '../../src/index.mjs'
import { copyFileSync as copy, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { flightPanel } from './pilot-panel.mjs'
const icon = d =>
  `<svg aria-hidden="true" viewBox="0 0 46 36" fill="none" stroke="currentColor" stroke-width="2">${d}</svg>`
const cards = [
  [
    'Voxel worlds',
    'islands',
    'Describe the grid and its materials once. Edit cells, cast rays and mesh only the chunks you changed.',
    icon(
      '<path d="M22 1 4 11v16l18 8 18-8V11ZM4 11l18 9 18-9M22 20v15M13 6l18 9v16M31 6l-18 9v16M4 19l18 9 18-9"/>',
    ),
  ],
  [
    'Local learning',
    'draw',
    'Train a small network from a sketch. Inspect its weights, correct a prediction and export the model.',
    icon(
      '<path d="M7 9 23 4 39 18 23 32 7 9m0 18L23 4M7 27l16 5M7 9l16 9H39M7 27l16-9"/><g fill="currentColor"><circle cx="7" cy="9" r="3"/><circle cx="7" cy="27" r="3"/><circle cx="23" cy="4" r="3"/><circle cx="23" cy="18" r="3"/><circle cx="23" cy="32" r="3"/><circle cx="39" cy="18" r="3"/></g>',
    ),
  ],
  [
    'Data in motion',
    'orbit',
    'Write one update for 131,072 stars. Compare WebAssembly and WebGPU with the same initial conditions.',
    icon(
      '<path d="M2 8h13m10 0h19M2 18h25m10 0h7M2 28h7m10 0h25"/><g fill="currentColor"><circle cx="20" cy="8" r="3"/><circle cx="32" cy="18" r="3"/><circle cx="14" cy="28" r="3"/></g>',
    ),
  ],
]
const colors = ['#267355', '#bcbdb3', '#f5562a']
function miniScore(rows, key) {
  const n = rows.filter(r => r[key].ci[0] > 1).length,
    l = rows.filter(r => r[key].ci[1] < 1).length,
    m = rows.length - n - l
  return `<article><strong>${key === 'web' ? 'WebAssembly' : 'Native'}</strong><b>${n} Veyra wins</b>
  <div class="bar" aria-hidden="true">${[n, m, l].map((v, i) => `<i style="flex:${v};background:${colors[i]}"></i>`).join('')}</div>
  <small>${[n, m, l].map((value, index) => `<span style="--tone:${colors[index]}"></span>${value} ${['Veyra', 'unclear', 'Rust'][index]}`).join('')}</small></article>`
}
export const independentApps = [
  {
    id: 'leonida-drive',
    name: 'Leonida Drive',
    game: true,
    direct: 'https://leonida-drive.io/',
  },
  {
    id: 'arcade',
    name: 'Fizz Riot',
    game: true,
    genre: 'First-person arena',
    pitch:
      'Take a rooftop shortcut, duck into the vents or beat a rival to the soda machine. Play eight modes on six maps with bots or friends.',
    url: 'arcade/',
    read: 'guide/arcade.html',
  },
  {
    id: 'powder',
    name: 'Last Light',
    game: true,
    genre: 'Downhill racing',
    pitch:
      'Carve a line through the gates before the light fades. Rewind a missed turn, follow your previous tracks and save the run as a test.',
    url: 'powder/',
    read: 'powder/index.html#code',
  },
  {
    id: 'studio',
    name: 'Veyra Studio',
    launch: 'studio/start.html',
    genre: 'Game engine',
    pitch:
      'Change a level while playing. Rewind a missed jump and turn the recording into a test that runs on a laptop or in the browser.',
    url: 'studio/',
    read: 'guide/studio.html',
  },
  {
    id: 'builder',
    name: 'Veyra Build',
    genre: 'Web bundler',
    pitch:
      'Rewrite a scoring rule without losing the score. Inspect which files changed and download the working app.',
    url: 'builder/',
    read: 'guide/builder.html',
  },
  {
    id: 'rpc',
    name: 'Signal Lab',
    genre: 'Network lab',
    pitch:
      'Send a batch through three running services. Switch from JSON to binary frames and check every reply.',
    url: 'rpc/',
    read: 'guide/relay.html',
  },
  {
    id: 'meet',
    name: 'Veyra Rooms',
    genre: 'Video meetings',
    pitch:
      'Host a meeting in a browser tab. Admit a guest, share your screen or try a moving landscape in place of a camera.',
    url: 'meet/',
    read: 'guide/relay.html',
  },
]
const rel = item => item.read ?? 'case/' + item.id + '.html'
const data = s => Buffer.from(compile(s, { simd: false }).bytes).toString('base64')
export async function landing(guides = []) {
  const demos = catalog.concat(independentApps).sort((a, b) => {
    const order = [
      'leonida-drive',
      'arcade',
      'studio',
      'chess',
      'powder',
      'bulb',
      'bridge',
      'islet',
      'maze',
      'islands',
      'voice',
      'coral',
      'rpc',
      'play',
      'meet',
      'builder',
      'parallax',
      'verse',
      'rail',
      'ink',
      'deep',
      'radio',
      'wind',
      'cards',
      'orbit',
      'stack',
      'silk',
      'loom',
    ]
    const rank = x => (order.indexOf(x.id) < 0 ? 200 + x.index : order.indexOf(x.id))
    return rank(a) - rank(b)
  })
  const articles = demos
    .map(m => {
      if (m.direct)
        return `<article class="demo-entry direct-game" id="demo-${m.id}" data-type="game">
  <a href="${html(m.direct)}">
    <img alt="" width="1080" height="1040" loading="lazy" decoding="async" src="assets/${m.id}.jpg">
    <h3>${html(m.name)}</h3>
    <svg aria-hidden="true" viewBox="0 0 44 44" width="44" height="44"><circle cx="22" cy="22" r="22" fill="currentColor"/><path d="M18 14.5 30 22 18 29.5Z" fill="#171c19"/></svg>
  </a></article>`
      return `<article class="demo-entry" id="demo-${m.id}" data-type="${m.game ? 'game' : 'app'}">
  <a href="${m.launch ?? m.url + 'index.html'}"><figure><img alt="" width="1120" height="630" loading="lazy" decoding="async" src="assets/${m.id}.jpg"></figure><h3>${m.name}</h3></a>
  <p>${html(m.pitch)}</p><div class="case-link"><span>${m.genre}</span><a href="${rel(m)}" aria-label="Why Veyra for ${m.name}">Why Veyra?</a></div></article>`
    })
    .join('')
  const atlas = JSON.parse(text('results/atlas.json'))
  const examples = samples.map(({ id, name, description, Veyra, result, ...other }) => {
    if (instantiate(compile(Veyra)).call('main') !== result) throw Error(id)
    for (const [lang, ext] of Object.entries(extensions))
      file('compare/' + id + '/main.' + ext, text('examples/tour/' + id + '/main.' + ext))
    return {
      id,
      name,
      description,
      result,
      wasm: Buffer.from(compile(Veyra, { simd: false }).bytes).toString('base64'),
      listings: Object.fromEntries(
        Object.entries({ Veyra, ...other }).map(([k, v]) => [k, code(v, k)]),
      ),
    }
  })
  file('assets/terrain.vey', text('web/site/terrain.vey'))
  const terrain = compile(text('web/site/terrain.vey'))
  const pilot = text('examples/pilot.vey')
  const art = text('web/site/pilot-art.vey')
  file('assets/pilot.vey', pilot)
  file('assets/pilot-art.vey', art)
  const js = await bundle('web/site/home.mjs', {
    __TERRAIN__: JSON.stringify(Buffer.from(terrain.bytes).toString('base64')),
    __GUIDES__: JSON.stringify(guides),
    __PILOT__: JSON.stringify(data(pilot)),
    __PILOT_ART__: JSON.stringify(data(art)),
    __PILOT_SOURCE__: JSON.stringify(pilot),
    __LISTINGS__: JSON.stringify(examples),
    __EXTENSIONS__: JSON.stringify(extensions),
  })
  const info = installationInfo()
  const command = plan(info, ['veyra']).command
  const main = `<div class="frame"><section class="hero" id="teach"><div class="hero-text" id="home-text">
  <div id="home-intro"><h1>Veyra</h1>
  <p class="stretch">A high-performance, <span class="hero-word">AI-native</span> language for games and real-time apps.</p>
  <p class="sub">Fly a glider through six gates. Train a pilot on your own flight, then see how it handles a new wind.</p>
  <div class="row"><button id="launch-pilot" class="btn" aria-controls="pilot" aria-expanded="false" hidden>Fly &amp; train</button><a class="btn secondary" href="studio/start.html">Make a game</a><a class="text-link" href="lab/index.html">Playground</a></div>
  <div class="install"><button data-copy="${html(command)}" title="${html(command)}">${info.registry ? 'Copy npm command' : 'Preview npm command'} <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="7" y="7" width="11" height="11" rx="1"/><path d="M13 5V2H2v11h3"/></svg></button><a href="install/index.html">Packages · ${info.kit}</a></div>
  </div>
  </div>
  <figure id="home-island"><div class="island"><canvas id="land" role="img" aria-label="A red windmill on a chain of floating islands"></canvas><canvas id="wind" tabindex="0" role="application" aria-label="Island editor. Use the arrows to select a tile, Enter to edit, A and D to turn, Z to undo." aria-describedby="land-hint"></canvas><img id="static-isle" hidden alt="A windmill on a floating island" src="assets/island.png"></div>
  <figcaption id="wind-help"><div class="land-readout"><span id="land-hint">Click a block · Drag to turn</span><span id="blocks" aria-live="polite"></span></div>
  <div class="land-tools"><div class="land-mode" role="group" aria-label="Edit tool">
  <button data-sculpt="0" aria-pressed="true">Raise</button><button data-sculpt="1" aria-pressed="false">Lower</button><button data-sculpt="2" aria-pressed="false">Tree</button></div>
  <button id="land-undo" disabled>Undo</button><button id="land-turn">Turn</button><button id="grow">New island</button><button id="motion" aria-pressed="false">Pause</button><a href="lab/index.html#island-art">Source</a></div></figcaption></figure>
  ${flightPanel(pilot)}</section>
  <section class="focus-list" aria-label="Language features">${cards.map(([name, id, s, icon]) => `<a href="case/${id}.html">${icon}<strong>${name}</strong><p>${s}</p></a>`).join('')}</section>
  <section class="block rule" id="compare"><div class="section-top"><h2>Side by side</h2>
  <label class="example-selector">Example<select id="choose-example">${samples.map((v, i) => `<option value="${i}">${html(v.name)}</option>`).join('')}</select></label></div>
  <div class="tabs case-chooser" role="group" aria-label="Choose a program">${samples.map((v, i) => `<button data-case="${i}" aria-pressed="${!i}">${v.name}</button>`).join('')}</div>
  <p class="intro" id="question">${samples[0].description}</p>
  <div class="row runline"><button class="btn" id="execute" aria-controls="compare-view">Run Veyra</button><output class="mono" id="answer" aria-live="polite">Expected ${samples[0].result}</output><a class="text-link" id="edit" href="lab/index.html#${samples[0].id}">Edit in playground</a></div>
  <div class="run-output" id="compare-view" hidden></div>
  <div class="grid2 pair"><div class="tabs" id="choose-lang" role="group" aria-label="Compare Veyra with">${languages.map((v, i) => `<button data-lang="${v}" aria-pressed="${!i}">${v}</button>`).join('')}</div>
  <div class="slot" id="first">${examples[0].listings.Veyra}</div><div class="slot" id="second">${examples[0].listings.Rust}</div></div>
  <div class="compare-files"><a href="ten/index.html">Ten complete programs with tests</a><a id="download-vey" href="compare/${samples[0].id}/main.vey" download>Download Veyra</a><a id="edit-ts" class="text-link" hidden href="lab/index.html#ts-tour-${samples[0].id}">Run TypeScript in playground</a><a id="download-other" href="compare/${samples[0].id}/main.rs" download>Download Rust</a></div></section>
  <section id="gallery" class="rule block"><div class="heading"><h2>Demos</h2><div class="row"><span class="mono sub">${demos.filter(x => x.game).length} games · ${demos.filter(x => !x.game).length} applications</span><a class="text-link" href="ideas/index.html">30 project ideas</a><a class="text-link" href="tour/index.html">Watch 30 seconds</a></div></div>
  <div class="gallery-controls"><div class="tabs">${[
    ['all', 'All'],
    ['game', 'Games'],
    ['app', 'Applications'],
  ]
    .map(
      ([key, title]) =>
        `<button data-filter="${key}" aria-pressed="${key === 'all'}">${title}</button>`,
    )
    .join(
      '',
    )}</div><div class="row"><output class="small sub" id="matches">${demos.length} results</output><input type="search" placeholder="Find a demo" id="find-demo" aria-label="Find a demo"></div></div>
  <p id="none" hidden>No matches. <button id="clear" class="text-link">Show all demos</button></p><div class="g-wall">${articles}</div></section></div>
  <section class="news"><div class="frame block callout"><div><h2>Use it in a web app</h2><p class="intro">Keep your React components and TypeScript project. Import a Veyra file or use a ready-made module for search, charts, sprites and more.</p><div class="row"><a href="workshop/index.html" class="btn accent">Open the workshop</a><a href="guide/typescript.html" class="text-link">TypeScript guide</a></div></div>
  <div class="art"><img src="mark/vortex.svg" loading="lazy" alt="The three sails of Veyra"><a href="mark/index.html">10 motion studies</a></div></div></section>
  <section class="frame block callout" id="benchmarks"><div><h2>120 tasks against Rust</h2>
  <p class="intro">Each task runs on four inputs over 21 rounds apiece. These totals use the first random input. Switch to a different one to see which results hold up.</p>
  <div class="row"><a class="btn secondary" href="benchmarks/index.html">See every result</a><a href="benchmarks/compile.html" class="text-link">Compiler speed</a></div></div><div class="mini-score">
  ${miniScore(atlas.rows, 'web')}${miniScore(atlas.rows, 'native')}
  <small class="sub">${atlas.cpu} · 95% bootstrap intervals on paired rounds</small></div></section>`
  page('index.html', {
    title: 'Veyra',
    body: main,
    description:
      'A high-performance, AI-native programming language for browser games and real-time apps. Build block worlds, low-poly scenery and smooth terrain. Train an autopilot. Compile the same logic to WebAssembly or native code.',
    styles:
      text('web/site/home.css') + '\n' + text('web/site/pilot.css') + text('web/runs/style.css'),
    js,
  })
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await common()
  await landing()
}
