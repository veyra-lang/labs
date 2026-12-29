// Real WebGL readback. The same geometry uses both indexed and unindexed paths.
import { build } from 'esbuild'
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const source = `
import * as R from './packages/engine/render/index.mjs'
function check(){
 const renderer=new R.Renderer({canvas:document.createElement('canvas'),antialias:false})
 const gl=renderer.getContext()
 renderer.setSize(60,40,false)
 const geo=new R.Geometry({positions:[-.29,-.5,0,.29,-.5,0,0,.5,0],indices:[0,1,2]})
 const a=new R.InstanceBuffer(new Float32Array([
   -.67,0,0,0,1,1,1,0,
   0,0,0,0,1,1,1,0,
   .67,0,0,0,1,1,1,0]),8)
 const b=new R.InstanceAttribute(new Uint8Array([0,5,25]),1)
 geo.instanceCount=3
 geo.setAttribute('offsets',a.field()).setAttribute('gain',a.field(4,4)).setAttribute('selector',b)
 const palette=Array.from({length:26},()=>new R.RGB(0))
 palette[0].set(0xff0000);palette[5].set(0x00ff00);palette[25].set(0x0000ff)
 const material=new R.Program({uniforms:{palette:{value:palette}},
 vertexShader:'in vec4 offsets; in vec4 gain; in float selector; uniform vec3 palette[26]; out vec3 shade;void main(){shade=palette[int(selector)]*gain.rgb;gl_Position=vec4(position+offsets.xyz,1.);}',
 fragmentShader:'in vec3 shade;out vec4 finalColour;void main(){finalColour=vec4(shade,1.);}'})
 const node=new R.Mesh(geo,material),world=new R.Scene(),camera=new R.Perspective(55,1.5,.1,10)
 camera.position.z=3;world.add(node)
 const read=()=>{
    renderer.render(world,camera)
    const result=[]
    for(const x of [10,30,50]){
       const p=new Uint8Array(4)
       gl.readPixels(x,20,1,1,gl.RGBA,gl.UNSIGNED_BYTE,p)
       result.push(...p.slice(0,3))
    }
    if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL rejected the instance stream')
    return [result,renderer.info.render.triangles]
 }
 const records=[read()]
 a.array[12]=.5
 a.array[13]=0
 a.addUpdateRange(12,2).needsUpdate=true
 b.array[1]=0;b.addUpdateRange(1,1).needsUpdate=true
 records.push(read())
 material.uniforms.palette.value=new Float32Array(palette.flatMap(c=>[c.r,c.g,c.b]))
 geo.setIndex(null)
 geo.instanceCount=2
 records.push(read())
 geo.instanceCount=0
 records.push(read())
 geo.dispose();material.dispose();renderer.dispose()
 return records
}
window.record=check
`
const result = await build({
  stdin: { contents: source, resolveDir: root },
  format: 'iife',
  platform: 'browser',
  bundle: true,
  write: false,
})
for (const type of [chromium, webkit]) {
  const browser = await type.launch(
    type === chromium
      ? { headless: true, channel: 'chromium', args: ['--use-angle=metal'] }
      : { headless: true },
  )
  try {
    const tab = await browser.newPage()
    await tab.addScriptTag({ content: result.outputFiles[0].text })
    const frames = await tab.evaluate(() => window.record())
    assert.deepEqual(frames[0], [[255, 0, 0, 0, 255, 0, 0, 0, 255], 3])
    const green = frames[1][0][3]
    assert.ok(green === 127 || green === 128)
    assert.deepEqual(frames[1], [[255, 0, 0, green, 0, 0, 0, 0, 255], 3])
    assert.deepEqual(frames[2], [[255, 0, 0, green, 0, 0, 0, 0, 0], 2])
    assert.deepEqual(frames[3], [Array(9).fill(0), 0])
    console.log(type.name(), 'four GPU readbacks passed')
  } finally {
    await browser.close()
  }
}
