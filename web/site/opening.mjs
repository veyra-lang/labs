// The first screens of the home page. Every fact on them is computed here
// from the sources, the compiler or a results file in this repository.
import { readFileSync } from 'node:fs'
import { compile, instantiate } from '../../src/index.mjs'
import { createCompiler } from '../../compiler/browser.mjs'
import { focus, patchFunction } from '../../src/agent-context.mjs'
import { text } from '../../tools/build.mjs'
import { html, highlight, file, repo } from './base.mjs'
import { verifyHeldout } from '../../bench/heldout/verify.mjs'

export const grains = () => text('web/site/grains.vey')

const WINDOW =
  'M8 6H192Q198 6 198 12V128Q198 134 192 134H8Q2 134 2 128V12Q2 6 8 6ZM14 34V122H186V34ZM16 20a5 5 0 1 0 10 0a5 5 0 1 0-10 0M33 20a5 5 0 1 0 10 0a5 5 0 1 0-10 0M50 20a5 5 0 1 0 10 0a5 5 0 1 0-10 0M80 48L128 78 80 108Z'
const PAD =
  'M62 24H138C178 24 200 96 191 120 185 137 163 132 152 114L142 98H58L48 114C37 132 15 137 9 120 0 96 22 24 62 24ZM54 42V53H43V65H54V76H66V65H77V53H66V42ZM128 66a8 8 0 1 0 16 0a8 8 0 1 0-16 0M146 50a8 8 0 1 0 16 0a8 8 0 1 0-16 0'
const pins = [0, 1, 2, 3, 4].map(k => {
  const p = 36 + k * 17
  return `M${30 + p - 1} 4h8v14h-8ZM${30 + p - 1} 122h8v14h-8ZM34 ${p - 1}h14v8h-14ZM152 ${p - 1}h14v8h-14Z`
})
const cells = [0, 1, 2, 3].flatMap(i =>
  [0, 1, 2, 3].map(j => `M${74 + i * 14} ${44 + j * 14}h10v10h-10Z`),
)
const CHIP = 'M52 22H148V118H52ZM64 34V106H136V34Z' + pins.join('') + cells.join('')
const REWIND = 'M98 12V128L6 70ZM194 12V128L102 70Z'
const CROSS = 'M52 14L100 58 148 14 160 27 114 71 160 115 148 128 100 84 52 128 40 115 86 71 40 27Z'
const CHECK = 'M34 76L52 58 86 92 150 18 170 34 88 128Z'
const MOUSE =
  'M100 40a48 48 0 1 0 .1 0ZM100 52a36 36 0 1 1-.1 0ZM100 78a10 10 0 1 0 .1 0ZM97 52h6v27h-6ZM97 97h6v27h-6ZM64 85h27v6h-27ZM109 85h27v6h-27ZM100 4a19 17 0 1 0 .1 0ZM80-6a10 10 0 1 0 .1 0ZM120-6a10 10 0 1 0 .1 0Z'

const shape = (path, box = '0 0 200 140', extra = '') =>
  `<div class="form" data-grain="path" data-box="${box.split(' ').slice(2).join(' ')}" data-path="${path}" ${extra}></div>`

/** Geometric mean of how much faster the first column is than the second. */
const lead = (tasks, a, b) =>
  Math.exp(tasks.reduce((n, t) => n + Math.log(t[b] / t[a]), 0) / tasks.length)

export async function opening({ command, info, demos }) {
  const source = grains()
  const built = compile(source)
  const vm = instantiate(compile(source))
  const count = vm.arrays['grain.x'].length
  const binary = readFileSync('compiler/veyrac.wasm')
  file('assets/veyrac.js', 'globalThis.veyrac="' + binary.toString('base64') + '"')
  file('assets/grains.vey', source)

  // What the compiler hands to a GPU and to C.
  const compiler = createCompiler(binary)
  const shader = compiler.inspect(source).compute[0].wgsl
  const cFile = compiler.emitC(source + '\npub fn main() -> int = 0\n')
  const cText = typeof cFile === 'string' ? cFile : new TextDecoder().decode(cFile.bytes ?? cFile)
  const shaderLines = shader.split('\n')
  const wgsl = [...shaderLines.slice(0, 5), ...shaderLines.slice(-9)].join('\n')
  const cLoop = cText.match(/for\(;v\d+<\d+;v\d+\+=L\)\{\n(?:.*\n){9}/)?.[0].trimEnd() ?? ''

  // The demo uses hand-written replies. The compiler runs the
  // new test against both bodies and refuses the first attempt.
  const body = change => {
    const at = source.indexOf('pub kernel fn step')
    let out = source.slice(source.indexOf('{', at)).trim()
    for (const [a, b] of change) out = out.replaceAll(a, b)
    return out
  }
  const test = `test "letters are back within half a second" {
    grain[0].x = 1.0
    repeat 30 {
        step(9.0, 9.0, 0.0)
    }
    assert(abs(grain[0].x) < 0.01)
}`
  const context = await focus(source, {
    target: 'step',
    file: 'grains.vey',
    goal: 'Make the letters snap back faster',
  })
  if (!context.ok) throw Error('The sample has no context')
  const attempt = change =>
    patchFunction(source, {
      target: 'step',
      file: 'grains.vey',
      revision: context.revision,
      replacement: body(change),
      tests: test,
    })
  const refused = await attempt([['* 0.05', '* 0.09']])
  const accepted = await attempt([
    ['* 0.05', '* 0.2'],
    ['* 0.88', '* 0.7'],
  ])
  if (
    refused.ok ||
    refused.diagnostic.code !== 'V3003' ||
    !accepted.ok ||
    accepted.checks.distinguished !== 1
  )
    throw Error('The sample session changed')
  const base = context.revision.slice(0, 10) + '…'
  const short = n => Number(n.toFixed(3))
  const no = refused.diagnostic

  const byHand = JSON.parse(text('results/handwritten.json'))
  const manual = byHand.lines.simd + byHand.lines.threads + byHand.lines.gpu
  const hand = `${repo}/blob/main/bench/handwritten`
  if (!byHand.sameBits || byHand.browser.veyra > byHand.browser.simd * 1.05)
    throw Error('The page says that Veyra ties with SIMD by hand')
  const bench = verifyHeldout()
  const exam = JSON.parse(text('bench/exam/report.json'))
  const scores = exam.models.map(model => model.scores.veyra.feedback)
  if (scores.length !== 3 || scores.some(score => score.total !== 30))
    throw Error('Incomplete local model results')
  const solved = scores.map(score => score.solved)
  const resultLabel =
    'Local models passed ' +
    Math.min(...solved) +
    ' to ' +
    Math.max(...solved) +
    ' of 30 edits with feedback.'
  const speed = [
    ['Veyra', lead(bench.tasks, 'veyra', 'js')],
    ['Rust', lead(bench.tasks, 'rust', 'js')],
    ['C++', lead(bench.tasks, 'cpp', 'js')],
    ['JavaScript', 1],
  ]
  const most = Math.max(...speed.map(s => s[1]))
  const ratio = n => n.toFixed(2) + '×'
  const rows = bench.tasks
    .map(t => ({ ...t, lead: t.rust / t.veyra }))
    .sort((a, b) => b.lead - a.lead)

  const headline = 'Twelve game workloads'

  const cover = (id, name, href) =>
    `<a href="${href}"><img src="assets/${id}.jpg" alt="" width="1120" height="630" loading="lazy" decoding="async"><b>${name}</b></a>`
  const find = id => demos.find(d => d.id === id)
  const wall = [
    ['wheel', 'Mimo &amp; the Moonwheel'],
    ['rover', 'Rover Rally'],
    ['arcade', 'Fizz Riot'],
    ['leonida-drive', 'Leonida Drive'],
    ['chess', 'Chess'],
    ['powder', 'Last Light'],
  ]
    .map(([id, name]) => [find(id), id, name])
    .filter(([d]) => d)
    .map(([d, id, name]) => cover(id, name, d.direct ?? d.launch ?? d.url + 'index.html'))

  const spring = n => [
    ['(g.hx - g.x) * 0.05', '(g.hx - g.x) * ' + n],
    ['(g.hy - g.y) * 0.05', '(g.hy - g.y) * ' + n],
  ]
  const drag = n => [
    ['(dx - dy * 0.9) * blow) * 0.88', '(dx - dy * 0.9) * blow) * ' + n],
    ['(dy + dx * 0.9) * blow) * 0.88', '(dy + dx * 0.9) * blow) * ' + n],
  ]
  const moods = [
    ['Wind', []],
    ['Water', [...spring('0.006'), ...drag('0.97')]],
    [
      'Magnet',
      [
        ['(dx - dy * 0.9) * blow', '(dy * 0.3 - dx) * blow'],
        ['(dy + dx * 0.9) * blow', '(0.0 - dy - dx * 0.3) * blow'],
      ],
    ],
    ['Jelly', [...spring('0.09'), ...drag('0.96')]],
  ]
  for (const [name, edits] of moods) {
    let s = source
    for (const [a, b] of edits) {
      if (!s.includes(a)) throw Error('Mood ' + name + ' does not fit the program')
      s = s.replace(a, b)
    }
    compile(s)
  }

  return `<div class="acts" id="top">
  <div class="rail" aria-hidden="true"><div class="stage"><canvas id="grains"></canvas></div></div>

  <section class="act on" data-look="paper" id="hello"><div class="panel">
    <h1 class="name" data-grain="text" data-text="VEYRA">Veyra</h1>
    <div class="hello">
      <div class="pitch">
        <p class="big">A fast language for games and live simulations</p>
        <p class="sub">The letters are ${count.toLocaleString('en-US')} grains. Your browser runs this program for every one of them, 60 times a second. Sweep them away, then change the rule.</p>
        <div class="row"><a class="btn" href="lab/index.html">Start coding</a><a class="btn secondary" href="https://veyra-lang.github.io/engine/">Make a game</a></div>
        <div class="get">${info.registry ? `<button data-copy="${html(command)}" title="${html(command)}">${html(command)}</button>` : `<a href="https://github.com/veyra-lang/veyra/releases">Download the compiler</a>`}</div>
      </div>
      <div class="desk">
        <div class="desk-top"><p id="grain-note" role="status">Drag a yellow number</p><div role="group" aria-label="Change the rule">${moods.map(([name, edits], i) => `<button data-mood="${html(JSON.stringify(edits))}" aria-pressed="${!i}">${name}</button>`).join('')}</div></div>
        <div class="desk-code"><pre aria-hidden="true"><code id="grain-face">${highlight(source)}</code></pre><textarea id="grain-code" data-next="${html(accepted.source.slice(0, accepted.source.indexOf('test "')).trim() + '\n')}" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Program of the grains">${html(source)}</textarea></div>
        <dl class="facts"><div><dt>Step</dt><dd id="stat-step">…</dd></div><div><dt>Module</dt><dd id="stat-bytes">${built.bytes.length.toLocaleString('en-US')} bytes</dd></div><div><dt>Compile</dt><dd id="stat-compile">Edit to see</dd></div></dl>
      </div>
    </div>
  </div></section>

  <section class="act" data-look="hot" id="fast"><div class="panel split">
    <div class="copy"><h2>${headline}</h2>
      <p>These tests guided later compiler improvements. The original runs are preserved. Veyra, C++ and Rust ran as WebAssembly alongside JavaScript in V8 on ${html(bench.machine.cpu)}.</p>
      <ul class="tasks">${rows.map(t => `<li class="${t.lead < 0.98 ? 'behind' : ''}"><span>${t.name}</span><b>${ratio(t.lead)}</b></li>`).join('')}</ul>
      <p class="fine">The list compares each task with Rust. Below 1.00× Veyra takes longer. Bars show the geometric mean relative to JavaScript. <a href="${repo}/tree/main/bench/heldout">Programs and raw runs</a> <a href="${repo}/tree/main/bench/independent">16 tasks with both Veyra profiles</a> <a href="benchmarks/index.html">120 more tasks</a></p></div>
    <div class="bars">${speed.map(([name, v]) => `<div class="bar"><span>${name}</span><b>${ratio(v)}</b><i data-grain="box" style="--w:${((v / most) * 100).toFixed(1)}%"></i></div>`).join('')}</div>
  </div></section>

  <section class="act" data-look="ink" id="targets"><div class="panel split flip">
    <div class="forms">${shape(WINDOW, undefined, 'data-target="web"')}${shape(PAD, undefined, 'data-target="native" hidden')}${shape(CHIP, undefined, 'data-target="gpu" hidden')}</div>
    <div class="copy"><h2>Write the rule once</h2>
      <p>By hand, this wind takes ${manual} lines in three programs: <a href="${hand}/simd.c">SIMD</a> for the browser, <a href="${hand}/threads.c">threads</a> for the CPU, a <a href="${hand}/gpu.mjs">shader</a> for the GPU. A <code>kernel fn</code> is one loop of ${byHand.lines.veyra} lines, and the compiler makes all three.</p>
      <div class="tabs" role="group" aria-label="Choose a target"><button data-pick="web" aria-pressed="true">Browser</button><button data-pick="native" aria-pressed="false">Native</button><button data-pick="gpu" aria-pressed="false">GPU</button></div>
      <div data-target="web" class="out"><strong>${built.bytes.length.toLocaleString('en-US')} bytes of WebAssembly</strong><p>Four grains at a time. On our machine it ties with SIMD written by hand and ends with the same bits. How does it do on yours?</p>
        <div class="race" id="race"><button class="btn" id="race-go">Race JavaScript here</button><div id="race-rows" aria-live="polite" hidden><p><span>Veyra</span><i></i><b></b></p><p><span>Objects</span><i></i><b></b></p><p><span>Typed arrays</span><i></i><b></b></p></div></div></div>
      <div data-target="native" class="out" hidden><strong>Plain C11 for every platform</strong><pre tabindex="0"><code>${html(cLoop)}</code></pre><p>Linux, macOS, Windows, iOS and Android. One source, one recording, the same result.</p></div>
      <div data-target="gpu" class="out" hidden><strong>WGSL for WebGPU</strong><pre tabindex="0"><code>${html(wgsl)}</code></pre></div>
    </div>
  </div></section>

  <section class="act" data-look="sun" id="rewind"><div class="panel split">
    <div class="copy"><h2>Rewind any moment</h2>
      <p>This page keeps every gust of the last 20 seconds. Sweep the arrows, then pull the handle left. The program runs again from a snapshot and puts each grain back on the same spot, to the last bit.</p>
      <div class="deck"><input type="range" id="rewind-at" min="0" max="1000" value="1000" aria-label="Rewind the last 20 seconds"><div class="deck-row"><b id="rewind-clock">Now</b><button id="rewind-go" class="btn">Go on from here</button></div>
      <dl class="facts"><div><dt>State</dt><dd id="rewind-state">live</dd></div><div><dt>Check</dt><dd id="rewind-check">Pull the handle</dd></div><div><dt>Cost</dt><dd id="rewind-cost">…</dd></div></dl></div>
      <p>The same trick gives a game replays, ghosts, online play and bug reports that always repeat. <a href="guide/playtesting.html">How replay works</a></p></div>
    <div class="forms">${shape(REWIND)}</div>
  </div></section>

  <section class="act" data-look="sea" id="agents"><div class="panel split flip">
    <div class="forms">${shape(CROSS, undefined, 'data-step="0"')}${shape(CHECK, undefined, 'data-step="1" hidden')}</div>
    <div class="copy"><h2>Hand it to an agent</h2>
      <p>The compiler selects code around one function and tests both versions. <a href="context/index.html#exam">${html(resultLabel)}</a></p>
      <div class="term" id="term"><pre tabindex="0"><code><b>Make the letters snap back faster.</b>
<i>$ veyra focus grains.vey step</i>
Base ${base} · ${context.prompt.length} characters
<i>$ veyra patch grains.vey step --base ${base} \\
    --replacement try1.txt --tests home.vey</i>
{"ok":false,"test":"${html(refused.test)}",
 "actual":${short(no.actual)},"operator":"${html(no.operator)}","expected":${short(no.expected)}}<span data-after hidden>
<i>$ veyra patch grains.vey step --base ${base} \\
    --replacement try2.txt --tests home.vey</i>
{"ok":true,"checks":{"added":${accepted.checks.added},"distinguished":${accepted.checks.distinguished}}}
<b>This page now runs the new version. Sweep the mark.</b></span></code></pre><button class="btn" id="fix">Try again</button></div>
      <p><a href="guide/assistants.html">Work with an agent</a> <a href="guide/agent-context.html">See what it reads</a></p></div>
  </div></section>

  <section class="act" data-look="paper" id="played"><div class="panel">
    <div class="played"><div class="copy"><h2>Then play the result</h2><p>Every one of these runs in a browser tab.</p><a class="btn" href="#gallery">All demos</a></div><div class="forms">${shape(MOUSE, '0 -18 200 156')}</div></div>
    <div class="reel"><div>${wall.join('')}</div></div>
  </div></section>
</div>`
}
