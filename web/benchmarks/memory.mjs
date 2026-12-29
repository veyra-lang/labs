import { fileURLToPath } from 'node:url'
import { compile, instantiate } from '../../src/index.mjs'
import { code, file, html, number, page, repo } from '../site/base.mjs'
import { text, bundle } from '../../tools/build.mjs'
import assert from 'node:assert/strict'

export async function buildMemory() {
  const raw = text('results/memory.json')
  const { tests, when, cpu, node, os } = JSON.parse(raw)
  const native = JSON.parse(text('results/native-memory.json'))
  const source =
    text('examples/grow.vey').trimEnd() +
    '\n\npub fn clear() {\n    readings.clear()\n    report.clear()\n}\n'
  const { bytes, manifest } = compile(source, { simd: false, file: 'readings.vey' })
  const vm = instantiate({ bytes, manifest })
  assert.equal(vm.exports.memory.buffer.byteLength, 0)
  assert.equal(vm.call('main', 100001), 99999)
  const high = vm.exports.memory.buffer.byteLength
  vm.call('clear')
  assert.equal(vm.exports.memory.buffer.byteLength, high)
  assert.equal(high, manifest.growth.maximumPages * 65536)
  const unique = new Set()
  for (const sample of tests) {
    assert.ok(!unique.has(sample.name))
    unique.add(sample.name)
    assert.ok(sample.measurements.length > 1 && sample.operations > 0)
    assert.deepEqual(sample.measurements.at(-1), sample.after)
    for (const key of ['rss', 'heapUsed', 'external', 'arrayBuffers']) {
      assert.equal(sample.delta[key], sample.after[key] - sample.before[key])
      for (const row of sample.measurements)
        assert.ok(Number.isSafeInteger(row[key]) && row[key] >= 0)
    }
  }
  const game = tests.findIndex(t => t.name.startsWith('Rewind an arena'))
  assert.ok(game >= 0)
  const js = await bundle('web/benchmarks/memory-client.mjs', {
    __MEMORY_DATA__: JSON.stringify({
      tests,
      game,
      wasm: Buffer.from(bytes).toString('base64'),
      fields: manifest.collections.map(({ count, room }) => ({ count, room })),
      pages: manifest.growth.maximumPages,
    }),
  })
  const titles = [
    'Integer additions',
    'Packed flags',
    'Filter one million rows',
    'Voxel meshes',
    'Local classifier',
    'Fluid dynamics',
    'Rewind history',
    'Live edits',
    'Fresh instances',
    'UI subscriptions',
    'Growing lists',
    'Arena replay',
    'Compare two runs',
  ]
  assert.equal(titles.length, tests.length)
  const stable = tests.filter(t => t.delta.arrayBuffers === 0).length
  const body = `<article class="frame memory">
    <a class="text-link" href="index.html">All benchmarks</a>
    <h1>Where the bytes go</h1>
    <p class="intro">Grow a list, empty it and start again. The grid reads the memory of a WebAssembly program running in this tab.</p>
    <p><a class="text-link" href="pools.html">See the same particle burst in ten runtimes</a></p>
    <section class="live">
      <div>
        <label for="readings">Requested readings</label>
        <output id="quantity" for="readings">0</output>
        <input id="readings" type="range" min="0" max="100001" value="0">
        <div class="presets">
          <button data-rows="1">Add one</button>
          <button data-rows="20000">20,000</button>
          <button data-rows="100001">Exceed the limit</button>
        </div>
        <div class="presets">
          <button id="empty">Empty both</button>
          <button id="renew">New instance</button>
        </div>
        <p id="effect" role="status">No pages yet.</p>
      </div>
      <div class="map">
        <div class="map-head"><b id="pageCount">0 pages</b><span id="allocated">0 bytes</span></div>
        <div class="page-list" aria-hidden="true" id="pageList"></div>
        <dl class="legend">
          <div><dt><i class="used"></i>In use</dt><dd id="payload">0 B</dd></div>
          <div><dt><i class="spare"></i>Reserved in the list and text</dt><dd id="spare">0 B</dd></div>
          <div><dt><i class="slack"></i>Rest of allocated pages</dt><dd id="slack">0 B</dd></div>
        </dl>
        <p class="muted" id="breakdown"></p>
        <p class="muted">Each square holds 64 KiB. Each row inside it represents 8 KiB. Outlined squares have not been allocated. The grid groups bytes by use, independent of their addresses.</p>
      </div>
    </section>
    <p>A reading is a four-byte integer. The label uses UTF-8. Both start with zero capacity. A write can add a whole page. Emptying a list keeps that space available for the next update. A new instance starts without the old pages. When the browser releases the old allocation depends on its garbage collector.</p>
    <p>These counts describe the module's linear memory. JavaScript objects, compiled code, scalar state, graphics memory and the browser process have other costs.</p>
    <details><summary>Inspect the exact program</summary>${code(source, 'readings.vey')}<div class="download"><a href="readings.vey" download>Veyra source</a><a href="readings.wasm" download>WebAssembly · ${number(bytes.length)} B</a></div></details>
    <section class="recorded">
      <h2>After repeated use</h2>
      <p>These samples came from ${html(cpu)}, ${html(os)}, Node ${html(node)} on ${html(when.slice(0, 10))}. Each test warms up, records a baseline, runs a batch and requests garbage collection before sampling again.</p>
      <div class="selectors">
        <label>Workload<select id="workload">${tests.map((t, i) => '<option value="' + i + '"' + (i === game ? ' selected' : '') + '>' + html(titles[i]) + '</option>').join('')}</select></label>
        <label>Counter<select id="counter">
          <option value="rss">Resident process memory</option>
          <option value="heapUsed">Used JavaScript heap</option>
          <option value="arrayBuffers">ArrayBuffer storage</option>
          <option value="external">External memory</option>
        </select></label>
      </div>
      <p class="sample-name" id="sampleName"></p>
      <div class="stats" aria-live="polite">
        <div>Before<b id="before"></b></div><div>After<b id="after"></b></div><div>Change<b id="delta"></b></div>
      </div>
      <figure><svg id="trend" aria-hidden="true"></svg><figcaption id="caption"></figcaption></figure>
      <p id="meaning"></p>
      <details><summary>Inspect each sample in bytes</summary><table><thead><tr><th>Batch</th><th>Recorded bytes</th><th>Change from start</th></tr></thead><tbody id="samples"></tbody></table></details>
      <p>${stable} of ${tests.length} tests finished with the same ArrayBuffer count in bytes as at the start. The process also keeps memory for compiled code and allocation caches. A flat trace alone cannot establish that a program is free of leaks.</p>
      <p>In a separate native test, ${html(native.tool)} reported <strong>${number(native.leakedBytes)} leaked bytes</strong> after ${number(native.instances)} lifetimes. Each instance grew a list to ${number(native.dynamic.listLimit)} elements, reset it to zero bytes, grew it again and freed the state.</p>
      <div class="download"><a href="memory.json" download>Raw samples</a><a href="native-memory.json" download>Native result</a><a href="${repo}/blob/main/tools/stress.mjs">Driver</a><a href="../guide/collections.html">Collections</a></div>
    </section>
  </article>`
  file('benchmarks/readings.vey', source)
  file('benchmarks/readings.wasm', bytes)
  file('benchmarks/memory.json', raw)
  file('benchmarks/native-memory.json', text('results/native-memory.json'))
  page('benchmarks/memory.html', {
    title: 'Memory use',
    description:
      'Watch a Veyra list grow in your tab and inspect measured memory trends for thirteen workloads.',
    active: 'Benchmarks',
    body,
    styles: text('web/benchmarks/memory.css'),
    js,
  })
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildMemory()
