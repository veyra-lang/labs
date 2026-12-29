import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { bundle, text } from '../../tools/build.mjs'
import { file, page, code, html, common, url as site } from '../site/base.mjs'
import { compile, instantiate } from '../../src/index.mjs'
import { bindIsland, brushes, islandSource } from '../../packages/engine/island/index.mjs'
import { channels, lightingSource } from '../../packages/engine/lighting/presets.mjs'
import { buildIsland } from '../island/build.mjs'
import { recipes as villages } from '../island/recipes.mjs'
import { catalogue, areas, keyFor } from './catalog.mjs'

const readJson = path => JSON.parse(read(path, 'utf8'))
const engine = 'https://veyra-lang.github.io/engine/'
const home = 'https://github.com/veyra-lang/'
const art = 'web/covers/'
const study = readJson(art + 'light/index.json')
const book = readJson('web/cookbook/recipes.json')
const artByKey = new Map(study.effects.map(entry => [entry.id, entry]))
const recipes = catalogue(book)

function write(path, value) {
  file('cookbook/' + path, value)
}
function picture(path, expected) {
  const blob = read(art + path)
  if (expected) {
    assert.equal(expected.bytes, blob.length)
    assert.equal(createHash('sha256').update(blob).digest('hex'), expected.sha256)
  }
  write('frames/' + path, blob)
}
const villageChoices = {
  canal: {
    name: 'Canal',
    title: 'Bridge the new canal',
    alt: 'A new wooden crossing joins the two banks of the turquoise canal.',
    explanation:
      'Draw two stretches of water, then cross the channel. The bridge and both strokes undo together.',
    task: 'Cut a canal through Cala Luma, turn it south and put a bridge in front of the blue dome. Let one undo restore the village.',
    homes: 11,
    spans: 3,
  },
  garden: {
    name: 'Garden',
    title: 'Plant a courtyard',
    alt: 'Two lemon trees and a silver olive tree stand on a flower-covered plot.',
    explanation:
      'Replace the second house with a flower bed. Plant two lemon trees and an olive in the open space.',
    task: 'Turn the second cottage into a garden. Plant two lemon trees, an olive and flowers. Keep the route to the lighthouse open.',
    homes: 10,
    spans: 2,
  },
  terrace: {
    name: 'Terrace',
    title: 'Make room on the hill',
    alt: 'Sunset falls on a blue dome and an extra cottage in the hill village.',
    explanation:
      'Reshape the two houses on the hill, add a cottage and set the sun to late afternoon.',
    task: 'Reshape the two hilltop houses, add a small cottage and show the terrace in the late afternoon sun.',
    homes: 12,
    spans: 2,
  },
}
function demonstrateVillages() {
  const rows = []
  for (const [id, spec] of Object.entries(villageChoices)) {
    const source = villages.find(item => item.id === id).source
    const program = islandSource(
      source + '\n\npub fn main() -> int {\n    ' + id + '()\n    return homes\n}\n',
    )
    const result = compile(program, { metadata: true, maxBytes: 8 << 20 })
    const vm = bindIsland(instantiate(result))
    assert.equal(vm.api.main(), spec.homes)
    assert.equal(vm.s.spans, spec.spans)
    assert.equal(vm.s.problem, 0)
    if (id === 'canal') {
      assert.equal(vm.api.tile(24, 22), brushes.river)
      assert.ok(vm.a.pathAt[24 + 22 * 48] > 0)
    }
    write(id + '.vey', program)
    picture(id + '.jpg')
    rows.push({ id, source, ...spec, link: engine + 'island/?recipe=' + id })
  }
  return rows
}
function villageStage() {
  const choices = demonstrateVillages()
  return `<section class="village-demo" aria-label="Change the village">
      <div class="book-bar">
        <p class="eyebrow">Cala Luma</p>
        <div class="book-scenes" role="group" aria-label="Choose a village edit">
          ${choices.map(({ name, id }, i) => `<button type="button" aria-pressed="${i === 0}" aria-controls="edit-${id}" data-village="${id}">${name}</button>`).join('')}
        </div>
      </div>
      <div class="village">
        <div class="village-view">
          <img id="island-still" src="frames/canal.jpg" width="1440" height="900" alt="${html(choices[0].alt)}">
          <iframe title="Cala Luma village preview" id="island-view" tabindex="-1" aria-hidden="true" loading="lazy" data-page="island/index.html?detail=1&amp;recipe=canal"></iframe>
          <div class="village-buttons">
            <span id="village-status" class="eyebrow">Recorded view</span>
            <button type="button" id="village-motion" hidden>Pause</button>
          </div>
        </div>
        <div class="village-work">
          ${choices
            .map(
              (
                { id, source, link, title, alt, task, explanation, homes, spans },
                i,
              ) => `<article class="village-edit" id="edit-${id}" data-description="${html(alt)}" data-houses="${homes}" data-bridges="${spans}" ${i ? 'hidden' : ''}>
            <h2>${html(title)}</h2>
            <p class="lead">${html(explanation)}</p>
            ${code(source, 'Veyra')}
            <details class="suggestion"><summary>Try with an agent</summary>
              <p>${html(task)}</p><button class="text-link" type="button" data-copy="${html(task)}">Copy prompt</button>
            </details>
            <div class="links"><a class="btn" href="${link}">Open village <span aria-hidden="true">↗</span></a>
              <a class="text-link" href="${id}.vey" download>Full source</a></div>
          </article>`,
            )
            .join('')}
        </div>
      </div>
      <p class="island-note">The example uses the <a href="${engine}guide/island.html">island library</a>. Each download includes the library and a <code>main</code> function that counts the houses.</p>
    </section>`
}

function lighting(id) {
  const key = id.slice('lighting-'.length)
  if (!id.startsWith('lighting-') || !channels.includes(key)) return ''
  const entry = artByKey.get(key)
  for (const image of [entry.on, entry.off]) picture('light/' + image.file, image)
  const src = lightingSource({ preset: 'honey', values: { [key]: 1 } })
  const frame = instantiate(compile(src, { fuel: 4096, simd: false, maxBytes: 131072 }))
  frame.call('frame', 0.5)
  assert.equal(frame.exports[key].value, 1)
  write(id + '.vey', src)
  const image = (obj, side) =>
    `<img alt="${html(entry.name)} ${side}" class="${side}" width="${study.width}" height="${study.height}" loading="lazy" decoding="async" data-src="frames/light/${obj.file}">`
  return `<figure class="frame-pair">
    <div class="comparison" style="--wipe:50%">
      ${image(entry.on, 'on')}${image(entry.off, 'off')}
      <span class="wipe-line" aria-hidden="true">↔</span>
      <input type="range" min="0" max="100" value="50" aria-label="${html(entry.name)} comparison divider" aria-valuetext="Half off, half on">
    </div>
    <figcaption><span>Off</span> <span>Honey hour · Cinema · 0.50 s</span> <span>On</span></figcaption>
    <p>Open the lighting program below. In <code>state ${key} = 1.0</code>, set the value to <code>0.0</code> for the view on the left.</p>
    <a class="text-link" href="${id}.vey" download>Download the lighting program</a>
  </figure>`
}
const guides = {
  moonwheel: ['wheel', 'A mouse in a baker’s coat balances on a wheel of cheese.'],
  'independent-looks': ['wheel', 'Mimo and the original cheese finish.'],
  'real-debris': ['islands', 'The floating islands before the blast.'],
  crater: ['islands', 'The islands in free build.'],
  'arcade-spawns': ['arcade', 'The first-person game map in Fizz Riot.'],
  snow: ['powder', 'A downhill ski course in Last Light.'],
  'order-query': ['ledger', 'An interpreted question beside the orders it selects.'],
  'order-totals': ['ledger', 'An order summary in Ledger.'],
  'terrain-chunks': ['islet', 'A coastal terrain after a sculpting pass.'],
  'bridge-failure': ['bridge', 'A suspended bridge under load.'],
}
function sample(row) {
  const img = guides[row.id]
  if (img)
    return `<img loading="lazy" decoding="async" class="example-view" width="1280" height="800" alt="${html(img[1])}" src="../assets/${img[0]}.jpg">`
  return lighting(row.id)
}
function recipe(row) {
  const path = row.path.startsWith('engine:') ? engine + row.path.slice(7) : '../' + row.path
  const source = home + row.repo + '/blob/main/' + row.file
  return `<details class="recipe" id="${row.id}" data-area="${row.area}" data-keywords="${html(keyFor(row))}">
    <summary>
      <span class="recipe-area">${areas[row.area]}</span>
      <span class="recipe-title">${html(row.title)}</span>
      <span aria-hidden="true" class="recipe-toggle"></span>
    </summary>
    <div class="instructions">
       <div class="purpose">
         <p>${html(row.outcome)}</p>
         ${sample(row)}
         <div class="links">
           <a class="btn secondary" href="${html(path)}">${row.path.includes('guide/') ? 'Read guide' : 'Open example'} <span aria-hidden="true">↗</span></a>
           <a class="text-link" href="${source}">Source</a>
           <button type="button" class="text-link" data-copy="${site}cookbook/#${row.id}">Copy link</button>
         </div>
         <aside class="task">
           <div><h3>For an agent</h3><button class="text-link" type="button" data-copy="${html(row.prompt)}">Copy prompt</button></div>
           <p>${html(row.prompt)}</p>
         </aside>
       </div>
       <div class="observations">
         <h3>Check the result</h3>
         <p>${html(row.evidence)}</p>
         <details class="command">
           <summary>Repeat the check</summary>
           <p>Run from <a href="${home + row.repo}">veyra-lang/${row.repo}</a> with the development dependencies installed.</p>
           ${code(row.command, 'Terminal')}
         </details>
         <div class="scope"><h3>What to watch for</h3><p>${html(row.scope)}</p></div>
       </div>
    </div>
  </details>`
}

export async function buildCookbook() {
  const product = await buildIsland('docs/cookbook')
  assert.ok(product.inputs.every(p => !p.endsWith('/prompts.mjs')))
  assert.ok(!product.html.includes('Copy prompt'))
  const groups = Object.entries(areas)
    .map(([id, name]) => {
      const count = recipes.filter(x => x.area === id).length
      return `<option value="${id}">${html(name)} (${count})</option>`
    })
    .join('')
  const description = 'Try a change in a running scene, then find the code and tests behind it.'
  const body = `<div class="frame book">
      <header class="book-heading"><h1>Cookbook</h1>
        <a class="text-link" href="#recipes">Browse ${recipes.length} recipes ↓</a></header>
      ${villageStage()}
      <section id="recipes" aria-labelledby="book-list-title">
        <header class="book-filter">
          <h2 id="book-list-title">Find a recipe</h2>
          <div class="book-search">
            <label><span>Search</span><input id="book-find" type="search" autocomplete="off" placeholder="Jump, shadows, workers…"></label>
            <label><span>Topic</span><select id="book-area"><option value="">All topics</option>${groups}</select></label>
          </div>
        </header>
        <div class="book-status"><output id="recipe-count" aria-live="polite">${recipes.length} recipes</output><button type="button" class="text-link" id="all-recipes" hidden>Clear filters</button></div>
        <div class="book-results">${recipes.map(recipe).join('')}</div>
        <p hidden id="no-recipe">No matches. Try a shorter word or clear the filters.</p>
        <nav class="book-pages" aria-label="Recipe results" hidden>
          <button type="button" class="text-link" id="prior-list">← Previous</button>
          <span id="book-page"></span>
          <button type="button" class="text-link" id="next-list">Next →</button>
        </nav>
        <footer class="book-foot"><a class="text-link" href="../guide/index.html">Language guide</a>
          <a class="text-link" href="${engine}guide/">Engine manual</a>
          <a class="text-link" href="index.json" download>Recipe index · JSON</a></footer>
      </section>
    </div>`
  const index = recipes.map(r => ({
    ...r,
    url: r.path.startsWith('engine:') ? engine + r.path.slice(7) : site + r.path,
    source: home + r.repo + '/blob/main/' + r.file,
  }))
  write('index.json', JSON.stringify(index, null, 2) + '\n')
  page('cookbook/index.html', {
    title: 'Cookbook',
    description,
    body,
    cls: 'recipes-page',
    active: 'Guide',
    styles: text('web/cookbook/style.css'),
    js: await bundle('web/cookbook/controls.mjs'),
    localFrames: true,
  })
  console.log(
    recipes.length,
    'recipes,',
    villages.length,
    'village builds and',
    channels.length,
    'lighting programs',
  )
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await common()
  await buildCookbook()
}
