import { execFileSync } from 'node:child_process'
import {
  readFileSync as read,
  writeFileSync as write,
  copyFileSync as copy,
  existsSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

export async function verify(root, packages, { offline = false, post = false } = {}) {
  const cmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const run = (exe, args) =>
    execFileSync(exe, args, {
      cwd: root,
      encoding: 'utf8',
      timeout: 120000,
      maxBuffer: 4 << 20,
    }).trim()
  const file = (id, s) => write(join(root, id), s)
  const bin = (id, ...args) => run(join(root, 'node_modules', '.bin', id), args)
  file(
    'package.json',
    JSON.stringify({ name: 'veyra-consumer-test', type: 'module', private: true }),
  )
  const { devDependencies: versions } = JSON.parse(read('package.json', 'utf8'))
  const others = [
    'typescript',
    'vite',
    'react',
    'react-dom',
    '@types/node',
    '@types/react',
    '@types/react-dom',
  ].map(key => key + '@' + versions[key])
  const installed = run(cmd, [
    'install',
    '--registry=https://registry.npmjs.org/',
    '--ignore-scripts',
    '--no-fund',
    '--no-audit',
    ...(offline ? ['--offline'] : []),
    ...packages,
    ...others,
  ])
  assert.ok(installed.includes('added') || installed.includes('up to date'), installed)
  const delivery = 'node_modules/@veyra-lang/veyra/examples/dispatch/run.vey'
  assert.equal(bin('veyra', 'run', delivery), '10')
  bin('veyra', 'test', delivery)
  const require = createRequire(join(root, 'package.json'))
  const members = JSON.parse(read('tools/npm/release.json', 'utf8')).members
  for (const id of members) {
    const pkg = require('@veyra-lang/' + id + '/package.json')
    assert.equal(pkg.name, '@veyra-lang/' + id)
    assert.equal(pkg.license, 'MIT')
  }
  file('demo.vey', 'pub fn main(a:int=6)->int=a*7\ntest "default" {assert main()==42}\n')
  assert.equal(bin('veyra', 'run', 'demo.vey'), '42')
  bin('veyra', 'test', 'demo.vey', '--both')
  assert.equal(
    JSON.parse(bin('veyra', 'test', 'demo.vey', '--coverage', '--json')).coverage.covered,
    1,
  )
  bin('veyra', 'fmt', 'demo.vey', '-o', 'formatted.vey')
  bin('veyra', 'fmt', 'formatted.vey', '--check')
  assert.equal(
    JSON.parse(bin('veyra', 'debug', 'demo.vey', 'main', '5', '--step', '1', '--json')).paused,
    true,
  )
  assert.match(bin('veyra-mcp', '--self-test'), /first changed score at input 3/)
  const playtest = JSON.parse(bin('veyra-playtest', '--self-test'))
  assert.ok(playtest.ok)
  assert.equal(playtest.first.tick, 45)
  assert.deepEqual([playtest.final.before.score, playtest.final.after.score], [500, 950])
  assert.ok(playtest.final.before.won && playtest.final.after.won)
  bin('veyra', 'build', 'demo.vey', '-o', 'demo.wasm')
  assert.equal(bin('veyra', 'run', 'demo.wasm', 'main', '9'), '63')
  bin('veyra', 'build', 'demo.vey', '--native', '-o', 'native')
  assert.equal(run(join(root, 'native'), ['9']), '63')
  bin('veyra', 'build', 'demo.vey', '--lib', '-o', 'sample.a')
  assert.ok(existsSync(join(root, 'sample.h')))
  file(
    'integrations.mjs',
    `
    import {load,densityVolume} from '@veyra-lang/veyra'
    import {buildGame,studioPage,gamesPage,startPage} from '@veyra-lang/studio'
    import {Game,arenaProject,arenaRun} from '@veyra-lang/engine/play'
    import {glassProject,glassRun} from '@veyra-lang/engine/paint'
    import {compareRuns} from '@veyra-lang/engine/compare'
    if(!startPage().includes('Veyra Studio'))throw Error('Missing Studio launcher')
    if(!gamesPage().includes('Veyra Studio'))throw Error('Missing Studio game editor')
    for(const [project,commands] of [[arenaProject(),arenaRun()],[glassProject(),glassRun()]]){
      const built=buildGame(project)
      if(!WebAssembly.validate(built.bytes)||!built.html.includes('Content-Security-Policy'))throw Error('Game export is invalid')
      const trial=new Game(project)
      for(const command of commands)trial.step(command)
      if(trial.result!=='won')throw Error('The saved project should be playable')
      trial.dispose()
      const attempt=()=>new Game(project)
      const same=compareRuns(commands.slice(0,40),attempt,attempt)
      if(same.first!==null)throw Error('Unchanged gameplay diverged')
    }
    import {compileShader} from '@veyra-lang/shader'
    import {createProject,build} from '@veyra-lang/build'
    const gl=compileShader('pub fn sample(x:real)->real=x*x')
    if(!gl.source.includes(gl.entry)||typeof createProject!=='function'||typeof build!=='function')throw Error('Missing shader or builder API')
    import {createCompiler} from '@veyra-lang/veyra/compiler'
    import {readFileSync as read, writeFileSync} from 'node:fs'
    const boot=createCompiler(read(new URL(import.meta.resolve('@veyra-lang/veyra/veyrac.wasm'))))
    const answer=boot.compile('pub fn answer() -> int = 42')
    if(new WebAssembly.Instance(new WebAssembly.Module(answer.bytes)).exports.answer()!==42)throw Error('Self-hosted compiler failed')
    import {createRoom} from '@veyra-lang/relay'
    import {startServer} from '@veyra-lang/relay/server'
    import {Stage,sampleScene} from '@veyra-lang/engine'
    const stage=new Stage(sampleScene('empty'))
    for(let i=0;i<180&&!stage.won;i++)stage.step(2)
    if(!stage.won||!Stage.fromReplay(stage.replay()).won)throw Error('Replay failed')
    if(!studioPage().includes('Veyra Studio')||!WebAssembly.validate(buildGame(stage.level).bytes))throw Error('Studio export failed')
    import {Renderer, DisplayQuality} from '@veyra-lang/engine/render'
    import {createLighting} from '@veyra-lang/engine/lighting'
    import {bindIsland} from '@veyra-lang/engine/island'
    import {sampleCharacter} from '@veyra-lang/engine/character'
    import {characterView} from '@veyra-lang/engine/character/view'
    import {plan} from '@veyra-lang/studio/ports'
    if([Renderer, DisplayQuality, createLighting, bindIsland, sampleCharacter, characterView, plan]
        .some(value=>typeof value!=='function')) throw Error('A packaged Studio or renderer export is missing')
    writeFileSync('recording.json',JSON.stringify(stage.replay()))
    import {physicsSource,bindPhysics} from '@veyra-lang/engine/physics'
    const physics=bindPhysics(load(physicsSource('',{particles:8,joints:16,contacts:12})))
    physics.reset()
    physics.configure({gravityY:9.8})
    const bob=physics.particle({x:1,y:3})
    if(physics.step()!==1||physics.point(bob).y<=3||physics.capacity.contacts!==12)throw Error('Physics simulation failed')
    import {TerrainView} from '@veyra-lang/engine/terrain'
    const grid=densityVolume(load('volume W[8,8,8] chunk 4 {air,rock}'),'W')
    grid.ball(4,4,4,3)
    const scene=new TerrainView(grid)
    if(!scene.triangles||[createCompiler,createRoom,startServer].some(v=>typeof v!=='function'))throw Error('Missing component')
    scene.dispose()
  `,
  )
  run(process.execPath, ['integrations.mjs'])
  // Exercise installed commands from an unrelated consumer directory. No
  // source-tree import hooks, external account, SDK or publishing operation.
  const ports = (...args) => JSON.parse(bin('veyra-ports', ...args, '--json'))
  const targets = ['web', 'source', 'abi', 'android', 'ios', 'unreal']
  const choices = ['recording.json', '--target', targets.join(','), '--mobile-runtime', 'native']
  const plan = ports('plan', ...choices)
  assert.equal(plan.mobileRuntime, 'native')
  assert.deepEqual(plan.targets, targets)
  const exported = ports('build', ...choices, '--out', 'release')
  assert.equal(exported.projectSHA256, plan.projectSHA256)
  assert.equal(ports('check', 'release').verified, true)
  const source = (...path) => read(join(root, 'release', ...path))
  const profile = JSON.parse(source('abi', 'profile.json'))
  assert.equal(profile.projectSHA256, plan.projectSHA256)
  assert.ok(profile.recordedTicks > 0)
  for (const artifact of exported.artifacts) {
    assert.ok(existsSync(join(root, 'release', artifact.entry)))
    if (artifact.profile) assert.deepEqual(JSON.parse(source(artifact.profile)), profile)
  }
  for (const dir of [
    'ios/Native',
    'android/app/src/main/cpp',
    'unreal/Plugins/VeyraGame/Source/VeyraGame/Private/Generated',
  ])
    for (const name of ['game.c', 'board.c', 'veyra_port.h', 'veyra_port.c'])
      assert.ok(source('abi', name).equals(source(dir, name)), dir + '/' + name)
  assert.ok(!existsSync(join(root, 'release/ios/game.html')))
  assert.ok(!existsSync(join(root, 'release/android/app/src/main/assets/game.html')))
  const mobile = ports('build', 'recording.json', '--target', 'ios,android', '--out', 'phones')
  assert.equal(mobile.mobileRuntime, 'webview')
  assert.equal(ports('check', 'phones').verified, true)
  assert.ok(
    read(join(root, 'phones/ios/game.html')).equals(
      read(join(root, 'phones/android/app/src/main/assets/game.html')),
    ),
  )
  assert.equal(ports('check', 'release').verified, true)
  bin('veyra-build', 'init', 'scoreboard')
  bin('veyra-build', 'build', 'scoreboard')
  assert.ok(existsSync(join(root, 'scoreboard', 'dist', 'index.html')))
  bin('veyra-boot', '--out', 'local-compiler')
  assert.ok(existsSync(join(root, 'local-compiler', 'veyrac.wasm')))
  bin('tsv', 'types', 'demo.vey')
  copy('examples/typescript/scan.ts', join(root, 'prefix.ts'))
  bin('veyra-tsc', '--engine=veyra', 'prefix.ts')
  assert.equal(
    run(process.execPath, [
      '--input-type=module',
      '-e',
      "import {total} from './prefix.mjs';console.log(total)",
    ]),
    '16',
  )
  file(
    'entry.ts',
    `import demo, {create} from './demo.vey'
import {auditJoin} from '@veyra-lang/tools/join'
import {createSheet} from '@veyra-lang/tools'
import {load, packetCodec} from '@veyra-lang/veyra'
import {Latest,prediction} from '@veyra-lang/net'
import {planKeys} from '@veyra-lang/react'
import type {ExportOptions} from '@veyra-lang/studio/ports'

export const phoneOptions: ExportOptions={target:['abi','ios','android'],mobileRuntime:'native'}
const ctx=load('packet Item[1] { value:int }')
const packet=packetCodec<{value:number}>(ctx,'Item')
const item=packet.unpack(packet.pack({value:13}))
const first=new Latest()
const sim=load('packet I[1]{seq:int,delta:int} packet F[2]{seq:int,value:int} state n=0 pub fn step(delta:int){n+=delta} pub fn anchor(value:int){n=value}')
const q=prediction<{delta:number}>(sim,{input:'I',snapshot:'F',capacity:8})
const sent=q.push({delta:2})
if(sent?.byteLength!==14 || q.pending!==1)throw Error('Missing prediction queue')
const sum=createSheet([2,4,['+',0,1]])
const a=auditJoin([1,1],[1,1])
console.log(demo.main(),create().main(5),item.value,first.accept(3),sum.get(2),a.rows,planKeys([1,2],[2,1]).moves)
`,
  )
  file(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        strict: true,
        module: 'esnext',
        moduleResolution: 'bundler',
        target: 'esnext',
        jsx: 'react-jsx',
        types: ['node', 'react'],
        noEmit: true,
      },
      include: ['*.ts', '*.tsx', '*.d.ts'],
    }),
  )
  file(
    'view.tsx',
    `import {VirtualList, PointCloud} from '@veyra-lang/react'
export const app=<><VirtualList label="Items" count={12} renderItem={i=>String(i)} />
  <PointCloud label="A" description="One point." x={[1]} y={[1]} domain={[0,2,0,2]}/></>`,
  )
  file(
    'simple.tsx',
    `/** @jsxImportSource @veyra-lang/react */
import {useState,createRows} from '@veyra-lang/react/dom'
export function records(host:HTMLUListElement){
  const list=createRows<{id:number,name:string}>(host,{key:r=>r.id,text:r=>r.name,keyAttribute:'data-id'})
  list.render([{id:1,name:'First'}])
  list.columns(Int32Array.of(7,8),[1,2])
  list.write([0],['Updated'])
  return list
}
export function Badge({n}:{n:number}){const [v,set]=useState(n);return <button onClick={()=>set(x=>x+1)}>{v}</button>}
export const app=<Badge n={3}/>`,
  )
  file(
    'vite.config.ts',
    `import {defineConfig} from 'vite'
import veyra from '@veyra-lang/vite'
export default defineConfig({plugins:[veyra()]})`,
  )
  bin('tsv', 'check')
  file('worker.vey', 'state rate=1 pub fn total(n:int=1)->int=rate*n')
  bin('tsv', 'types', '--node', 'worker.vey')
  assert.ok(existsSync(join(root, 'worker.d.vey.ts')))
  file(
    'server.mts',
    `import worker from './worker.vey'
import {load,instantiate,compile} from '@veyra-lang/veyra'
import {Latest,FrameReader,packetCodec} from '@veyra-lang/net'
const vm=instantiate(compile('packet Quote[1]{ value:int }'))
const q=new FrameReader(packetCodec<{value:number}>(vm,'Quote'),console.log)
worker.$globals.rate.value=6
console.log(worker.total(7),new Latest().accept(0),q.used,load('').manifest.version)`,
  )
  file(
    'tsconfig.node.json',
    JSON.stringify({
      compilerOptions: {
        strict: true,
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        target: 'ESNext',
        types: ['node'],
        lib: ['ESNext'],
        allowArbitraryExtensions: true,
        noEmit: true,
      },
      files: ['server.mts'],
    }),
  )
  bin('tsv', 'check', '-p', 'tsconfig.node.json')
  assert.ok(
    run(process.execPath, ['--import', '@veyra-lang/typescript/register', 'server.mts']).startsWith(
      '42 true 0',
    ),
  )
  file(
    'browser.mts',
    `import {channel,peers} from '@veyra-lang/net'
import {VM,load,packetCodec} from '@veyra-lang/veyra'
const vm:VM=load('packet Item[1] { value:int }')
const ex:WebAssembly.Exports=vm.exports
const dc:RTCDataChannel=(await peers()).tx
channel(dc,packetCodec(vm,'Item'))
`,
  )
  file(
    'tsconfig.web.json',
    JSON.stringify({
      compilerOptions: {
        strict: true,
        module: 'ESNext',
        moduleResolution: 'bundler',
        target: 'ESNext',
        types: [],
        lib: ['ESNext', 'DOM'],
        noEmit: true,
      },
      files: ['browser.mts'],
    }),
  )
  bin('tsv', 'check', '-p', 'tsconfig.web.json')
  assert.equal(bin('veyra-tsc', '--version'), bin('tsc', '--version'))
  const answer = '42 35 13 true 6 4 1'
  assert.equal(bin('tsv', 'run', 'entry.ts'), answer)
  assert.equal(
    run(process.execPath, ['--import', '@veyra-lang/typescript/register', 'entry.ts']),
    answer,
  )
  bin('tsv', 'build', 'entry.ts', '-o', 'bundle.mjs')
  assert.equal(run(process.execPath, ['bundle.mjs']), answer)
  file('index.html', '<!doctype html><body><script type="module" src="/entry.ts"></script></body>')
  bin('vite', 'build')
  assert.ok(existsSync(join(root, 'dist', 'index.html')))
  if (post) {
    const net = JSON.parse(bin('veyra-net', '--json'))
    assert.equal(net.rows.length, 4)
  }
}
