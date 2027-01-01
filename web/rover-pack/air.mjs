// What a rover leaves in the air: smoke, soot, vapour, small fires, sparks and
// the light of the flame on the road. One mesh and one draw call for all rovers
// of a scene. A particle is written once; the shader moves it.
import { clouds } from './fire.mjs'

export const KIND = { smoke: 0, fire: 1, spark: 2, haze: 3, road: 4 }
const FIRST = 8 // these places are for the light on the road, one per rover

const VERTEX = `
attribute vec4 origin; // place, birth
attribute vec4 speed;  // speed, life
attribute vec4 colour; // colour, strength
attribute vec4 more;   // size at first and at last, kind, chance
attribute vec3 drift;  // rise, height of the ground, how fast it slows down
uniform float now; uniform vec3 wind;
varying vec2 st; varying vec4 paint; varying vec4 life; varying float high;
void main() {
  float t = now-origin.w, k = t/speed.w, kind = more.z;
  st = position.xy*2.0; paint = colour; life = vec4(k,kind,more.w,t);
  if(kind>3.5) {
    // Flat on the road, along the rover.
    if(colour.a<=0.001) { gl_Position = vec4(2.0,2.0,2.0,1.0); return; }
    vec3 along = speed.xyz, side = normalize(cross(vec3(0.0,1.0,0.0),along));
    gl_Position = projectionMatrix*viewMatrix*vec4(origin.xyz+side*position.x*more.x+along*position.y*more.y,1.0);
    high = 1.0;
    return;
  }
  if(k<0.0 || k>=1.0) { gl_Position = vec4(2.0,2.0,2.0,1.0); return; }
  float drag = drift.z, gone = (1.0-exp(-drag*t))/drag;
  bool spark = kind>1.5 && kind<2.5;
  vec3 p = origin.xyz+speed.xyz*gone+wind*(t-gone)*(spark ? 0.3 : 1.0);
  p.y += spark ? -3.6*t*t : drift.x*(t-0.5*gone);
  float size = mix(more.x,more.y,1.0-exp(-2.6*k));
  p.y = max(p.y,drift.y+(spark ? 0.006 : size*0.3));
  vec4 v = viewMatrix*vec4(p,1.0);
  if(spark) {
    vec3 w = (viewMatrix*vec4(speed.xyz*exp(-drag*t)+vec3(0.0,-7.2*t,0.0),0.0)).xyz;
    vec2 d = normalize(w.xy+vec2(1e-4));
    v.xy += d*position.x*(more.x+length(w.xy)*0.014)*2.0+vec2(-d.y,d.x)*position.y*more.x;
    high = 1.0;
  } else {
    float a = more.w*6.283+(more.w-0.5)*1.7*t;
    vec2 q = mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*size;
    v.xy += q;
    // Fade out just above the ground: no hard line where smoke meets the road.
    high = p.y+(vec4(q,0.0,0.0)*viewMatrix).y-drift.y;
    // A cloud right in front of the camera would only cost time and hide the road.
    paint.a *= smoothstep(0.25,0.85,-v.z);
    if(paint.a<0.002) { gl_Position = vec4(2.0,2.0,2.0,1.0); return; }
  }
  gl_Position = projectionMatrix*v;
}`
const FRAGMENT = `
varying vec2 st; varying vec4 paint; varying vec4 life; varying float high;
uniform sampler2D noise; uniform vec3 sun; uniform vec3 sunLight; uniform vec3 skyLight; uniform float now; uniform float glass;
void main() {
  float r = length(st), k = life.x, kind = life.y;
  if(kind<3.5 && r>=1.0) discard;
  if(kind>3.5) {
    // From the nozzles backwards, wide at the end; nothing under the body.
    float u = st.y*0.5+0.5, flick = 0.88+0.12*sin(now*67.0+life.z*9.0)*sin(now*41.0);
    float w = st.x/(0.42+0.58*u);
    float a = smoothstep(0.0,0.16,u)*(1.0-u)*(1.0-u)*exp(-3.6*w*w)*(1.0-st.x*st.x)*1.9*flick*paint.a;
    gl_FragColor = vec4(paint.rgb*a,0.0);
  } else if(kind>1.5 && kind<2.5) {
    float a = (1.0-r)*(1.0-r)*smoothstep(1.0,0.55,k)*paint.a;
    gl_FragColor = vec4(mix(paint.rgb,vec3(1.0),0.35*(1.0-k))*a*7.0*(1.0-0.6*k),a*0.5);
  } else {
    bool burns = kind>0.5 && kind<1.5;
    vec2 at = st*(burns ? 0.26 : 0.17)+vec2(life.z*3.7,life.z*8.9)+vec2(0.0,life.w*(burns ? 0.3 : 0.05));
    vec4 n = texture2D(noise,at)*0.68+texture2D(noise,at*2.7+0.3)*0.32;
    float body = 1.0-r*r;
    float d = burns ? body*(0.45+1.1*n.r)-0.14-(0.2+0.8*k)*n.g*(0.35+0.65*r) : body*(0.35+1.3*n.r)-0.28-0.62*k*k*n.g;
    d = smoothstep(0.0,burns ? 1.25 : 0.62,d);
    if(d<=0.003) discard;
    float a = d*paint.a*smoothstep(0.0,0.1,high);
    if(kind>2.5) {
      // Hot air: it only bends the light a little.
      float wave = sin((n.r*0.9+st.y*0.8-life.w*2.0)*7.0);
      a *= sin(3.14159*min(1.0,k*1.02));
      gl_FragColor = vec4((skyLight*0.5+sunLight*0.25)*a*(0.5+0.4*wave),a*(0.6-0.3*wave));
    } else if(burns) {
      // White where it is thick and young, red and ragged where it is thin.
      float heat = a*(1.2-0.95*k);
      vec3 c = paint.rgb*vec3(1.9,1.5,1.0)*heat+mix(paint.rgb,vec3(1.0,0.7,0.36),0.7)*heat*heat*heat*3.0;
      gl_FragColor = vec4(c,heat*0.6);
    } else {
      a *= smoothstep(0.0,0.09,k)*(1.0-k)*(1.0-0.35*k);
      // A round, lumpy ball that the sun lights from one side.
      vec3 up = normalize(vec3(st*0.8+(n.ba-0.5)*1.9,sqrt(max(0.0,1.0-r*r))+0.25));
      float lit = 0.5+0.5*dot(up,sun);
      float through = pow(max(0.0,-sun.z),4.0)*(1.0-d);
      vec3 c = paint.rgb*(skyLight*(0.75+0.25*n.g)+sunLight*(lit*lit+0.8*through));
      gl_FragColor = vec4(c*a,a);
    }
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  if(glass>0.5) gl_FragColor.a = max(gl_FragColor.a,max(gl_FragColor.r,max(gl_FragColor.g,gl_FragColor.b)));
}`

export function air(T, Data, scene, { room = 220 } = {}) {
  const uniforms = {
    now: { value: 0 },
    glass: { value: 0 },
    wind: { value: new T.V3() },
    noise: { value: clouds(T, Data) },
    sun: { value: new T.V3(0, 1, 0) },
    sunLight: { value: new T.V3(1, 1, 1) },
    skyLight: { value: new T.V3(0.5, 0.5, 0.5) },
  }
  const plane = new T.Plane(1, 1)
  const count = FIRST + room
  const g = plane
  const fields = {}
  for (const [name, size] of Object.entries({
    origin: 4,
    speed: 4,
    colour: 4,
    more: 4,
    drift: 3,
  })) {
    fields[name] = new T.InstancedAttribute(new Float32Array(count * size), size)
    fields[name].setUsage(35048)
    g.setAttribute(name, fields[name])
  }
  fields.origin.array.fill(-1e4)
  for (let k = 0; k < FIRST; k++) fields.more.setXYZW(k, 1, 1, KIND.road, k / FIRST)
  const material = new T.Shader({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    transparent: true,
    depthWrite: false,
    fog: false,
    side: 2,
    blending: 5,
    blendEquation: 100,
    blendSrc: 201,
    blendDst: 205,
  })
  const mesh = new T.Instanced(g, material, count)
  mesh.name = 'Smoke, sparks and light of the fire'
  mesh.frustumCulled = false
  mesh.renderOrder = 7
  scene.add(mesh)

  // Only what is new goes to the graphics card.
  const all = Object.values(fields)
  function whole(f) {
    f.clearUpdateRanges()
    f.addUpdateRange(0, f.array.length)
  }
  function touch(k) {
    for (const f of all) {
      if (f.updateRanges.length > 60) whole(f)
      else f.addUpdateRange(k * f.itemSize, f.itemSize)
      f.needsUpdate = true
    }
  }
  // A full starting grid must not evict the player's smoke and sparks.
  const reserved = Math.min(room - 1, Math.ceil(room * 0.37))
  let personal = 0,
    next = 0
  let clock = 0
  let until = 0
  let roads = 0
  let lamps = null
  const turn = new T.V3()
  function lights(camera) {
    if (!lamps) {
      lamps = { sun: null, sky: null }
      scene.traverse(o => {
        if ((o.isDirectionalLight || o.isSunLight) && !lamps.sun) lamps.sun = o
        if (o.isHemisphereLight) lamps.sky = o
      })
    }
    const { sun, sky } = lamps
    if (sun) {
      turn.copy(sun.position)
      if (sun.target) turn.sub(sun.target.position)
      turn.normalize().transformDirection(camera.matrixWorldInverse)
      uniforms.sun.value.copy(turn)
      const k = sun.visible === false ? 0 : sun.intensity / Math.PI
      uniforms.sunLight.value.set(sun.color.r * k, sun.color.g * k, sun.color.b * k)
    }
    const k = (sky ? sky.intensity / Math.PI : 0) + 0.12 * (scene.environmentIntensity ?? 1)
    const c = sky?.color
    uniforms.skyLight.value.set((c?.r ?? 1) * k, (c?.g ?? 1) * k, (c?.b ?? 1) * k)
  }
  mesh.onBeforeRender = (renderer, _, camera) => {
    uniforms.glass.value = +(renderer.getClearAlpha() < 1)
    lights(camera)
  }

  return {
    mesh,
    focus: false,
    get clock() {
      return clock
    },
    /** Moves the time. Call it once per frame. */
    step(dt, wind) {
      clock += dt
      uniforms.now.value = clock
      if (wind) uniforms.wind.value.set(wind[0], 0, wind[1])
      mesh.visible = clock < until || roads > 0
      roads = Math.max(0, roads - 1)
    },
    /**
     * A new particle. p and v are [x, y, z] in the world.
     * o: { kind, life, from, to, colour, alpha, rise, ground, drag, late }
     */
    add(p, v, o) {
      const k = FIRST + (this.focus && reserved ? personal : reserved + next)
      if (this.focus && reserved) personal = (personal + 1) % reserved
      else next = (next + 1) % (room - reserved)
      const born = clock + (o.late ?? 0)
      fields.origin.setXYZW(k, p[0], p[1], p[2], born)
      fields.speed.setXYZW(k, v[0], v[1], v[2], o.life)
      fields.colour.setXYZW(k, o.colour[0], o.colour[1], o.colour[2], o.alpha ?? 1)
      fields.more.setXYZW(k, o.from, o.to ?? o.from, o.kind, o.seed ?? Math.random())
      fields.drift.setXYZ(k, o.rise ?? 0, o.ground ?? -1e3, o.drag ?? 2.4)
      until = Math.max(until, born + o.life)
      touch(k)
    },
    /** The light of the flame of rover i on the road. */
    road(i, p, along, wide, long, colour, strength) {
      if (i >= FIRST) return
      fields.origin.setXYZW(i, p[0], p[1], p[2], 0)
      fields.speed.setXYZW(i, along[0], along[1], along[2], 1)
      fields.colour.setXYZW(i, colour[0], colour[1], colour[2], strength)
      fields.more.setXYZW(i, wide, long, KIND.road, i / FIRST)
      touch(i)
      if (strength > 0.001) roads = 3
    },
    /** Another race: nothing hangs in the air. */
    clear() {
      fields.origin.array.fill(-1e4)
      for (const f of all) whole(f)
      fields.origin.needsUpdate = true
      for (let k = 0; k < FIRST; k++) fields.colour.setXYZW(k, 0, 0, 0, 0)
      fields.colour.needsUpdate = true
      until = 0
    },
    dispose() {
      mesh.removeFromParent()
      g.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
}
