import { showLength } from '../events.mjs'

// Both events live in the sky shader already used by the road and the
// environment map. No post pass, reflection scene or extra light source.
const SHADE = [0.67, 0.77, 0.73]
const ECLIPSE = `
  if(act.x > 0.001){
    vec3 axis = normalize(vec3(glowAt.z,0.,-glowAt.x));
    float r = length(ray-glowAt);
    float d = length(ray-normalize(glowAt+axis*act.y));
    float sunDisc = 1.-smoothstep(.053,.056,r);
    float moonDisc = 1.-smoothstep(.051,.054,d);
    float halo = exp(-57.*abs(r-.056));
    sky += act.x*vec3(1.6,.84,.36)*(3.2*sunDisc+halo);
    sky = mix(sky,vec3(.008,.009,.035),moonDisc*act.x);
  }
`

const AURORA = `
  if(act.x > .001 && ray.y > .03){
    float t = seconds*.36;
    float sway = dot(ray.xz,vec2(1.3,1.8));
    float y = ray.y - .05*sin(sway*4.+t) - .061*sin(sway+t*.61);
    float beams = .5+.5*sin(67.*sway+7.*a.r+t);
    float band = smoothstep(.05,.22,y)*(1.-smoothstep(.21,.43,y));
    float edge = smoothstep(.11,.19,y)*(1.-smoothstep(.17,.21,y));
    vec3 dye = mix(vec3(.025,.93,.61),vec3(.38,.094,.87),smoothstep(.16,.36,y));
    sky += dye*(band*(.17+.09*beams+.37*billow)+edge*.24)*act.x;
  }
`

export function skyEvent(id, length, dome, source) {
  const code = id === 56 ? ECLIPSE : id === 70 ? AURORA : null
  if (!code) return null
  const act = { value: [0, 0] }
  dome.material.uniforms.act = act
  dome.material.fragmentShader =
    'uniform vec2 act;\n' + source.replace('gl_FragColor=', code + 'gl_FragColor=')
  const duration = showLength(length)
  const smooth = x => {
    x = Math.max(0, Math.min(1, x))
    return x * x * (3 - 2 * x)
  }
  return (seconds, light) => {
    const p = seconds / duration
    if (id === 70) {
      act.value[0] = smooth((p - 0.61) / 0.2)
      return
    }
    const depth = smooth((p - 0.21) / 0.21) * smooth((0.78 - p) / 0.22)
    act.value[0] = depth
    act.value[1] = 0.49 * (p - 0.49)
    if (depth <= 0) return
    light.sun *= 1 - 0.96 * depth
    light.sky *= 1 - 0.28 * depth
    light.flare *= 1 - 0.96 * depth
    light.stars = Math.max(light.stars, 0.73 * depth)
    light.lamps = Math.max(light.lamps, 0.94 * depth)
    for (let i = 0; i < 3; i++) {
      light.horizon[i] *= 1 - depth * SHADE[i]
      light.zenith[i] *= 1 - 0.86 * depth
    }
    // The lower disc stays visible from the driver's seat as it passes
    // the observatories on the coast. The sky direction stays continuous.
    light.glow[1] += (0.24 - light.glow[1]) * depth
    const scale = 1 / Math.hypot(...light.glow)
    for (let i = 0; i < 3; i++) light.glow[i] *= scale
  }
}
