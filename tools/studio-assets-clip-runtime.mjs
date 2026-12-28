// Independent public API check. This small host has no Studio editor and
// loads no remote resource. The browser receives a local esbuild bundle.
import { chromium, webkit } from 'playwright-core'
import { build } from 'esbuild'
import { mkdirSync, writeFileSync as write } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const source = `
import { Stage } from './packages/engine/runtime.mjs'
import { StageView } from './packages/engine/view.mjs'
import { sampleScene } from './packages/engine/templates.mjs'
import { assetInfo, importAsset, modelFrame } from './packages/engine/assets/index.mjs'
import { harbourTern } from './web/studio/artwork-tern.mjs'

const file=importAsset(harbourTern(),{name:'courier.glb'})
const info=assetInfo(file)
const host=document.querySelector('main')
window.playClip=async function(mode,software){
  const level=sampleScene('empty')
  level.mode=mode
  level.appearance={backdrop:'plain',sky:'#7dbed4'}
  level.assets=[file]
  const actor=level.nodes.find(n=>n.kind==='player')
  actor.asset=file.id
  actor.scale=1.28
  actor.clip={index:0,moving:1,airborne:2,face:true}
  const game=new Stage(level),view=new StageView(host,{software})
  const frames={}
  const snapshot=async(label)=>{
    const blob=await view.snapshot({time:0})
    const data=new Uint8Array(await blob.arrayBuffer())
    let b64=''
    for(let i=0;i<data.length;i+=16384)b64+=String.fromCharCode(...data.subarray(i,i+16384))
    frames[label]=btoa(b64)
  }
  const position=()=>{
    view.recenter({x:game.state.playerX,y:game.state.playerY+.58,z:game.state.playerZ})
    view.zoom=7
    view.render({time:0})
  }
  try{
    view.setup(game)
    position()
    await snapshot('watch')
    const scene=JSON.stringify(game.level)
    for(let i=0;i<32;i++)game.step(2)
    position()
    const frame=modelFrame(info,actor.clip,game.state.tick,game.state)
    await snapshot('run')
    for(let i=0;i<24;i++)game.step(18)
    position()
    const flight=modelFrame(info,actor.clip,game.state.tick,game.state)
    await snapshot('flight')
    game.seek(32)
    position()
    await snapshot('rewind')
    const state=JSON.stringify(game.state)
    view.setClip(actor.id,{index:3,mode:'pose',offset:.65})
    await snapshot('signal')
    let caught=0
    for(const [id,clip] of [[actor.id,{index:14}],['missing',{index:1}],[actor.id,{index:3,offset:8,mode:'pose'}]]){
      try{view.setClip(id,clip)}catch{caught++}
    }
    await snapshot('afterError')
    view.setClip(actor.id,null)
    await snapshot('rest')
    const geos=[]
    for(let i=0;i<30;i++){
      view.setClip(actor.id,{index:i%4,offset:i/50})
      view.render({time:0})
      const shapes=view.view.renderer?.info.memory.geometries
      if(shapes!==undefined)geos.push(shapes)
    }
    view.setup(game)
    position()
    await snapshot('reset')
    return {path:view.path,frames,caught,frame,flight,geos,
      sameScene:JSON.stringify(game.level)===scene,sameState:state===JSON.stringify(game.state)}
  } finally{
    view.dispose()
    game.dispose()
  }
}
`
const output = resolve('.tmp/studio-clips/runtime')
mkdirSync(output, { recursive: true })
const bundle = await build({
  stdin: { contents: source, resolveDir: process.cwd() },
  bundle: true,
  format: 'iife',
  target: 'es2022',
  platform: 'browser',
  write: false,
  alias: {
    '@veyra-lang/veyra/trace': resolve('src/trace.mjs'),
    '@veyra-lang/veyra': resolve('src/index.mjs'),
  },
})
const errors = []
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({
    headless: true,
    ...(engine === chromium && process.platform === 'darwin'
      ? { channel: 'chromium', args: ['--use-angle=metal'] }
      : {}),
  })
  try {
    const page = await browser.newPage({
      viewport: { width: 640, height: 420 },
      deviceScaleFactor: 1,
    })
    page.on('pageerror', err => errors.push(err.message))
    await page.route(/^https?:/, request => {
      errors.push('Unexpected request')
      return request.abort()
    })
    await page.setContent(
      '<!doctype html><meta charset="utf-8"><title>Clip verification</title><style>body{margin:0}main{width:640px;height:420px}</style><main></main>',
    )
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    for (const [mode, software] of [
      ['3d', false],
      ['3d', true],
      ['2d', false],
    ]) {
      const label = engine.name() + '-' + mode + (software ? '-software' : '')
      const r = await page.evaluate(([mode, cpu]) => window.playClip(mode, cpu), [mode, software])
      const { frames, geos } = r
      for (const [id, value] of Object.entries(frames))
        write(output + '/' + label + '-' + id + '.png', Buffer.from(value, 'base64'))
      assert.equal(r.frame.index, 1)
      assert.equal(r.flight.index, 2)
      assert.equal(r.caught, 3)
      assert(r.sameScene && r.sameState)
      assert(frames.run === frames.rewind)
      assert(frames.signal === frames.afterError)
      assert(frames.run === frames.reset)
      assert.equal(
        new Set([frames.watch, frames.run, frames.flight, frames.signal, frames.rest]).size,
        5,
      )
      if (geos.length)
        assert(Math.max(...geos) - Math.min(...geos) <= 1, 'Geometry leaked during clip switching')
      assert.equal(await page.locator('canvas').count(), 0)
      console.log(
        label,
        r.path,
        '5 poses, 3 exact matches, 3 rejected switches, 30 temporary settings',
      )
    }
  } finally {
    await browser.close()
  }
}
assert.deepEqual(errors, [])
