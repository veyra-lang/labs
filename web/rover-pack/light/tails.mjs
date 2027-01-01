// Light that a rover throws on the road behind and below it: the flame of the turbo,
// the brake strip, the coloured light under the body. The shader of the road adds it,
// so it lies on every surface: leaning, curved, over a crest. No flat sheets.
import { MOST } from './stand.mjs'

const REACH = 2.6
const HIGH = 0.17 // the flame is this far above the road

export function tails(T) {
  const four = (w = 0) => ({
    value: Array.from({ length: MOST }, () => new T.V4(0, -99, 0, w)),
  })
  const uniforms = {
    // Begin of the flame and its strength.
    tailAt: four(),
    // From there to its end, and how hard the rover brakes.
    tailTo: four(),
    // Colour of the flame, and how strong the light under the body is.
    tailHue: four(),
    underHue: { value: new T.V3() },
    tailOn: { value: 0 },
  }
  const { tailAt, tailTo, tailHue } = uniforms
  const seen = new Uint8Array(MOST)
  const slots = Array.from({ length: MOST }, (_, i) => i)
  return {
    uniforms,
    /**
     * Area parts gives the flame of a rover in every frame: `p` the middle of the lit
     * strip on the road, `along` its direction, `long` its length, strength 0..1.
     */
    flame(i, p, along, wide, long, colour, strength) {
      i = slots.indexOf(i)
      if (i < 0) return
      const at = tailAt.value[i]
      const half = long / 2
      at.set(
        p[0] - along[0] * half,
        p[1] - along[1] * half + HIGH,
        p[2] - along[2] * half,
        strength,
      )
      const to = tailTo.value[i]
      const part = 0.62 * long
      to.set(along[0] * part, along[1] * part, along[2] * part, to.w)
      tailHue.value[i].set(colour[0], colour[1], colour[2], tailHue.value[i].w)
      seen[i] = 2
    },
    /** Once per frame: `glow` is the colour under your own rover or null, `lamps` 0..1 the dark, `left(i)` how much of a rover is seen. */
    update(cars, me, only, glow, lamps, time, left, selected) {
      let any = 0
      for (let slot = 0; slot < MOST; slot++) {
        const i = selected?.[slot] ?? slot
        if (i !== slots[slot]) {
          slots[slot] = i
          seen[slot] = 0
        }
        const at = tailAt.value[slot]
        const to = tailTo.value[slot]
        const hue = tailHue.value[slot]
        const car = cars[i]
        const there = car && !(only >= 0 && only !== i)
        // Nobody spoke of this flame for two frames: it is out.
        if (seen[slot]) seen[slot]--
        const burns = there && seen[slot] && at.w > 0.004
        // The flame is never still.
        if (burns) at.w *= 0.9 + 0.1 * Math.sin(time * 67 + i * 9) * Math.sin(time * 41 + i)
        else {
          at.w = 0
          if (there) {
            const c = Math.cos(car.yaw || 0)
            const s = Math.sin(car.yaw || 0)
            at.x = car.x - s * 0.44
            at.y = car.y + 0.42
            at.z = car.z + c * 0.44
          }
        }
        to.w = there
          ? Math.max(0, Math.min(1, car.brake || 0)) * (0.35 + 0.65 * lamps) * left(i)
          : 0
        hue.w = there && glow && i === me ? (0.5 + 0.5 * lamps) * left(i) : 0
        any = Math.max(any, at.w, to.w, hue.w)
      }
      if (glow) uniforms.underHue.value.set(glow[0], glow[1], glow[2])
      uniforms.tailOn.value = any
    },
  }
}

/** `tails(at, n, under)`: light on a place of the road; `under` is the glow below the body. */
export const TAILS = `
  uniform vec4 tailAt[${MOST}];
  uniform vec4 tailTo[${MOST}];
  uniform vec4 tailHue[${MOST}];
  uniform vec3 underHue;
  uniform float tailOn;
  vec3 tails(vec3 at,vec3 n,out vec3 under){
    vec3 sum=vec3(0.);
    under=vec3(0.);
    for(int i=0;i<${MOST};i++){
      vec3 p=at-tailAt[i].xyz;
      float far=dot(p,p);
      if(far>${(REACH * REACH).toFixed(2)}) continue;
      float rim=1.-far/${(REACH * REACH).toFixed(2)};
      rim*=rim;
      float heat=tailAt[i].w;
      if(heat>.002){
        vec3 way=tailTo[i].xyz;
        float t=clamp(dot(p,way)/max(.001,dot(way,way)),0.,1.);
        vec3 r=way*t-p;
        float q=dot(r,r);
        float facing=clamp(.35+.65*dot(n,r)*inversesqrt(q+1e-5),0.,1.);
        float d=1.+q*6.;
        sum+=tailHue[i].rgb*(heat*rim*(1.-.6*t)*facing/(d*d));
      }
      float stop=tailTo[i].w;
      if(stop>.004){
        float facing=clamp(.3-.7*dot(n,p)*inversesqrt(far+1e-5),0.,1.);
        sum+=vec3(1.,.03,.01)*(stop*rim*facing/(1.+far*5.));
      }
      float glow=tailHue[i].w;
      if(glow>0.){
        vec4 turn=standTurn[i];
        vec3 d=at-standAt[i].xyz;
        vec2 q=vec2(d.x*turn.x+d.z*turn.y,d.z*turn.x-d.x*turn.y)/vec2(.42,.6);
        under=underHue*(glow*exp(-dot(q,q)*1.3)*(1.-smoothstep(.2,.4,abs(d.y))));
      }
    }
    return sum;
  }
`
