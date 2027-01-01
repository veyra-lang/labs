import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync as read } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { collection, compile, instantiate, version } from '../../src/index.mjs'
import { page, file, html, code, number, repo } from '../site/base.mjs'
import { bundle, text } from '../../tools/build.mjs'

const links = [
  ['spawn_1024', 'First wave'],
  ['steady_08', 'Move'],
  ['burst_32768', 'Large burst'],
  ['wave_expired', 'Expire'],
  ['full', 'Full'],
  ['reject_full', 'Reject'],
  ['clear_retained', 'Clear'],
  ['reset', 'Reset'],
  ['after_gc', 'Collect'],
  ['regrow_2049', 'Reuse'],
]
const names = {
  veyra: 'Veyra native',
  'veyra-wasm': 'Veyra Wasm',
  'rust-wasm': 'Rust Wasm',
  typescript: 'TypeScript',
  python: 'Python',
}
function laneName(row) {
  return names[row.id] ?? row.name
}
function profiles(data) {
  return data.lanes.map(item => {
    const policies = ['fixed', 'grow'].map(mode => {
      const profile = item.profiles[mode]
      const peak = profile.peakProcessBytes
      const trials = [
        peak,
        ...data.comparisons.map(
          run => run.variants.find(x => x.lane === item.id && x.mode === mode).peakProcessBytes,
        ),
      ]
      return {
        label: mode === 'fixed' ? 'Fixed' : 'Growing',
        samples: profile.frames.map(
          ({
            name,
            liveBytes,
            capacityBytes,
            rssBytes,
            rssBytesRange,
            live,
            accepted,
            linearBytes,
          }) => ({
            name,
            live,
            liveBytes,
            capacityBytes,
            rssBytes,
            rssBytesRange,
            accepted,
            linearBytes,
          }),
        ),
        trials,
      }
    })
    return {
      id: item.id,
      name: laneName(item),
      domain: item.domain,
      storage: item.storage,
      policies,
    }
  })
}
function cite(doc, keys) {
  return keys
    .map(k => {
      const link = doc.sources[k]
      assert.ok(link?.url?.startsWith('https://'), k)
      return `<a href="${html(link.url)}" title="${html(link.locator || link.title)}">${html(link.shortLabel || link.title)}</a>`
    })
    .join(' · ')
}
function compare(doc) {
  const cards = doc.sections.map(
    ({ id, title, columns }, i) => `<div data-sheet="${id}" ${i ? 'hidden' : ''}>
    <h3>${html(title)}</h3>
    <dl class="decisions">
      ${columns
        .map(key => {
          const item = doc.columns.find(column => column.id === key)
          return `<div><dt>${html(item.question)}</dt>${doc.rows.map((row, index) => `<dd data-owner="${row.id}" ${index === 0 || row.id === 'rust' ? '' : 'hidden'}><b>${html(row.name)}</b>${html(row[key])}</dd>`).join('')}</div>`
        })
        .join('')}
    </dl>
    <div class="rule-sources">${doc.rows
      .map(
        (
          row,
          index,
        ) => `<p data-owner="${row.id}" ${index === 0 || row.id === 'rust' ? '' : 'hidden'}>
      <strong>${html(row.name)}</strong> ${cite(doc, row.sourcesBySection[id])}</p>`,
      )
      .join('')}</div>
    </div>`,
  )
  return `<section class="pool-chapter" id="choices">
    <h2>Which memory model fits?</h2>
    <p>Each column follows one implementation. The tables above cover the ten measured configurations. The other entries here describe documented behaviour.</p>
    <div class="pick-two">${['First implementation', 'Compare with']
      .map(
        (label, i) => `<label>${label}
      <select id="side-${i}">${doc.rows.map(row => `<option value="${row.id}" ${row.id === (i ? 'rust' : 'veyra') ? 'selected' : ''}>${html(row.name)}</option>`).join('')}</select>
      <span class="model-context" id="context-${i}">${html(doc.rows.find(r => r.id === (i ? 'rust' : 'veyra')).context)}</span></label>`,
      )
      .join('')}</div>
    <div class="model-switch" role="group" aria-label="Comparison topic">${doc.sections.map(({ id }, i) => `<button data-section="${id}" aria-pressed="${i === 0}">${['Lifetime', 'During a frame', 'Concurrency', 'Where it fits'][i]}</button>`).join('')}</div>
    <div class="pairwise">${cards.join('')}</div>
    <details class="all-decisions"><summary>Read all ${doc.rows.length} profiles</summary>
      ${doc.rows
        .map(
          row => `<details><summary>${html(row.name)}</summary><p>${html(row.context)}</p>
       <dl>${doc.columns.map(field => `<dt>${html(field.label)}</dt><dd>${html(row[field.id])}</dd>`).join('')}</dl>
       <p>${cite(doc, row.sources)}</p></details>`,
        )
        .join('')}
    </details>
  </section>`
}

function memoryDetails(doc) {
  const local = doc.localBuffers
  const views = doc.borrowedView
  const actual = doc.example.checks
  const source = text(local.path)
  const arena = instantiate(compile(source))
  const area = arena.manifest.footprint
  assert.equal(area.payload, local.persistentBytes)
  assert.equal(area.scratch, local.temporaryBytes)
  assert.equal(local.sharedBytes + local.callerBytes, area.scratch)
  assert.equal(local.sharedBytes * 2 + local.callerBytes, local.separateBytes)
  assert.equal(arena.call('main', local.argument), local.result)
  const occupied = arena.arrays.hud[0]
  const duplicates = arena.arrays.hud[1]
  assert.equal(occupied * 1000 + duplicates, local.result)
  file('benchmarks/arena.vey', source)
  const packet = `buffer packetBytes: byte[16]
list particles: int[] limit 32768
list scores: int[] limit 1024

pub fn beginLevel() {
    particles.push(1)
    scores.push(42)
}

pub fn setPoints(n: int) {
    scores[0] = n
}`
  const vm = instantiate(compile(packet))
  const key = vm.manifest.collections.find(item => item.name === 'scores').storage
  const particles = collection(vm, 'particles')
  const scores = collection(vm, 'scores')
  const packetBytes = vm.manifest.arrays.find(d => d.name === 'packetBytes')
  assert.deepEqual(
    { expression: packetBytes.ty, storage: packetBytes.storage, bytes: packetBytes.bytes },
    actual.views.packet,
  )
  assert.ok(vm.arrays.packetBytes instanceof Uint8Array)
  vm.call('beginLevel')
  function at(score, reserve, action) {
    if (reserve) assert.ok(particles.reserve(reserve))
    if (score !== 42) vm.call('setPoints', score)
    const view = vm.arrays[key]
    assert.equal(scores.at(0), score)
    assert.equal(view[0], score)
    return { action, score, start: view.byteOffset, total: view.buffer.byteLength }
  }
  const snapshots = [
    at(42, 0, 'Start'),
    at(43, views.firstReserve, 'Reserve ' + number(views.firstReserve)),
    at(44, views.secondReserve, 'Reserve ' + number(views.secondReserve)),
  ]
  const [a, b, c] = snapshots
  assert.equal(a.total, b.total)
  assert.deepEqual([a.start, b.start], actual.views.offsetChange)
  assert.equal(a.total, actual.views.initialBytes)
  assert.equal(c.total, actual.views.afterGrowthBytes)
  assert.ok(c.total > b.total && a.start !== b.start)
  file('benchmarks/views.vey', packet + '\n')
  return `<details id="reuse">
      <summary>${html(local.title)}</summary>
      <p>${html(local.purpose)} With seed ${number(local.argument)}, the first counts ${number(occupied)} occupied cells and the second finds ${number(duplicates)} repeat hits.</p>
      <p>${html(local.explanation)}</p>
      <div class="table-wrap">
        <table><thead><tr><th>Array</th><th>Bytes</th><th>While counting cells</th><th>While counting hits</th></tr></thead>
        <tbody>
         <tr><th scope="row">Display</th><td>${number(area.payload)}</td><td>Kept</td><td>Kept</td></tr>
         <tr><th scope="row">Frame</th><td>${number(local.callerBytes)}</td><td>In use</td><td>In use</td></tr>
         <tr><th scope="row">Helper</th><td>${number(local.sharedBytes)}</td><td>Heat map</td><td>Hit counts</td></tr>
        </tbody></table>
      </div>
      <p>The temporary arrays take ${number(area.scratch)} bytes. Giving both helpers separate space would take ${number(local.separateBytes)}. ${html(local.limit)}</p>
      <p class="references"><a href="arena.vey" download>Download the arena</a> · ${cite(doc, local.sources)}</p>
    </details>
    <details id="relocate">
      <summary>${html(views.title)}</summary>
      <p>${html(views.setup)} Reserve space in the first list, then write a new score to the second.</p>
      <div class="table-wrap"><table>
      <thead><tr><th>Particles</th><th>Score</th><th>First score byte</th><th>Wasm bytes</th></tr></thead>
      <tbody>${snapshots.map(row => `<tr><th scope="row">${row.action}</th><td>${row.score}</td><td>${number(row.start)}</td><td>${number(row.total)}</td></tr>`).join('')}</tbody></table></div>
      <p>The score moved from byte ${a.start} to byte ${b.start} even though the module still used ${number(a.total)} bytes. A view of the old location can now read particle data. ${html(views.action)}</p>
      ${code(packet, 'Veyra')}
      <p>${html(views.limit)} The packet stores one byte per element. A load in Veyra produces an integer. Pick the host array type from <code>storage ?? ty</code> and check the byte length before reading.</p>
      <p class="references"><a href="views.vey" download>Download the example</a> · ${cite(doc, views.sources)}</p>
    </details>`
}

function example(doc) {
  const src = doc.example.source
  const mod = compile(src, { tests: true })
  const vm = instantiate(mod)
  assert.equal(vm.call('main'), doc.example.expectedReturn)
  // Match the CLI and playground. Every test starts with empty lists.
  for (const test of vm.manifest.tests) instantiate(mod).call(test.name)
  file('benchmarks/pool.vey', src)
  return `<section class="pool-chapter">
    <h2>What happens to the ninth spark?</h2>
    <div class="spark-example"><div>
      <p>${html(doc.example.explanation)}</p>
      <div class="spark-grid" aria-hidden="true">${'<i></i>'.repeat(6)}<i class="idle"></i><i class="idle"></i></div>
      <p class="small">Six sparks have two spare slots. A burst needs three.</p>
      <a class="text-link" href="pool.vey" download>Program with tests</a>
      <details><summary>Try with an agent</summary><p>${html(doc.prompt)}</p>
      <button data-copy="${html(doc.prompt)}" class="text-link">Copy prompt</button></details>
    </div>${code(doc.example.excerpt, 'Veyra')}</div>
  </section>`
}
export async function buildPools() {
  // The published decision tables describe this exact historical recording.
  // Keep their observations independent of later compiler measurements.
  const raw = read('bench/memory-lab/history/pools-0.2.1.json')
  const trial = JSON.parse(raw)
  const doc = JSON.parse(text('bench/memory-lab/decisions.json'))
  const ref = doc.measurements
  assert.equal(doc.languageVersion, '0.2.1')
  assert.equal(trial.build.versions.veyra, 'Veyra ' + doc.languageVersion)
  assert.equal(
    createHash('sha256').update(read('bench/memory-lab/history/pools-0.2.1.csv.gz')).digest('hex'),
    trial.raw.sha256,
  )
  assert.equal(ref.sha256, createHash('sha256').update(raw).digest('hex'))
  assert.equal(ref.compilerWasm, trial.build.compiler.wasm)
  assert.equal(doc.rows.length, 16)
  assert.equal(new Set(doc.rows.map(row => row.id)).size, 16)
  assert.equal(doc.columns.length, 12)
  const units = profiles(trial)
  const events = trial.events
  const pageLinks = links.map(([id, label]) => {
    const index = events.findIndex(row => row.name === id)
    assert.ok(index >= 0)
    return { id, index, label }
  })
  const snapshot = {
    units,
    steps: pageLinks,
    context: Object.fromEntries(doc.rows.map(row => [row.id, row.context])),
  }
  const pjs = await bundle('web/benchmarks/pools-client.mjs', {
    __STUDY__: JSON.stringify(snapshot),
  })
  file('benchmarks/memory-study.json', raw)
  file('benchmarks/memory-decisions.json', JSON.stringify(doc, null, 2) + '\n')
  file('benchmarks/pools.js', pjs)
  const body = `<article class="frame pool-study">
      <nav class="crumb"><a href="index.html">Benchmarks</a><a href="memory.html">Memory tools</a><a href="#choices">Compare memory models</a></nav>
      <h1>Memory per burst</h1>
      <p class="intro">Recorded with Veyra ${html(doc.languageVersion)}. The live examples use Veyra ${html(version)}. The same pool fills, empties and fills again. Reserve all ${number(trial.limit)} slots up front, or grow the pool when space runs out.</p>
      <section id="pool-run" aria-labelledby="run-title">
        <h2 class="plot-title" id="run-title">Follow one recording</h2>
        <div class="plot-tools">
          <label>Implementation<select id="lane">${units.map(row => `<option value="${row.id}">${html(row.name)}</option>`).join('')}</select></label>
          <label>Measure<select id="measure"><option value="capacityBytes">Reserved particle space</option><option value="rssBytes">Resident process memory</option><option value="liveBytes">Live particle data</option><option value="linearBytes">Wasm linear memory</option></select></label>
          <label>Unit<select id="unit"><option value="bytes">Bytes</option><option value="mib">MiB</option></select></label>
        </div>
        <div class="storage-grid">
          <div class="plot">
            <div class="legend"><span>Fixed</span><span>Growing</span></div>
            <b id="peak-value"></b><svg id="step-plot" viewBox="0 0 760 244" preserveAspectRatio="none" role="img" aria-label="Storage at 44 consecutive checkpoints"></svg>
            <input id="seek" type="range" min="0" max="${events.length - 1}" value="2" step="1" aria-label="Checkpoint">
            <div class="axis"><span>Start</span><span>Checkpoint <span id="event-number">3</span> of ${events.length}</span><span>End</span></div>
          </div>
          <div class="pool-focus" aria-live="polite">
            <div id="event-name" class="eyebrow">First wave</div>
            <p id="live-count">1,024 particles</p>
            <div class="pool-values"><p>Fixed<strong id="fixed">4,194,400 B</strong></p><p>Growing<strong id="grow">32,768 B</strong></p></div>
            <p id="difference">The growing pool reserves 4,161,632 fewer bytes.</p>
          </div>
        </div>
        <div class="checkpoints" role="group" aria-label="Go to a checkpoint">
          ${pageLinks.map(({ index, label }) => `<button type="button" data-index="${index}" aria-pressed="${index === 2}">${html(label)}</button>`).join('')}
        </div>
        <p id="reading" class="reading">Each live particle holds ${trial.objectBytes} bytes. Reserved slots include space for the next burst. The operating system can delay supplying actual pages until the program touches them.</p>
      </section>
      <section class="pool-chapter">
        <h2>Same input, ten configurations</h2>
        <p>Choose an implementation in the table to follow it in the chart. The final two columns show the median peak of the entire process over seven fresh launches, regardless of the selected checkpoint.</p>
        <div class="table-wrap" tabindex="0" role="region" aria-label="Fixed and growing pools by runtime">
          <table><thead><tr><th>Implementation</th><th id="current-heading" colspan="2">Reserved bytes at first wave</th><th colspan="2">Process peak</th></tr>
          <tr><th scope="col">Runtime</th><th scope="col">Fixed</th><th scope="col">Growing</th><th scope="col">Fixed</th><th scope="col">Growing</th></tr></thead>
          <tbody id="pool-table">${units
            .map(
              ({
                id,
                name,
                policies,
              }) => `<tr data-row="${id}"><th scope="row"><button data-lane="${id}">${html(name)}</button></th>
          ${policies.map(p => `<td>${number(p.samples[2].capacityBytes)} B</td>`).join('')}${policies.map(p => `<td>${number(p.trials[0].median)} B</td>`).join('')}</tr>`,
            )
            .join('')}</tbody></table>
        </div>
        <p class="reading">${html(ref.controlsNote)}</p>
        <details id="trials"><summary>How much did the peaks vary?</summary>
          <p>Compare the same implementation across three complete series. Each series starts a fresh process seven times for each policy. Ordering is fixed by a seed. The two controls ran first.</p>
          <div class="table-wrap"><table><thead><tr><th id="series-title">Peak</th><th>Fixed</th><th>Growing</th></tr></thead><tbody id="peak-compare"></tbody></table></div>
          <p id="storage-note"></p>
        </details>
      </section>
      ${example(doc)}
      ${compare(doc)}
      <section class="pool-chapter">
        <h2>Choosing a layout</h2>
        ${memoryDetails(doc)}
        ${doc.decisions
          .map(
            t => `<details><summary>${html(t.title)}</summary><p>${html(t.action)} ${html(t.tradeoff)}</p>
          <p>${html(t.check)}</p><p class="references">${cite(doc, t.sources)}</p></details>`,
          )
          .join('')}
        <details><summary>Terms in the tables</summary><dl>${doc.terms.map(item => `<dt>${html(item.label)}</dt><dd>${html(item.definition)}</dd>`).join('')}</dl></details>
      </section>
      <section class="pool-chapter" id="evidence">
        <h2>Reproduce the observations</h2>
        <p>${number(ref.checkpoints)} checkpoints in ${number(ref.processes)} fresh processes. Measurements include native applications, virtual machines and host processes. Their startup footprints differ. The same bytes must represent the same particles in every run.</p>
        <p>${html(doc.measurementExplanation)}</p>
        <p class="pool-foot"><a href="../guide/memory-study.html">Study and limits</a>
          <a href="${repo}/tree/main/bench/memory-lab">Bench sources</a>
          <a href="memory-study.json" download>Observations</a>
          <a href="memory-decisions.json" download>Profiles with sources</a>
          <a href="${repo}/blob/main/bench/memory-lab/history/pools-0.2.1.csv.gz">Raw trial file</a></p>
      </section>
    </article>`
  page('benchmarks/pools.html', {
    title: 'Memory per burst',
    description:
      'Compare reserved and live data, resident memory and process peaks while a particle pool fills and empties.',
    active: 'Benchmarks',
    body,
    styles: text('web/benchmarks/pools.css'),
    head: '<script src="pools.js" defer></script>',
  })
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildPools()
