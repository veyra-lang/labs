import * as R from '../render/index.mjs'
import { randomSeed } from './fields.mjs'

// The seed and simulated time determine every particle, including on rewind.
export function dustCloud({ max = 1200, seed = 182 } = {}) {
  if (!Number.isInteger(max) || max < 1 || max > 65536)
    throw RangeError('Choose between 1 and 65536 dust motes.')
  const random = randomSeed(seed)
  const xyz = new Float32Array(max * 3),
    seeds = new Float32Array(max * 2)
  for (let i = 0; i < max; i++) {
    xyz.set([(random() - 0.5) * 8, random() * 5, random() * 6 - 2.8], i * 3)
    seeds.set([random() * 6.28, random()], i * 2)
  }
  const geo = new R.Geometry()
  geo.setAttribute('position', new R.Attribute(xyz, 3))
  geo.setAttribute('seed', new R.Attribute(seeds, 2))
  const uniforms = {
    time: { value: 0 },
    resolution: { value: 720 },
    power: { value: 1 },
    tint: { value: new R.RGB() },
  }
  const shader = new R.Program({
    uniforms,
    blending: 'add',
    depthWrite: false,
    transparent: true,
    toneMapped: false,
    vertexShader: `
      attribute vec2 seed;
      uniform float time,resolution;
      varying float glint;
      void main(){
        float phase=seed.x+time*(.17+.12*seed.y);
        vec3 p=position+vec3(.31*sin(phase),.24*sin(phase*1.3),.15*cos(phase));
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(resolution*(.014+.052*seed.y*seed.y)/max(-mv.z,1.),1.8,24.);
        glint=(.37+.63*abs(sin(phase*2.7)))*(.23+.88*seed.y);
      }
    `,
    fragmentShader: `
      varying float glint;
      uniform float power;
      uniform vec3 tint;
      void main(){
        vec2 delta=gl_PointCoord-.5;
        float r=dot(delta,delta);
        float profile=exp(-r*36.)*.88+exp(-r*10.)*.24;
        gl_FragColor=vec4(tint*2.8,power*profile*glint);
      }
    `,
  })
  const object = new R.Points(geo, shader)
  object.frustumCulled = false
  object.name = 'Sunlit dust'
  return {
    object,
    update(time, height, amount, count, colour) {
      object.visible = amount > 0
      uniforms.time.value = time
      uniforms.resolution.value = height
      uniforms.power.value = amount
      uniforms.tint.value.copy(colour)
      geo.setDrawRange(0, Math.min(max, Math.ceil(amount * count)))
    },
    dispose() {
      geo.dispose()
      shader.dispose()
    },
  }
}
