// Headlights. No light of three.js: a lamp there costs every material something
// even when it is dark. Here a few rovers near the camera are uniforms that all
// materials share, and each place works out how much of the beams it gets.
/** How far the light goes, in metres. The garage shows the same number: upgrades.mjs. */
export const REACH = [12, 37]
/** Behind this many metres the shader adds nothing any more. */
const far = bar => 25 + 35 * bar
const SEEN = 0.012 // as bright as the night around it
/** Light on a flat road, `d` metres ahead, as the shader below works it out. */
export function shine(d, bar) {
  const near = Math.min(1, d / (1.9 + 9 * bar))
  const close = 0.35 + 0.65 * near * near * (3 - 2 * near)
  const fade = Math.max(0, 1 - (d / far(bar)) ** 2)
  return (
    ((1.5 + 1.1 * bar) * close * fade * fade * Math.sqrt(0.4 / d)) /
    (1 + d * d * 0.085 * 0.07 ** bar)
  )
}
/** How strong a bar has to be, 0..1, so that its light ends `reach` metres ahead. */
export function barFor(reach) {
  if (!(reach > REACH[0])) return 0
  let [a, b] = [0, 1]
  for (let k = 0; k < 16; k++) {
    const bar = (a + b) / 2
    if (shine(reach, bar) > SEEN) b = bar
    else a = bar
  }
  return b
}
export const LAMPS = [2, 4, 6, 8]
// Everything beside the road sees the beams of this many rovers. The first is your own.
export const BESIDE = [1, 1, 3, 4]

/** `headlights(place, normal, to the eye, sharpness, highlight)`: light of all beams at a place. */
export const beams = (count, seen = count) => `
#ifndef HEADLIGHTS
#define HEADLIGHTS
uniform vec4 headAt[${count}];
uniform vec4 headTo[${count}];
uniform vec4 headMore[${count}];
vec3 headlights(vec3 at,vec3 n,vec3 eye,float sharp,out vec3 shine){
  vec3 sum=vec3(0.);
  shine=vec3(0.);
  for(int i=0;i<${seen};i++){
    float power=headAt[i].w;
    if(power<.004) continue;
    vec3 d=at-headAt[i].xyz;
    vec3 f=headTo[i].xyz;
    float z=dot(d,f);
    float far=dot(d,d);
    if(z<.015||far>headMore[i].y) continue;
    vec3 r=vec3(-f.z,0.,f.x);
    float v=dot(d,cross(r,f))/z;
    // Two lamps side by side: near the rover one sees two pools, further away one.
    vec2 h=(vec2(abs(dot(d,r)))+vec2(-1.,1.)*headTo[i].w)/z;
    vec2 wide=exp(-h*h*8.)+.17*exp(-h*h*1.15);
    // The upper edge of the beam is sharp, so that nobody is blinded.
    float bar=headMore[i].x;
    float cut=mix(1.,.045+.5*bar,smoothstep(-.018,.022+.05*bar,v));
    float down=1./(1.+v*v*5.);
    float reach=.085*pow(.07,bar);
    float fade=1.-far/headMore[i].y;
    // Close to the rover the road is not brighter than two metres ahead.
    // A strong bar would only blind there: its light goes to where it is dark.
    float close=.35+.65*smoothstep(0.,1.9+9.*bar,z);
    float light=power*(wide.x+wide.y)*cut*down*close*fade*fade/(1.+far*reach);
    vec3 l=-d*inversesqrt(max(far,1e-4));
    float facing=dot(n,l);
    vec3 tone=mix(vec3(1.,.87,.66),vec3(.86,.94,1.),bar);
    sum+=tone*light*sqrt(max(0.,facing));
    if(sharp>0.){
      // The lamp itself in water or lacquer: a streak towards the eye.
      ${
        count > 6
          ? `
      // A wet street resolves two separate lamp images at close range.
      vec3 split=r*headTo[i].w;
      float a=max(0.,dot(n,normalize(eye+normalize(-d+split))));
      float b=max(0.,dot(n,normalize(eye+normalize(-d-split))));
      float glint=.5*(pow(a,sharp)+pow(b,sharp));`
          : 'float glint=pow(max(0.,dot(n,normalize(l+eye))),sharp);'
      }
      shine+=tone*power*glint*fade*.9/(1.+far*.05)*smoothstep(-.02,.1,facing);
    }
  }
  return sum;
}
#endif
`

/** Follows the rovers and fills the uniforms. */
export function heads(T, quality) {
  const count = LAMPS[quality] ?? 2
  const four = () => ({
    value: Array.from({ length: count }, () => new T.V4(0, -99, 0, 0)),
  })
  const uniforms = {
    headAt: four(),
    headTo: four(),
    headMore: four(),
    headGlow: { value: 0 },
  }
  const slots = Array.from({ length: count }, () => ({ car: -1, on: 0 }))
  const away = []
  const wanted = []
  return {
    uniforms,
    count,
    /**
     * `level` 0..1 how dark it is, `lampOf(i)` gives [x, y, z] of the right lamp
     * of a rover, `bar(i)` 0..1 the light bar on its roof, `left(i)` how much of it is seen.
     */
    update(cars, me, eye, level, dt, lampOf, bar, left) {
      uniforms.headGlow.value = level
      const { headAt, headTo, headMore } = uniforms
      if (level < 0.01) {
        for (let k = 0; k < count; k++) headAt.value[k].w = 0
        return
      }
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i]
        away[i] = i === me ? -1 : (c.x - eye.x) ** 2 + (c.z - eye.z) ** 2
      }
      // Your own lamps have the first place. The others go to the nearest rovers. One
      // that has a place keeps it until another is clearly nearer.
      wanted.length = 0
      if (cars[me]) wanted.push(me)
      for (let n = wanted.length; n < Math.min(count, cars.length); n++) {
        let best = -1
        let least = 900
        for (let i = 0; i < cars.length; i++) {
          if (wanted.includes(i)) continue
          let own = away[i]
          for (let k = 0; k < count; k++) if (slots[k].car === i) own *= 0.7
          if (own < least) {
            least = own
            best = i
          }
        }
        if (best >= 0) wanted.push(best)
      }
      for (let k = 0; k < count; k++) {
        const s = slots[k]
        if (!k && cars[me] && s.car !== me) {
          s.car = me
          s.on = 1
          for (let q = 1; q < count; q++) if (slots[q].car === me) slots[q].car = -1
        }
        const stays = s.car >= 0 && s.car < cars.length && wanted.includes(s.car)
        if (dt > 0.2) s.on = stays ? 1 : 0
        else s.on = Math.max(0, Math.min(1, s.on + (stays ? dt : -dt) * 5))
        if (!stays && s.on <= 0) {
          s.car = -1
          for (let w = 0; w < wanted.length && s.car < 0; w++) {
            let taken = false
            for (let q = 0; q < count; q++) taken ||= slots[q].car === wanted[w]
            if (!taken) s.car = wanted[w]
          }
          if (dt > 0.2 || dt === 0) s.on = s.car >= 0 ? 1 : 0
        }
        const at = headAt.value[k]
        const c = cars[s.car]
        if (!c) {
          at.w = 0
          continue
        }
        const [x, y, z] = lampOf(s.car)
        const cr = Math.cos(c.roll || 0)
        const sr = Math.sin(c.roll || 0)
        const cp = Math.cos(c.pitch || 0)
        const sp = Math.sin(c.pitch || 0)
        const cy = Math.cos(c.yaw)
        const sy = Math.sin(c.yaw)
        const g = -y * sr
        const m = y * cr
        const q = m * sp + z * cp
        at.set(c.x + g * cy - q * sy, c.y + m * cp - z * sp, c.z + g * sy + q * cy, 0)
        headTo.value[k].set(cp * sy, sp, -cp * cy, x)
        const b = bar(s.car)
        headMore.value[k].set(b, far(b) ** 2, 0, 0)
        at.w = level * s.on * (1.5 + 1.1 * b) * left(s.car)
      }
    },
  }
}
