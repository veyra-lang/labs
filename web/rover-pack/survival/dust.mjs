// Dust that the wheels of the barriers push up when they stop, and a little
// when they start. One mesh for the few barriers near the rover on the screen;
// the shader does the rest from the tick of the race.
import { MOVE } from './rule.mjs'

const MOST = 26 // barriers
const LIFE = 96 // ticks

//             asphalt   brick     timber    sand      mud       snow      ice       wet       stone
const TONES = [
  0x9b948a, 0xa48f7f, 0xa9977d, 0xd3b98c, 0x7b604a, 0xeef3f8, 0xe6f0f6, 0xaab0b3, 0xaaa59b,
]

export function dust(host, scene) {
  const { T, W } = host
  const plane = new T.Plane(1, 1)
  const g = new T.Geometry()
  for (const name of ['position', 'normal', 'uv']) g.setAttribute(name, plane.getAttribute(name))
  g.setIndex(plane.index)
  const spot = new T.InstancedAttribute(new Float32Array(MOST * 2 * 4), 4) // place, tick
  const way = new T.InstancedAttribute(new Float32Array(MOST * 2 * 4), 4) // drift, size, seed
  g.setAttribute('spot', spot)
  g.setAttribute('way', way)
  const clock = { value: 0 }
  const material = new W.Lambert({ transparent: true, depthWrite: false })
  material.onBeforeCompile = shader => {
    shader.uniforms.clock = clock
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
  attribute vec4 spot;
  attribute vec4 way;
  uniform float clock;
  varying vec3 puff;`,
      )
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.0,1.0,0.0);')
      .replace(
        '#include <project_vertex>',
        `float age=(clock-spot.w)/${LIFE.toFixed(1)};
  float on=step(0.0,age)*step(age,1.0);
  float size=way.z*(0.35+1.1*sqrt(clamp(age,0.0,1.0)))*on;
  vec3 middle=spot.xyz+vec3(way.x,0.0,way.y)*sqrt(clamp(age,0.0,1.0))+vec3(0.0,0.05+0.16*age,0.0);
  vec4 mvPosition=viewMatrix*vec4(middle,1.0);
  mvPosition.xy+=position.xy*size*vec2(1.5,0.8);
  gl_Position=projectionMatrix*mvPosition;
  puff=vec3(uv,on*(1.0-age)*min(1.0,age*9.0)*smoothstep(0.7,1.6,-mvPosition.z));`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n  varying vec3 puff;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  vec2 r=puff.xy*2.0-1.0;
  diffuseColor.a=puff.z*0.5*pow(max(0.0,1.0-dot(r,r)),1.4);`,
      )
  }
  material.customProgramCacheKey = () => 'closing-dust'
  const mesh = new T.Instanced(g, material, MOST * 2)
  mesh.frustumCulled = false
  mesh.name = 'Dust of the barriers'
  mesh.visible = false
  scene.add(mesh)
  const best = []
  return {
    mesh,
    /** Take the barriers around x, z for this closing. `list`: { x, y, z, ox, oz, wait }. */
    take(list, x, z, start, surface) {
      best.length = 0
      for (const b of list) {
        const far = (b.x - x) ** 2 + (b.z - z) ** 2
        if (far > 484) continue
        best.push({ b, far })
      }
      best.sort((a, b) => a.far - b.far)
      let n = 0
      for (const { b } of best.slice(0, MOST))
        for (const stop of [0, 1]) {
          const at = start + b.wait + (stop ? MOVE - 26 : 4)
          const side = stop ? -0.34 : 0.2
          const x = stop ? b.x : b.fx
          const y = stop ? b.y : b.fy
          const z = stop ? b.z : b.fz
          spot.array.set([x + b.ox * 0.1, y, z + b.oz * 0.1, at], n * 4)
          way.array.set([b.ox * side, b.oz * side, stop ? 0.85 : 0.5, 0], n * 4)
          n++
        }
      mesh.count = n
      spot.needsUpdate = way.needsUpdate = true
      material.color.set(TONES[surface] ?? TONES[0])
    },
    update(tick, on) {
      clock.value = tick
      mesh.visible = on && mesh.count > 0
    },
    dispose() {
      scene.remove(mesh)
      plane.dispose()
      g.dispose()
      material.dispose()
    },
  }
}
