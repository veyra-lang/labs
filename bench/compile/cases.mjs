// The small projects have two source files. A revision changes only the
// imported file. The large project reuses the 120 independent atlas kernels.
import { readFileSync } from 'node:fs'

const atlasText = name =>
  readFileSync(new URL('../atlas/generated/' + name, import.meta.url), 'utf8')
const atlasVey = atlasText('suite.vey')
const atlasRust = atlasText('suite.rs')
export const atlas = {
  kinds: JSON.parse(atlasText('tasks.json')).map(task => task.kind),
  fixtures: JSON.parse(atlasText('fixtures.json')),
}

export const cases = [
  { id: 'price', name: 'Price calculator', edit: 'Change the price of one item in a second file.' },
  { id: 'route', name: 'Grid route', edit: 'Change a cost coefficient in a second file.' },
  { id: 'atlas', name: '120 algorithms', edit: 'Add an offset to the sum in the first function.' },
]

const rustEntry = body => `#![cfg_attr(target_arch = "wasm32", no_std)]
mod rule;
#[cfg(target_arch = "wasm32")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }

${body}
#[cfg(target_arch = "wasm32")]
#[no_mangle]
pub extern "C" fn main(n: i32) -> i32 { run(n) }

#[cfg(not(target_arch = "wasm32"))]
fn main() {
    let n: i32 = std::env::args().nth(1).unwrap().parse().unwrap();
    println!("{}", run(n));
}
`

function price(revision) {
  const unit = 14 + revision
  return {
    veyra: [
      { name: 'rule.vey', source: `const PRICE = ${unit}\n` },
      { name: 'main.vey', source: 'pub fn main(units: int) -> int = units * PRICE\n' },
    ],
    rust: [
      { name: 'rule.rs', source: `pub const PRICE: i32 = ${unit};\n` },
      {
        name: 'main.rs',
        source: rustEntry('fn run(units: i32) -> i32 { units.wrapping_mul(rule::PRICE) }'),
      },
    ],
    checks: [-7, 0, 4, 91].map(n => ({ args: [n], expected: Math.imul(n, unit) })),
  }
}

// Independent reverse traversal. The compiled programs walk from (0,0).
function referenceRoute(seed, coefficient) {
  const side = 32
  const grid = new Array(side * side).fill(Infinity)
  for (let y = side - 1; y >= 0; --y)
    for (let x = side - 1; x >= 0; --x) {
      const i = x + y * side
      const cost = 1 + ((coefficient * x + 13 * y + seed) % 17)
      const next =
        i === grid.length - 1
          ? 0
          : Math.min(
              x + 1 === side ? Infinity : grid[i + 1],
              y + 1 === side ? Infinity : grid[i + side],
            )
      grid[i] = cost + next
    }
  return grid[0]
}

function route(revision) {
  const coefficient = 7 + revision
  return {
    veyra: [
      {
        name: 'rule.vey',
        source: `fn cost(x: int, y: int, seed: int) -> int =
    1 + (x * ${coefficient} + y * 13 + seed) % 17
`,
      },
      {
        name: 'main.vey',
        source: `const W = 32
buffer best: int[W]

pub fn main(seed: int) -> int {
    best[0] = cost(0, 0, seed)
    for x in 1..W {
        best[x] = best[x - 1] + cost(x, 0, seed)
    }
    for y in 1..W {
        best[0] += cost(0, y, seed)
        for x in 1..W {
            best[x] = min(best[x - 1], best[x]) + cost(x, y, seed)
        }
    }
    return best[W - 1]
}
`,
      },
    ],
    rust: [
      {
        name: 'rule.rs',
        source: `pub fn cost(x: i32, y: i32, seed: i32) -> i32 {
    1 + (x * ${coefficient} + y * 13 + seed) % 17
}
`,
      },
      {
        name: 'main.rs',
        source: rustEntry(`const W: usize = 32;
fn run(seed: i32) -> i32 {
    let mut best = [0; W];
    best[0] = rule::cost(0, 0, seed);
    for x in 1..W {
        best[x] = best[x - 1] + rule::cost(x as i32, 0, seed);
    }
    for y in 1..W {
        best[0] += rule::cost(0, y as i32, seed);
        for x in 1..W {
            best[x] = best[x - 1].min(best[x]) + rule::cost(x as i32, y as i32, seed);
        }
    }
    best[W - 1]
}`),
      },
    ],
    checks: [0, 13, 44].map(n => ({ args: [n], expected: referenceRoute(n, coefficient) })),
  }
}

function collection(revision, target) {
  let vey = atlasVey
  let rust = atlasRust
  if (revision) {
    vey = vey.replace('return v_s\n', `return v_s + ${revision}\n`)
    rust = rust.replace('return v_s;', `return v_s + ${revision};`)
    if (vey === atlasVey || rust === atlasRust) throw Error('Atlas edit point moved')
  }
  if (target === 'native') {
    // All 120 functions must remain reachable. A caller chooses one at run
    // time. Both programs generate the same two deterministic atlas inputs.
    vey += `
pub fn main(task: int, seed: int) -> double {
    for k in 0..4096 {
        a[k] = seed == 0 ? k % 256 : 0
        b[k] = 255 - a[k]
        x[k] = double(a[k]) / 256
        y[k] = double(b[k]) / 256
    }
${atlas.kinds.map((_, i) => '    if task == ' + i + ' { return double(task' + i + '()) }').join('\n')}
    return -1
}
`
    rust += `
fn main() {
    let mut args = std::env::args().skip(1);
    let task: i32 = args.next().unwrap().parse().unwrap();
    let seed: i32 = args.next().unwrap().parse().unwrap();
    let value = unsafe {
        for k in 0..4096usize {
            A[k] = if seed == 0 { k as i32 % 256 } else { 0 };
            B[k] = 255 - A[k];
            X[k] = A[k] as f64 / 256.0;
            Y[k] = B[k] as f64 / 256.0;
        }
        match task {
${atlas.kinds.map((_, i) => '            ' + i + ' => task' + i + '() as f64,').join('\n')}
            _ => -1.0,
        }
    };
    println!("{}", value);
}
`
  }
  return { veyra: [{ name: 'main.vey', source: vey }], rust: [{ name: 'main.rs', source: rust }] }
}

export function project(id, revision, target) {
  const data =
    id === 'price'
      ? price(revision)
      : id === 'route'
        ? route(revision)
        : collection(revision, target)
  return { id, revision, ...data }
}

export function nativeChecks(program) {
  if (program.id !== 'atlas') return program.checks
  return atlas.fixtures
    .filter(f => [0, -1].includes(f.seed))
    .flatMap(f =>
      f.results.map((n, i) => ({
        args: [i, f.seed],
        expected: n + (i === 0 ? program.revision : 0),
        floating: atlas.kinds[i] === 'double',
      })),
    )
}

// This function is also run inside a real browser. It has no module captures.
export function checkWasm(bytes, program, data) {
  const module = new WebAssembly.Module(bytes)
  const ex = new WebAssembly.Instance(module, { math: Math }).exports
  if (program.id !== 'atlas') {
    for (const { args, expected } of program.checks) {
      const actual = ex.main(...args)
      if (expected !== actual)
        throw Error(program.id + ' returned ' + actual + ', expected ' + expected)
    }
    return program.checks.length
  }
  const views = []
  let offset = 0
  for (let j = 0; j < 8; ++j) {
    const Type = j < 4 ? Int32Array : Float64Array
    const view = new Type(ex.memory.buffer, ex.ptr ? ex.ptr(j) : offset, 4096)
    views.push(view)
    offset += view.byteLength
  }
  let checks = 0
  for (const f of data.fixtures) {
    views[0].set(f.a)
    views[1].set(f.b)
    for (let i = 0; i < 4096; ++i) {
      views[4][i] = f.a[i] / 256
      views[5][i] = f.b[i] / 256
    }
    for (let i = 0; i < data.kinds.length; ++i) {
      const actual = ex['task' + i]()
      const expected = f.results[i] + (i === 0 ? program.revision : 0)
      const tolerance = data.kinds[i] === 'double' ? 1e-8 * Math.max(1, Math.abs(expected)) : 0
      if (!Number.isFinite(actual) || Math.abs(actual - expected) > tolerance)
        throw Error(
          'Task ' + i + ' seed ' + f.seed + ' returned ' + actual + ', expected ' + expected,
        )
      ++checks
    }
  }
  return checks
}
