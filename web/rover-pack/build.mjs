#!/usr/bin/env node
// Put the rally pack into the published Rover Rally page.
//
//   node web/rover-pack/build.mjs --from=<checkout of the site> --out=<folder>
//
// The site is the gh-pages branch of veyra-lang/veyra; VEYRA_SITE can name it
// instead of --from. --lab adds hooks for tests and films, --server=ws://...
// takes another race server than address.mjs. Every change to the
// game is one entry in `places`: a piece of its code that must occur exactly
// once, and what stands there afterwards. If the game changes, the build
// stops and names the place. README.md lists the same places by name, for
// moving the pack into the sources of the game.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, transform } from 'esbuild'
import { SERVER } from './address.mjs'
import { RULES } from './arena.mjs'
import { extras, places, skies } from './places.mjs'
import { module } from '../rover-server/extract.mjs'
import { fingerprint } from '../rover-server/print.mjs'
import { app, head } from './app/build.mjs'
import { writeLanguages } from './i18n/build.mjs'
import { integrity, scriptPolicy } from './app/integrity.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const flag = name => process.argv.find(a => a.startsWith('--' + name + '='))?.slice(name.length + 3)
const lab = process.argv.includes('--lab')
const server = flag('server') ?? SERVER
const out = path.resolve(flag('out') ?? path.join(root, 'docs/rover'))
const from = flag('from') ?? process.env.VEYRA_SITE
if (!from || !fs.existsSync(path.join(from, 'rover/index.html'))) {
  console.error(
    'Pass --from=<folder with rover/index.html>: a checkout of the gh-pages branch of veyra-lang/veyra.',
  )
  process.exit(1)
}

const MARK = '@rover-print@'
const host = `
RP=RoverPack.create({${extras}
  T:{Mesh:lt,Instanced:an,Geometry:Vt,Attribute:vn,InstancedAttribute:Ys,Shader:Xt,Target:rn,Scene:Di,Camera:xn,Group:xi,Plane:yi,Sphere:ia,Color:Ie,Matrix:Ye,Quat:qt,Light:ha,V2:Xe,V3:F,V4:st},
  ui:Tn,canvas:yr,list:hi,islands:Hf,plates:fs,paint:Eh,icon:_t,time:li,map:Kf,asset:Hi,
  h:{jt,qn,Dn,Yt,ks,Xn,vr,ti,ui,gr,Gi,xr,Ih},
  circuit:So,sim:Ns,kit:wh,wasm:()=>wd,notice:zt,reached:Ei,
  profile:()=>we,settings:()=>fi,race:()=>ye,screen:()=>Mt,stage:()=>Zt,
  menu:(html,name,shot)=>Tr(html,name,shot),garage:(html,name,view)=>Er(html,name,view),
  leaveRace:()=>{ye=null,At.pause(),ic?.clear(),Un=we.track},
  start:(mode,kit)=>ud(mode,kit),credit:n=>{we.credits+=n,Xi()},redraw:()=>Vh(0,!0)${lab ? ',now:()=>globalThis.roverNow' : ''}
});`

const tools = `
globalThis.rally={get race(){return ye},get screen(){return Mt},get stage(){return Zt},pack:RP,go:Bh,start:ud,circuit:So,profile:we,sim:Ns,wasm:()=>wd,bot:!1,hold:!1,
  frame(dt){performance.now();if(ye&&!ye.results&&Mt==="race")uS(performance.now(),dt);else if(Mt==="replay")Vh(dt);else if(ye)RP.idle(ye,dt);else Zt.idle(performance.now()*.001,dt)},seek(t){ye.at=t;ye.playing=!1;Vh(0,!0)}};`

async function main() {
  const bundle = await build({
    entryPoints: [path.join(here, 'pack.mjs')],
    bundle: true,
    minify: !lab,
    format: 'iife',
    globalName: 'RoverPack',
    target: 'es2022',
    write: false,
    charset: 'utf8',
    define: {
      ROVER_PRINT: JSON.stringify(MARK),
      ROVER_WASM_INTEGRITY: JSON.stringify(
        integrity(fs.readFileSync(path.join(here, 'files/rover.wasm'))),
      ),
    },
  })
  // Every area hands parts of the game to the pack in one object. The same name
  // twice would quietly replace the part of another area.
  const { warnings } = await transform(host, { logLevel: 'silent' })
  if (warnings.length) throw Error('Parts of the game for the pack: ' + warnings[0].text)
  let code = bundle.outputFiles[0].text.replaceAll('</script', '<\\/script')
  const sheets = ['pack.css', ...fs.readdirSync(path.join(here, 'styles')).map(f => 'styles/' + f)]
  let css = ''
  for (const sheet of sheets)
    css += (await build({ entryPoints: [path.join(here, sheet)], minify: true, write: false }))
      .outputFiles[0].text
  let html = fs.readFileSync(path.join(from, 'rover/index.html'), 'utf8')
  const count = (s, a) => s.split(a).length - 1
  const swap = (name, a, b) => {
    if (count(html, a) !== 1)
      throw Error(`The game changed: "${name}" occurs ${count(html, a)} times.`)
    html = html.replace(a, () => b)
  }
  for (const [name, a, b] of places) swap(name, a, b.replaceAll(SERVER, server))
  for (const [pattern, to, name] of skies) {
    if ((html.match(new RegExp(pattern, 'g')) || []).length !== 1)
      throw Error(`The game changed: cannot find "${name}".`)
    html = html.replace(pattern, to)
  }
  swap(
    'start of the pack',
    'Zt=Qm(yr,fi)',
    '(()=>{' + host + (lab ? tools : '') + '})(),Zt=Qm(yr,fi)',
  )
  if (lab) {
    swap(
      'a clock for tests',
      'if(ye&&!ye.results&&(Mt==="race"||ye.net))uS(n,e)',
      'if(globalThis.rally?.hold);else if(ye&&!ye.results&&(Mt==="race"||ye.net))uS(n,e)',
    )
    swap(
      'a bot for tests',
      'let w=c.cars[0].finished?_:Ga(v(c.cars[0]))',
      'let w=c.cars[0].finished?_:globalThis.rally?.bot?globalThis.rally.bot(c,Ga):Ga(v(c.cars[0]))',
    )
  }
  swap('style', '</style></head>', css + '</style></head>')
  swap('installable game', '</head>', head + '</head>')
  swap('local manifest', "worker-src 'self' blob:", "manifest-src 'self'; worker-src 'self' blob:")
  // The page and the server race together only with the same simulation.
  const print = await fingerprint(await module(html))
  if (count(code, MARK) !== 1) throw Error('The pack has no place for its fingerprint.')
  code = code.replace(MARK, print)
  // The prelude holds the game factory until Telegram confirms its own
  // account. Neither the base game's save nor the pack has loaded yet.
  const entry = await build({
    entryPoints: [path.join(here, 'mini/launch.mjs')],
    bundle: true,
    minify: !lab,
    format: 'iife',
    globalName: 'entry',
    target: 'es2022',
    write: false,
    charset: 'utf8',
  })
  // Reuse the same address so a signed portable preview still replaces
  // exactly the CSP destination and one JS string for its local socket.
  swap('single relay address', 'eS="' + server + '"', 'eS=ROVER_SERVER')
  html = html.replace(/<style>[\s\S]*?<\/style>/, sheet =>
    sheet.replace(
      /env\(safe-area-inset-(top|right|bottom|left)\)/g,
      (base, side) => 'var(--mini-' + side + ',' + base + ')',
    ),
  )
  const open = '<script>(()=>{'
  const start = html.indexOf(open)
  if (start < 0) throw Error('The game changed: cannot find its script.')
  const end = html.indexOf('</script>', start)
  const entryCode = entry.outputFiles[0].text.replaceAll('</script', '<\\/script')
  const args = [server, print, RULES].map(s => JSON.stringify(s)).join(',')
  html =
    html.slice(0, start) +
    '<script>(()=>{' +
    entryCode +
    ';entry.start(' +
    args +
    ',function(ROVER_MINI,ROVER_SERVER){' +
    code +
    ';globalThis.RoverPack=RoverPack;' +
    html.slice(start + '<script>'.length, end) +
    '\n})})()' +
    html.slice(end)
  html = scriptPolicy(html)
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'index.html'), html)
  for (const name of ['assets', 'rally.wasm'])
    if (!fs.existsSync(path.join(out, name)))
      fs.cpSync(path.join(from, 'rover', name), path.join(out, name), { recursive: true })
  // The scout photographs in the original site show the old rover models.
  // Override them on every build, including an existing Pages checkout.
  fs.cpSync(path.join(here, 'previews'), path.join(out, 'assets/scout'), { recursive: true })
  fs.cpSync(path.join(here, 'bay'), path.join(out, 'assets/pit'), { recursive: true })
  // New pictures and models of the pack: files/x becomes pack/x beside the page.
  fs.rmSync(path.join(out, 'pack'), { recursive: true, force: true })
  fs.cpSync(path.join(here, 'files'), path.join(out, 'pack'), { recursive: true })
  await writeLanguages(out)
  app(out)
  console.log(
    `rover-pack: ${places.length + skies.length + 1} places, ${(code.length / 1024).toFixed(0)} KB of code, ${(html.length / 1024).toFixed(0)} KB page, fingerprint ${print} -> ${out}`,
  )
  const mate = path.join(here, '../rover-server/game/print.mjs')
  if (fs.existsSync(mate) && !fs.readFileSync(mate, 'utf8').includes(print))
    console.log(
      'web/rover-server has another simulation. Run extract.mjs, and put page and server online together.',
    )
}
await main()
