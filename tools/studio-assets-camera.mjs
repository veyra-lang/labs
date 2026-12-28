// Local projection and frame probe. This isolates camera work from the
// editor's 24 Hz idle drawing policy and browser animation scheduling.
import { build } from 'esbuild'
import { chromium, webkit } from 'playwright-core'
import { mkdirSync, writeFileSync as write } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const root = resolve('.tmp/studio-appearance')
mkdirSync(root, { recursive: true })
const engine = process.argv.includes('--webkit') ? webkit : chromium
const source = (
  await build({
    stdin: {
      contents: `
    import { Stage } from './packages/engine/runtime.mjs'
    import { StageView } from './packages/engine/view.mjs'
    import { sampleScene } from './packages/engine/templates.mjs'
    window.measure=async ({mode,software,width,height})=>{
      const host=document.getElementById('host')
      host.style.width=width+'px'
      host.style.height=height+'px'
      const view=new StageView(host,{software,quality:1})
      const results=[]
      let game
      const take=(ms,p)=>+ms.toSorted((a,b)=>a-b)[Math.ceil(ms.length*p)-1].toFixed(3)
      const inspect=(x,y,z)=>{
        const screen=view.project(x,y,z)
        const point=view.point(screen.x,screen.y,y)
        return Math.hypot(point.x-x,point.y-y,point.z-z)
      }
      try{
        for(const backdrop of ['classic','city','draft','plain','transparent']){
          const level=sampleScene('orchard')
          level.mode=mode
          level.appearance={backdrop}
          level.shot={mode:'fixed',x:-.55,y:.9,z:0,yaw:-20,pitch:32,zoom:1.04}
          game?.dispose()
          game=new Stage(level)
          const setup=performance.now()
          view.setup(game)
          const t0=performance.now()
          const gl=view.path==='WebGL 2'?view.canvas.getContext('webgl2'):null
          const c=gl?null:view.canvas.getContext('2d')
          const pixel=new Uint8Array(4)
          const submit=[],sync=[]
          let worldError=0
          let first
          for(let index=0;index<32;index++){
            const start=performance.now()
            view.orbit(.001,.0005)
            view.recenter({x:-.55+index*.014,y:.9,z:0})
            view.render({editing:true,selection:-1,time:index/120})
            const fed=performance.now()
            // Read one pixel to include queued GPU work in a separate,
            // explicitly synchronized measurement. No FPS is inferred.
            if(gl)gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
            else c.getImageData(0,0,1,1)
            const done=performance.now()
            if(!index)first=done-t0
            if(index>=8){
              submit.push(fed-start)
              sync.push(done-start)
            }
            for(const x of [-7,-2,2,7]){
              const z=mode==='2d'?0:Math.sin(index*.3+x)
              worldError=Math.max(worldError,inspect(x,x*.02,z))
            }
          }
          const shot=view.capture()
          const projected=view.project(3,1,0)
          view.home(false)
          view.render({editing:true,time:0})
          const edited=game.level
          edited.shot=shot
          game.dispose()
          game=new Stage(edited)
          view.setup(game)
          view.render({editing:true,time:0})
          const actual=view.project(3,1,0)
          const pixelError=Math.hypot(actual.x-projected.x,actual.y-projected.y)
          results.push({
            backdrop,renderer:view.path,width,height,samples:sync.length,
            setupMs:+(t0-setup).toFixed(3),firstSyncedFrameMs:+first.toFixed(3),
            submitMedianMs:take(submit,.5),submitP95Ms:take(submit,.95),
            syncedMedianMs:take(sync,.5),syncedP95Ms:take(sync,.95),
            maxProjectionError:worldError,restoredPixelError:pixelError,
          })
        }
      }finally{view.dispose();game?.dispose()}
      return results
    }
  `,
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: 'iife',
    platform: 'browser',
    write: false,
    minify: true,
    target: 'es2022',
  })
).outputFiles[0].text
const browser = await engine.launch({
  headless: true,
  ...(engine === chromium && process.platform === 'darwin'
    ? { channel: 'chromium', args: ['--use-angle=metal'] }
    : {}),
})
const errors = []
const evidence = {
  engine: engine.name(),
  version: browser.version(),
  deviceScaleFactor: 1,
  rows: [],
}
try {
  const page = await browser.newPage({
    viewport: { width: 1024, height: 640 },
    deviceScaleFactor: 1,
  })
  page.on('pageerror', err => errors.push(err.message))
  await page.context().route(/^https?:/, r => r.abort())
  await page.setContent('<!doctype html><meta charset="utf-8"><div id="host"></div>')
  await page.addScriptTag({ content: source })
  for (const [width, height] of [
    [960, 540],
    [390, 315],
  ])
    for (const [mode, software] of [
      ['3d', false],
      ['3d', true],
      ['2d', false],
    ]) {
      const rows = await page.evaluate(opts => window.measure(opts), {
        mode,
        software,
        width,
        height,
      })
      for (const row of rows) {
        assert.ok(row.maxProjectionError < 1e-6, JSON.stringify(row))
        assert.ok(row.restoredPixelError < 0.01, JSON.stringify(row))
      }
      evidence.rows.push(...rows)
    }
  assert.deepEqual(errors, [])
  const path = root + '/' + engine.name() + '-camera.json'
  write(path, JSON.stringify(evidence, null, 2) + '\n')
  for (const row of evidence.rows.filter(r => r.backdrop === 'city')) console.log(row)
  console.log('Saved', evidence.rows.length, 'samples in', path)
} finally {
  await browser.close()
}
