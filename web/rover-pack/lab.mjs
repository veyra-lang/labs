// The simulation of the published game in Node, for tests and measurements.
//
//   import { lab } from './lab.mjs'
//   const { sim, circuit, module } = lab('path/to/site')
import fs from 'node:fs'
import path from 'node:path'

export function lab(site) {
  const page = fs.readFileSync(path.join(site, 'rover/index.html'), 'utf8')
  const from = page.indexOf('var Wn=(n,e,t)=>')
  const to = page.indexOf('var fs=["07"', from)
  if (from < 0 || to < 0) throw Error('The game changed: cannot find its simulation.')
  const code = page.slice(from, to).replace('M={cars:d,inputs:_,', 'M={cars:d,data:c,inputs:_,')
  const { Ns, So, hi } = new Function(
    'rt',
    'ci',
    'vo',
    'ei',
    'wn',
    'li',
    code + ';return {Ns,So,hi}',
  )(
    (n, e = 0, t = 1) => Math.max(e, Math.min(t, n)),
    (n, e, t) => n + (e - n) * t,
    (n, e) => ((n % e) + e) % e,
    () => null,
    n => String(n).padStart(2, '0'),
    String,
  )
  const module = new WebAssembly.Module(fs.readFileSync(path.join(site, 'rover/rally.wasm')))
  return { sim: Ns, circuit: So, list: hi, module }
}
