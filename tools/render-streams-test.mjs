// Real WebGL readback. The same geometry uses both indexed and unindexed paths.
import { build } from 'esbuild'
import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const source = `
import * as R from './packages/engine/render/index.mjs'
import {Stage} from './packages/engine/runtime.mjs'
import {StageView} from './packages/engine/view.mjs'
import {worldBases,worldVector} from './packages/engine/scene.mjs'
import {depthScene} from './tests/projection-fixture.mjs'

window.checkPose=()=>{
  const level=depthScene()
  level.appearance={backdrop:'transparent'}
  level.nodes.find(n=>n.id==='rail').transform={rotationY:90,scaleX:1.75,scaleZ:0.65}
  level.nodes.find(n=>n.id==='deck').transform={rotationY:8,rotationZ:12}
  const game=new Stage(level),m=worldBases(level).get('deck')
  for(let k=0;k<60;k++)game.step()
  const i=game.objects.findIndex(n=>n.id==='deck')
  const a=game.vm.arrays
  const x=a['item.x'][i],y=a['item.y'][i],z=a['item.z'][i]
  a['item.enabled'].fill(0)
  a['item.enabled'][i]=1
  const offset=worldVector(m,{x:2.35,y:-0.22,z:0})
  const host=document.body.appendChild(document.createElement('div'))
  host.style.cssText='width:640px;height:420px'
  const result=[]
  for(const software of [false,true]){
    const view=new StageView(host,{software,quality:1})
    view.setup(game)
    view.recenter({x,y,z})
    view.render({time:0.5})
    const p=view.project(x+offset.x,y+offset.y,z+offset.z)
    const selection=view.pick(p.x,p.y)
    let alpha
    if(software){
      alpha=view.canvas.getContext('2d').getImageData(p.x,p.y,1,1).data[3]
    }else{
      const gl=view.canvas.getContext('webgl2')
      const pixel=new Uint8Array(4)
      gl.readPixels(Math.floor(p.x),view.canvas.height-1-Math.floor(p.y),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
      alpha=pixel[3]
      const e=view.view.objects[i].group.matrixWorld.elements
      const pose=[m[0],m[1],m[2],0,m[3],m[4],m[5],0,m[6],m[7],m[8],0,x,y,z,1]
      if(pose.some((v,k)=>Math.abs(e[k]-v)>1e-5))throw Error('The rendered basis differs from the controller.')
    }
    result.push([view.path,selection===i,alpha>0])
    view.dispose()
  }
  game.dispose()
  host.remove()
  return result
}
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
    const pose = await tab.evaluate(() => window.checkPose())
    assert.deepEqual(pose, [
      ['WebGL 2', true, true],
      ['Canvas axonometric', true, true],
    ])
    console.log(type.name(), 'four GPU readbacks and transformed WebGL and Canvas picking passed')
  } finally {
    await browser.close()
  }
}
