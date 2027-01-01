import { fileURLToPath } from 'node:url'
import { zipSync, strToU8 } from 'fflate'
import { compile, instantiate, version } from '../../src/index.mjs'
import { file, page, code, html } from '../site/base.mjs'
import { text, bundle } from '../../tools/build.mjs'
import { experiments } from './experiments.mjs'

const filename = spec => 'examples/seeds/' + spec.id + '.vey'
export function seedSamples() {
  return experiments.map(spec => ({
    id: 'seed-' + spec.id,
    min: spec.min,
    max: spec.max,
    name: 'Experiment ' + spec.number + ' · ' + spec.name,
    description:
      spec.seed +
      ' ' +
      spec.input +
      ' · ' +
      spec.min +
      ' to ' +
      spec.max +
      '. Result · ' +
      spec.output +
      '.',
    source: text(filename(spec)),
  }))
}
export async function buildExperiments() {
  const kit = { LICENSE: strToU8(text('LICENSE')) }
  const programs = experiments.map(spec => {
    const source = text(filename(spec))
    const artifact = compile(source, { simd: false, metadata: false })
    const check = compile(source, { tests: true, fuel: 10000000, debug: true })
    for (const test of check.manifest.tests) instantiate(check).call(test.name)
    const start = artifact.manifest.functions.find(f => f.name === 'main').params[0].default
    const compiled = Buffer.from(artifact.bytes).toString('base64')
    const result = instantiate(artifact).call('main')
    const module = new WebAssembly.Module(artifact.bytes)
    const curve = Array.from({ length: spec.max - spec.min + 1 }, (_, i) =>
      new WebAssembly.Instance(module, { math: Math }).exports.main(spec.min + i),
    )
    if (curve.some(v => !Number.isFinite(v)))
      throw Error('Non-finite experiment data in ' + spec.id)
    if (!Number.isFinite(result)) throw Error('Invalid experiment output in ' + spec.id)
    const request = [
      `Build a working project in Veyra ${version}. Use the included example as a starting point.`,
      'Interaction: ' + spec.pitch,
      'Current implementation: ' + spec.seed,
      'Design: ' + spec.why,
      'Acceptance: ' + spec.verify,
      'Limit to respect: ' + spec.limit,
      'Use keyboard and touch, include a complete runnable project and test exported files. Keep data local. Report timings only after verifying the output.',
      'The attached program has an embedded test. Preserve it and add a failing edge case first.',
      '',
      source,
    ].join('\n')
    const basename = spec.id + '.vey'
    file('ideas/' + basename, source)
    kit[basename] = strToU8(source)
    kit['briefs/' + spec.id + '.md'] = strToU8(
      '# ' +
        spec.name +
        '\n\n' +
        [spec.pitch, spec.seed, spec.why, spec.verify, spec.limit].join('\n\n') +
        '\n',
    )
    return {
      ...spec,
      source: code(source, basename),
      start,
      compiled,
      result,
      request,
      curve,
      layout: artifact.manifest.arrays,
      big: artifact.manifest.big,
      bytes: artifact.bytes.length,
      working: artifact.manifest.footprint.payload,
    }
  })
  kit['README.md'] = strToU8(
    '# Thirty Veyra experiments\n\nEach file isolates one mechanism from a design brief in the briefs directory. From a project with the compiler installed, run the commands below. Use the same commands with any of the other files.\n\n    npx veyra run kiln.vey main 4\n    npx veyra test kiln.vey --both\n    npx veyra trace kiln.vey main 4 -o turn.html\n    npx veyra build kiln.vey --native -o kiln\n\nEach run starts with fresh state. The browser plots the returned value against its integer input.\n',
  )
  // Keep the original unversioned download available to older projects.
  const archive = 'downloads/veyra-experiments-' + version + '.zip'
  file(archive, zipSync(kit, { level: 9, mtime: new Date(2025, 0, 1) }))
  const filters = [...new Set(experiments.map(x => x.category))]
    .map(s => '<option>' + html(s) + '</option>')
    .join('')
  const body = `<section class="frame concepts">
  <header class="idea-head">
    <h1>30 experiments</h1>
    <p>Move a slider to run a small Veyra program. See what changes, then open its source.</p>
    <a href="../${archive}" download aria-label="All programs and briefs · ZIP download"><span>All programs and briefs · </span>ZIP</a>
  </header>
  <div class="idea-split">
    <div id="shelf"><aside id="catalog">
    <div class="list-top"><h2 id="list-title">Choose an experiment</h2><button id="close-index" type="button">Done</button></div>
    <div class="finder">
      <label>Category<select id="theme"><option value="">All subjects</option>${filters}</select></label>
      <label>Find<input type="search" placeholder="Try heat" id="query"></label>
    </div>
    <div class="matches"><output id="found" class="small"></output><button id="clear" class="text-link" hidden>Clear filters</button></div>
    <nav id="idea-index" aria-label="Choose a project">${experiments.map(s => `<a href="#${s.id}" data-key="${s.id}"><span>${String(s.number).padStart(2, '0')}</span><strong>${html(s.name)}</strong></a>`).join('')}</nav>
    </aside></div>
    <dialog id="picker" aria-labelledby="list-title"></dialog>
    <article id="idea-main" aria-live="off">
      <div class="idea-meta">
        <button id="open-index" type="button" aria-haspopup="dialog" aria-controls="picker">Choose</button>
        <span id="ordinal" class="mono"></span>
        <span id="category" class="eyebrow"></span>
        <div class="step-nav"><button type="button" id="prev">Previous</button><button type="button" id="next">Next</button></div>
      </div>
      <h2 id="idea-name"></h2>
      <p id="premise"></p>
      <section class="seed" aria-label="Interactive experiment">
        <figure id="scene">
          <canvas id="model" width="900" height="320" role="img" aria-describedby="reading"></canvas>
          <figcaption id="reading"></figcaption>
        </figure>
        <div class="observation">
          <div class="row"><label for="control" id="input"></label><output id="value" for="control"></output></div>
          <div class="row"><span id="quantity"></span><button id="inspect" type="button" aria-expanded="false" aria-controls="exact"><strong id="answer"></strong></button></div>
        </div>
        <div id="exact" hidden></div>
        <div class="range"><span id="start"></span><input id="control" type="range" min="0" max="1" step="1" aria-describedby="reading"><span id="end"></span></div>
        <div class="actions">
          <button type="button" id="sweep" class="btn">Sweep range</button>
          <button type="button" id="probe"></button>
          <button type="button" id="reset-input">Default</button>
          <a id="open-program" class="text-link">Edit and test</a>
          <a id="record" class="text-link">Trace this input</a>
        </div>
        <details id="curve"><summary>Compare all inputs</summary>
        <p id="axes"></p>
        <div class="plot">
          <svg id="response" viewBox="0 0 640 150" preserveAspectRatio="none" role="img"></svg>
          <div class="numbers"><span id="ceiling"></span><span id="floor"></span></div>
        </div>
        <p class="small" id="scale"></p>
        </details>
      </section>
      <section class="project"><h3>Build on this</h3><p class="idea-pitch" id="pitch"></p>
        <a href="../d/bridge/index.html" id="real-game" class="text-link" hidden>Play the full game</a>
      </section>
      <div class="checks"><section><h3>How it works</h3><p id="why"></p></section>
        <section><h3>Check the result</h3><p id="proof"></p></section></div>
      <p id="limit"></p>
      <div class="row"><a class="btn" id="download" download>Save source</a><button class="btn secondary" id="brief" data-copy>Copy task for an agent</button></div>
      <div id="program"></div>
      <details class="idea-notes"><summary>How the shortlist was chosen</summary>
        <p>Three reviewers read 36 proposals. The game review favoured Kiln for the link between a gesture and a later crack. The systems review chose Glitch Garden for its live state transfer. The visual review chose Lens Bench because a reference image can reveal an error immediately.</p>
        <p>We kept 30 ideas with different interactions and an independent check. A hidden clue on one video frame, a lifetime storage forecast and a private handwriting search were among those left out. A convincing demonstration would have required evidence that the short prototype could not provide.</p>
        <p>A slider change starts with fresh WebAssembly memory. The drawing reads the selected run. The comparison chart shows results from a separate run at every integer input. A sweep samples the input range and can skip values on the way. Each sketch isolates one rule from a larger project. Finished demos are in the <a href="../index.html#gallery">gallery</a>.</p>
      </details>
    </article>
  </div>
 </section>`
  page('ideas/index.html', {
    title: '30 experiments',
    active: 'Demos',
    description: 'Thirty Veyra project ideas with small runnable programs, controls and tests.',
    body,
    js: await bundle('web/ideas/app.mjs', { __EXPERIMENTS__: JSON.stringify(programs) }),
    styles: text('web/ideas/style.css'),
  })
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildExperiments()
