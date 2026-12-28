import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { compile, version } from '../../src/index.mjs'
import { code, file, html, page, repo } from '../site/base.mjs'
import { text, bundle } from '../../tools/build.mjs'
import { fixtures } from '../../bench/idioms/measure.mjs'

const style = `.bits{padding-block:52px 80px}
.bits h1{font-size:clamp(40px,6.3vw,96px);max-width:16ch;letter-spacing:-.063em}
.bits h2{font-size:clamp(25px,2.4vw,36px);margin:26px 0 12px}
.bits-grid{display:grid;grid-template-columns:1.55fr 1fr;gap:7%;margin:32px 0}
.bits-grid>section{min-width:0}
.bits p{line-height:1.65;max-width:67ch;margin:12px 0}
.bits label{display:grid;gap:6px;max-width:100%;margin-bottom:20px}
.bits select{width:100%;font-size:16px}
.bits #feedback,.bits #check{font-size:14px;color:var(--sub)}
.bits #verdict{font-weight:800}
.bits #times{list-style:none;padding:0}
.bits #times li{display:grid;grid-template-columns:1fr auto;align-items:end;gap:8px 14px;padding-block:10px;font-size:clamp(15px,1.3vw,20px)}
.bits #times strong{font:500 clamp(13px,1.35vw,20px) var(--mono)}
.bits #times li div{grid-column:1/-1;background:var(--hair);height:12px}
.bits #times i{display:block;height:100%}
.bits summary{font-weight:800;cursor:pointer;padding:14px 0}
.bits .snippet{margin-top:0}
@media(max-width:850px){.bits-grid{grid-template-columns:minmax(0,1fr);gap:4px}.bits{padding-top:27px}}
`
export async function buildBits() {
  const raw = text('results/idioms.json')
  const {
    rust,
    rows,
    expected,
    rounds,
    ms,
    when,
    cpu,
    node,
    compiler,
    veyraHash,
    rustHash,
    sourceHash,
    driverHash,
    version: tag,
  } = JSON.parse(raw)
  const source = text('bench/idioms/ones.vey'),
    opponent = text('bench/idioms/ones.rs')
  const v = compile(source, { simd: true, metadata: false })
  const bytes = Buffer.from(rust, 'base64')
  const hash = s => createHash('sha256').update(s).digest('hex')
  assert.equal(tag, version)
  assert.equal(hash(v.bytes), veyraHash, 'Rebuild the bit counting comparison')
  assert.equal(hash(bytes), rustHash)
  assert.equal(hash(opponent), sourceHash)
  assert.equal(hash(text('bench/idioms/measure.mjs')), driverHash)
  assert.equal(rows.length, 5)
  for (const row of rows) {
    const values = [...row.samples].sort((a, b) => a - b)
    assert.equal(values.length, rounds)
    assert.ok(values.every(v => v > 0))
    assert.equal(values[rounds >> 1], row.median)
  }
  const inputs = JSON.parse(text('bench/atlas/generated/fixtures.json')).map(v => ({
    a: v.a,
    results: v.results.slice(0, 11),
  }))
  const vy = new WebAssembly.Instance(new WebAssembly.Module(v.bytes)).exports
  const rs = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports
  for (const fixture of fixtures(inputs)) {
    new Int32Array(vy.memory.buffer, 0, 4096).set(fixture.words)
    new Int32Array(rs.memory.buffer, rs.input(), 4096).set(fixture.words)
    for (const f of [vy.scan, rs.scan, rs.idiom, rs.packed, rs.unrolled])
      assert.equal(f(), fixture.expected)
  }
  assert.equal(expected, inputs.at(-1).results[10])
  const caption = 'Recorded · ' + cpu + ' · Node ' + node
  const js = await bundle('web/benchmarks/bits-client.mjs', {
    __RECORDED__: JSON.stringify({
      caption,
      report: { rows, expected, rounds, ms },
      inputs,
      rust,
      veyra: Buffer.from(v.bytes).toString('base64'),
    }),
    __DRIVER__: JSON.stringify(await bundle('web/benchmarks/bit-worker.mjs')),
  })
  const body = `<article class="frame bits">
    <a class="text-link" href="index.html">All 120 benchmarks</a>
    <h1>Count the same bits five ways</h1>
    <p class="intro">One Veyra loop and four Rust functions count the ones in 4,096 binary numbers. For example, 13 is written as 1101 and contributes three ones. All five programs run as WebAssembly.</p>
    <div class="bits-grid">
      <section><h2>Time per call</h2>
      <p class="small" id="caption">${html(caption)}</p>
      <ol id="times"></ol>
      <p id="verdict"></p><p id="check"></p></section>
      <section><h2>Run it here</h2>
      <label>Choose the numbers<select id="input">
        <option>Atlas · values from 0 to 255</option>
        <option>One bit set in each number</option>
        <option>Positive and negative numbers</option>
        <option>Every bit set</option>
      </select></label>
      <div class="row"><button id="run" class="btn">Run in this browser</button><button id="cancel" class="text-link" hidden>Stop</button><button class="text-link" id="baseline">Restore recorded run</button></div>
      <p id="feedback" role="status"></p>
      <p>Shorter is faster. A nanosecond is a billionth of a second. Each measurement averages many calls, so the interval exceeds the clock resolution.</p>
      <p>Browser runs use 20 rounds. Keep this tab visible. Power mode, the compiler in your browser and other running apps can change the ranking.</p>
      <button id="save" class="text-link">Save current samples</button></section>
    </div>
    <h2>Where the difference comes from</h2>
    <p>The first two programs clear the lowest set bit until the word is empty. The next Rust version calls <a href="https://doc.rust-lang.org/stable/std/primitive.i32.html#method.count_ones">count_ones()</a>. The final two use <a href="https://doc.rust-lang.org/core/arch/wasm32/fn.u8x16_popcnt.html">explicit SIMD</a> and accumulate several vectors before widening.</p>
    <p>Veyra recognises the clearing loop, counts bits in sixteen bytes at once and groups sixteen vectors. Each byte can contribute at most 128 before widening. The shortest Veyra source still uses an ordinary loop. The optimisation requires proven bounds and independent rows.</p>
    <p>Every implementation must return the correct result for seven inputs before timing. The first implementation rotates by round. Compilation, loading, checking and copying the array happen outside the timer. The recorded run on ${html(when.slice(0, 10))} used Veyra ${html(tag)} and ${html(compiler)}. The three extra Rust implementations are controls for this one task and do not add entries to the 120-task comparison.</p>
    <div class="row"><a class="text-link" href="bits.json" download>Original data and compiler flags</a><a href="${repo}/tree/main/bench/idioms">Source and runner</a></div>
    <h2>Source code</h2>
    ${code(source, 'Veyra')}
    <details><summary>All four Rust implementations</summary>${code(opponent, 'Rust')}</details>
  </article>`
  file('benchmarks/bits.json', raw)
  page('benchmarks/bits.html', {
    title: 'Bit counting in WebAssembly',
    description:
      'Re-run a Veyra loop against four Rust implementations, including hand-written SIMD.',
    active: 'Benchmarks',
    body,
    styles: style,
    js,
  })
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildBits()
