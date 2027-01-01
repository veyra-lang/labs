// Three sections of the home page: what the language offers, what the engine
// adds and how the language sits next to others. Every compiler answer shown here comes from the compiler.
import { readFileSync } from 'node:fs'
import { createCompiler } from '../../compiler/browser.mjs'
import { compile, instantiate, version } from '../../src/index.mjs'
import { file, html, highlight, repo } from './base.mjs'

const crates = `field crate[100_000] { y: real, speed: real }

pub kernel fn fall(dt: real) {
    each c in crate {
        c.speed -= 9.8 * dt
        c.y += c.speed * dt
    }
}`
const heading = `const TURN = 90deg / 1s

fn heading(after: real) -> real {
    let start = 45deg
    return start + TURN * after
}`
const heal = `fn heal(hp: int, by: int) -> int {
    return min(100, hp + by)
}

test "a potion never overfills" {
    assert heal(95, 20) == 100
    assert heal(10, 20) == 30
}`
const moves = `enum Move {
    Idle,
    Walk(speed: real),
    Jump(power: real),
}

fn next(move: Move) -> Move = match move {
    Move.Idle => Move.Walk(1.5),
    Move.Walk(speed) => Move.Jump(speed * 4.0),
    Move.Jump(_) => Move.Idle,
}`
const ball = `struct Ball { height: real, speed: real }

fn fall(ball: Ball, dt: real) -> Ball {
    let speed = ball.speed - 9.8 * dt
    return Ball(
        height: ball.height + speed * dt,
        speed: speed,
    )
}`
const score = `fn bonus(score: int, combo: int) -> int {
    return score * combo
}

pub fn main() -> int {
    return bonus(2_000_000, 1_500)
}`

function refusal(compiler, source, file) {
  try {
    compiler.compile(source + '\n', { file })
  } catch (error) {
    // One line of advice fits on a card. The compiler prints the whole text.
    const [first] = error.message.split(/ (?=Use |Handle )/)
    return `${error.file}:${error.line}:${error.column}  ${first}`
  }
  throw Error('The compiler accepted ' + file)
}

export function language() {
  const compiler = createCompiler(readFileSync('compiler/veyrac.wasm'))
  for (const s of [crates, heading, heal, moves, ball, score]) compiler.compile(s + '\n')
  const missing = refusal(
    compiler,
    moves.replace('    Move.Jump(_) => Move.Idle,\n', ''),
    'moves.vey',
  )
  const mixed = refusal(compiler, ball.replace('speed: speed,', 'speed: true,'), 'ball.vey')
  const shared = refusal(
    compiler,
    crates.replace('c.y += c.speed * dt', 'crate[0].y = 0.0'),
    'crates.vey',
  )
  const units = refusal(compiler, heading.replace('TURN * after', 'TURN'), 'heading.vey')
  // A failed assertion traps, so the page cannot claim a pass that did not happen.
  const built = compile(heal + '\n', { tests: true, metadata: true })
  instantiate(built).exports.$test0()
  const program = [{ name: 'score.vey', source: score }]
  const wrapped = instantiate(compile(program)).call('main')
  let fault
  try {
    instantiate(compile(program, { checked: true })).call('main')
  } catch (error) {
    if (error.code !== 'V3009' || !error.line || !error.column) throw error
    fault =
      error.code +
      ' at ' +
      error.file +
      ':' +
      error.line +
      ':' +
      error.column +
      '  ' +
      error.message
  }
  if (!fault) throw Error('The example should detect overflow')
  const card = (title, words, source, label, answer, good = '') =>
    `<article><h3>${title}</h3><p>${words}</p><pre tabindex="0"><code>${highlight(source)}</code></pre><p class="reply${good}"><b>${label}</b><code>${html(answer)}</code></p></article>`
  return `<section class="block rule fresh" id="language"><div class="section-top"><h2>The language</h2><div class="row"><a class="text-link" href="guide/language.html">Read the guide</a><a class="text-link" href="https://github.com/veyra-lang/veyra/blob/main/releases/${version}.md">New in ${version.replace(/\.0$/, '')}</a></div></div>
  <p class="intro">Small and strict. You write plain functions over numbers, records and big tables. The compiler answers with a line, a reason and a code that a person or an agent can act on.</p>
  <div class="fresh-row">
  ${card('A table is a type', 'A <code>field</code> keeps each column together in memory. A <code>kernel fn</code> updates every row at once.', crates, 'Let the rows share a cell', shared)}
  ${card('States carry their own data', 'An enum case keeps the values that belong to it. A match has to cover every case.', moves, 'Leave out Jump', missing)}
  ${card('Records in and out', 'Pass a ball and return an updated copy. Each field travels in its own numeric slot.', ball, 'Return the wrong type', mixed)}
  ${card('Units that have to fit', 'Seconds, degrees and their ratios are checked while you compile and cost nothing later.', heading, 'Forget the time', units)}
  ${card('Tests live next to the code', 'Run them with <code>veyra test</code>. An agent has to pass them before its edit is saved.', heal, 'Run the test', '1 of 1 tests passed', ' good')}
  ${card('Overflow stops the run', '<code>run</code> and <code>test</code> check arithmetic by default. Add <code>--checked</code> to a build for the same protection.', score, 'A release build returns ' + wrapped + '. Running the source gives', fault)}
  </div>
  <p class="tools">The tools include a formatter, local modules, <a href="guide/tools.html">editor support</a>, <a href="guide/assistants.html">tools for agents</a>, <a href="guide/gpu.html">WebGPU</a>, a <a href="guide/native.html">C interface</a> and a <a href="guide/typescript.html">TypeScript one</a>.</p></section>`
}

/** The game engine is a separate project with its own site. */
export function engine() {
  const home = 'https://veyra-lang.github.io/engine/'
  file('assets/studio.webp', readFileSync('web/covers/studio.webp'))
  return `<section class="block rule maker" id="engine"><div class="section-top"><h2>The engine</h2><div class="row"><a class="btn" href="${home}studio/start.html">Open Studio</a><a class="text-link" href="${home}">Veyra Engine</a></div></div>
  <p class="intro">Make 2D and 3D games with an editor in the browser, rules in Veyra and an agent that can play the result. Graphics, physics, path finding, sound, gamepads and online rooms are included. Release a game as one web page, a desktop or phone app, or a Steam build.</p>
  <a class="studio-shot" href="${home}studio/index.html#orchard"><img src="assets/studio.webp" loading="lazy" width="2200" height="1314" alt="Studio in a browser. A scene tree on the left, three islands with a small robot in the middle, its properties on the right and a timeline below."></a></section>`
}

/** Relative speed on the fresh tasks, or a dash where nobody measured. */
function speeds() {
  const { tasks } = JSON.parse(readFileSync('results/heldout.json', 'utf8'))
  const mean = id =>
    Math.exp(tasks.reduce((n, t) => n + Math.log(t.veyra / t[id]), 0) / tasks.length)
  const show = id => mean(id).toFixed(2) + '×'
  return [
    '1.00×',
    show('rust'),
    show('cpp'),
    'Not measured',
    'Not measured',
    show('js'),
    'Not measured',
  ]
}

export function languageTable() {
  const names = [
    ['Veyra', 'https://github.com/veyra-lang/veyra'],
    ['Rust', 'https://doc.rust-lang.org/book/'],
    ['C++', 'https://en.cppreference.com/w/cpp'],
    ['Zig', 'https://ziglang.org/documentation/master/'],
    ['Go', 'https://go.dev/ref/spec'],
    ['TypeScript', 'https://www.typescriptlang.org/docs/'],
    ['Blood', 'https://github.com/anomalyco/blood'],
  ]
  // A cell that starts with + is a strength worth seeing at a glance.
  const rows = [
    ['Speed in WebAssembly', ...speeds()],
    [
      'Browser, native and GPU from one file',
      '+Built in',
      'GPU through separate projects',
      'GPU through separate tools',
      'GPU output is experimental',
      'No GPU output',
      'GPU through libraries',
      'Browser and native',
    ],
    [
      'Compiler inside a page',
      `+${Math.round(readFileSync('compiler/veyrac.wasm').length / 1000)} KB, works offline`,
      'Needs a server',
      'Needs a server or a large download',
      'Needs a server or a large download',
      'Needs a server or a large download',
      '+Works offline',
      'None found',
    ],
    [
      'Memory',
      'Sizes fixed when you compile, bounds checked, no heap',
      '+Heap, ownership checked',
      'Heap, unchecked by default',
      'Heap, checked in safe builds',
      '+Heap, collected',
      '+Heap, collected',
      'Heap, ownership checker unfinished',
    ],
    [
      'Integer overflow',
      'Checked on run and test, wraps in release',
      'Stops in debug, wraps in release',
      'Undefined for signed numbers',
      'Stops in safe builds',
      'Wraps',
      'Numbers are doubles',
      '+Stops by default',
    ],
    [
      'Editing by an agent',
      '+One function, its hash, tests on both versions',
      'JSON errors, rust-analyzer',
      'clangd',
      'ZLS',
      'gopls',
      'Language service',
      '+Incremental checks, declared effects',
    ],
    [
      'Libraries',
      'Few, mostly for games',
      '+Very many',
      '+Very many',
      'Some',
      '+Very many',
      '+Very many',
      'Large standard set',
    ],
    [
      'State',
      'Preview',
      '+Stable',
      '+Stable',
      'Before 1.0',
      '+Stable',
      '+Stable',
      'Early pre-alpha',
    ],
  ]
  return `<section class="block rule" id="languages"><div class="section-top"><h2>Next to other languages</h2></div>
  <p class="intro">Choose Veyra for rules that move thousands of things, have to replay exactly and run in a browser. Choose another one when you need a heap, a large set of libraries or a finished language.</p>
  <div class="table-scroll" tabindex="0" role="region" aria-label="Languages compared"><table class="langs"><thead><tr><td></td>${names.map(([n, url], i) => `<th scope="col"${i ? '' : ' class="own"'}><a href="${url}">${n}</a></th>`).join('')}</tr></thead>
  <tbody>${rows.map(([title, ...cells]) => `<tr><th scope="row">${title}</th>${cells.map((c, i) => `<td class="${i ? '' : 'own'}${c.startsWith('+') ? ' plus' : ''}">${html(c.replace(/^\+/, ''))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  <p class="small sub">Speed uses the geometric mean over <a href="${repo}/tree/main/bench/heldout">twelve programs</a>, higher is faster. Blood facts come from its repository.</p></section>`
}
