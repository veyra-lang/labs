#!/usr/bin/env node
// Take the simulation out of the game page.
//
//   node web/rover-server/extract.mjs --from=docs/rover
//   node web/rover-server/extract.mjs --print     only the fingerprint, no page needed
//
// The server must drive exactly the race that the page drives, and the sources
// of the game are not here. So its circuits, parts and the glue around
// rally.wasm are cut out of the built page by name and written to game/. Run
// this after every build of the page that changes a circuit or a part.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { format } from 'prettier'
import { fingerprint } from './print.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))

// Pieces of the page, in order: [first text, first text after it].
const GAME = [
  ['var Wn=(', 'var A3=()=>', 'function us(n,e)'],
  // A larger pack can independently minify an unrelated table to Rg.
  // Include the stock equipment column names in this boundary.
  ['var Rg=["skin","tires"', 'var Zf=120,Rh=480'],
]
// The connection of the published page, for the bench that measures it.
const CLIENT = ['var r1=30', 'var l1=["left"']

/** The text of the simulation in a page. */
export function cut(html, { client = false } = {}) {
  const take = (from, ...to) => {
    const at = html.indexOf(from)
    const end = Math.min(...to.map(t => html.indexOf(t, at)).filter(k => k > 0))
    if (at < 0 || !Number.isFinite(end) || html.indexOf(from, at + 1) >= 0)
      throw Error(`The game changed: cannot cut from "${from}" to "${to[0]}".`)
    return html.slice(at, end)
  }
  const parts = GAME.map(p => take(...p))
  if (client) parts.push(take(...CLIENT))
  return parts.join(';')
}

/** Imports for the parts of the pack that the cut code uses, like RoverPack.winter(). */
function imports(code) {
  const names = [...new Set([...code.matchAll(/\bRoverPack\.(\w+)/g)].map(m => m[1]))]
  if (!names.length) return ''
  // pack.mjs hands them to the page and says where they come from.
  const pack = fs.readFileSync(path.join(here, '../rover-pack/pack.mjs'), 'utf8')
  const lines = names.map(name => {
    const found = pack.match(
      new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from '\\./([\\w/.-]+)'`),
    )
    if (!found)
      throw Error(`The simulation needs RoverPack.${name}, and pack.mjs does not import it.`)
    return `import { ${name} } from '../../rover-pack/${found[1]}'\n`
  })
  return lines.join('') + `const RoverPack = { ${names.join(', ')} }\n`
}

/** Names of the pack that the cut code calls, for example `RP.sky`. */
export const calls = code => [...new Set(code.match(/\bRP\.\w+/g) ?? [])]

const HEAD = `// Cut out of the game page by extract.mjs. Do not edit.
// Circuits, parts and the glue around rally.wasm, exactly as players run them.
/* eslint-disable */
const rt = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
`

export async function module(html, options) {
  const code = cut(html, options)
  const extra = options?.client ? ',o1,od,q3,W3' : ''
  const old = code.includes('T3.old')
    ? ',classic:id=>{T3.old=true;try{return So(id)}finally{T3.old=false}}'
    : ''
  const names = 'Ns,So,hi,Sh,Us,wh,vg,Ga,Wa,pr,ps,Fs,Xf,Ig,Rg' + extra + old
  const clock = options?.client
    ? '{performance,setTimeout,clearTimeout,setInterval,clearInterval,queueMicrotask},'
    : ''
  return format(
    `${HEAD}${imports(code)}export function game(${clock}RP={}){${code};return {${names}}}`,
    {
      parser: 'babel',
      semi: false,
      singleQuote: true,
      printWidth: 100,
      arrowParens: 'avoid',
      trailingComma: 'all',
    },
  )
}

async function main() {
  const flag = name =>
    process.argv.find(a => a.startsWith('--' + name + '='))?.slice(name.length + 3)
  const from = flag('from')
  const out = path.resolve(flag('out') ?? path.join(here, 'game'))
  const seal = async code => {
    const print = await fingerprint(code)
    fs.writeFileSync(
      path.join(out, 'print.mjs'),
      `// Written by extract.mjs: the fingerprint of the simulation, see ../print.mjs.\nexport const PRINT = '${print}'\n`,
    )
    console.log('Fingerprint ' + print)
  }
  if (process.argv.includes('--print'))
    return await seal(fs.readFileSync(path.join(out, 'sim.mjs'), 'utf8'))
  if (!from || !fs.existsSync(path.join(from, 'index.html'))) {
    console.error('Pass --from=<folder with index.html and rally.wasm>.')
    process.exit(1)
  }
  const code = await module(fs.readFileSync(path.join(from, 'index.html'), 'utf8'))
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'sim.mjs'), code)
  const wasm = fs.readFileSync(path.join(from, 'rally.wasm'))
  fs.writeFileSync(path.join(out, 'rally.wasm'), wasm)
  await seal(code)
  const used = calls(code)
  if (used.length) console.log('The simulation calls the pack: ' + used.join(', '))
  console.log(
    `rover-server: ${(code.length / 1024).toFixed(0)} KB of simulation, rally.wasm ${createHash('sha256').update(wasm).digest('hex').slice(0, 12)} -> ${out}`,
  )
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
