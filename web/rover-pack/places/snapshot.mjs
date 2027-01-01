// This is a build-time specialisation of the page's full pose copy.
// The simulation describes the columns itself. Emit direct property
// stores, leaving the camera, physics and network inputs untouched.
import { readFileSync } from 'node:fs'

const module = new WebAssembly.Module(readFileSync(new URL('../files/rover.wasm', import.meta.url)))
const section = WebAssembly.Module.customSections(module, 'veyra')[0]
const { arrays } = JSON.parse(new TextDecoder().decode(section))

function stores(groups, target, index) {
  const write = new Map()
  for (const group of groups) {
    for (const { name } of arrays) {
      if (!name.startsWith(group + '.')) continue
      const key = name.slice(group.length + 1)
      if (!/^[a-zA-Z_][a-zA-Z_0-9]*$/.test(key)) throw Error('Invalid display column: ' + name)
      write.set(key, target + '.' + key + '=' + group + '.' + key + '[' + index + ']')
    }
  }
  return [...write.values()].join(';')
}

// Mirrors readFrame. The contact patch replaces the nominal wheel surface.
export const snapshot = `if(e.cars.length>=16 && e.data?.patch && e.cars[0].readFrame) {
  const {body,wheel,patch}=e.data
  const stride=wheel.travel.length/body.x.length
  for(let i=0;i<e.cars.length;i++){
    const c=e.cars[i],t=n.cars[i]
    ${stores(['body'], 't', 'i')};
    t.tires=c.tires
    for(let j=0;j<c.wheels.length;j++){
      const w=t.wheels[j]??={},k=i*stride+j
      ${stores(['wheel', 'patch'], 'w', 'k')};
      w.hub=c.wheels[j].hub
      w.radius=c.wheels[j].radius
    }
    for(let j=0;j<5;j++){
      const a=t.mast[j],b=c.mast[j]
      a.x=b.x;a.y=b.y;a.z=b.z
    }
    t.mastX=c.mast[4].x
    t.mastZ=c.mast[4].z
    t.cargo=c.cargo?Object.assign(t.cargo??{},c.cargo):null
  }
  n.tick=e.tick
  return
}`
