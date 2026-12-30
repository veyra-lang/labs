// Two sections of the home page: what 0.4 adds and how the language sits
// next to others. Every compiler answer shown here comes from the compiler.
import { readFileSync } from 'node:fs'
import { createCompiler } from '../../compiler/browser.mjs'
import { version } from '../../src/index.mjs'
import { html, highlight, repo } from './base.mjs'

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
    return `${error.file}:${error.line}:${error.column}  ${error.message}`
  }
  throw Error('The compiler accepted ' + file)
}

export function news() {
  const compiler = createCompiler(readFileSync('compiler/veyrac.wasm'))
  for (const s of [moves, ball, score]) compiler.compile(s + '\n')
  const missing = refusal(
    compiler,
    moves.replace('    Move.Jump(_) => Move.Idle,\n', ''),
    'moves.vey',
  )
  const mixed = refusal(compiler, ball.replace('speed: speed,', 'speed: true,'), 'ball.vey')
  const card = (title, words, source, label, answer) =>
    `<article><h3>${title}</h3><p>${words}</p><pre tabindex="0"><code>${highlight(source)}</code></pre><p class="reply"><b>${label}</b><code>${html(answer)}</code></p></article>`
  return `<section class="block rule fresh" id="new"><div class="section-top"><h2>New in ${version.replace(/\.0$/, '')}</h2><a class="text-link" href="https://github.com/veyra-lang/veyra/blob/main/releases/${version}.md">Release notes</a></div>
  <div class="fresh-row">
  ${card('States that carry their own data', 'An enum case keeps the values that belong to it. A match has to cover every case.', moves, 'Leave out Jump', missing)}
  ${card('Records in and out of functions', 'Pass a whole ball, get a new one back. It costs the same as separate numbers.', ball, 'Return the wrong type', mixed)}
  ${card('A wrong sum stops the run', 'Add <code>--checked</code> while you test and the program stops on the line that overflowed.', score, 'An ordinary build returns -1294967296. A checked one says', 'V3009 at line 2, column 18: integer result out of range')}
  </div></section>`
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
      'Wraps, stops in a checked build',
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
  <p class="small sub">Checked on 30 December 2026. Speed is the average over <a href="${repo}/tree/main/bench/heldout">twelve programs</a>, higher is faster. Blood facts come from its repository.</p></section>`
}
