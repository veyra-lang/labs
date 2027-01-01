// The flame of a turbine. Every nozzle has a small volume of hot gas behind it.
// The shader walks through the volume, so the flame looks right from behind,
// from the side and from above, and no surface shows an edge.
//
// Lengths in the shader are in radii of the nozzle: z = 0 is its mouth.
const PLAIN = lit({ root: [0.13, 0.3, 1.2], body: [1, 0.24, 0.018], tip: [0.85, 0.07, 0.006] })
const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const rgb = hex => {
  const n = parseInt(hex.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255].map(v => linear(v / 255))
}
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k)

// The light of the flame on the rover and on the road.
function lit(p) {
  p.light = p.body.map((v, k) => v + p.root[k] * 0.2)
  p.road = p.body.map((v, k) => v * 0.8 + p.root[k] * 0.05)
  return p
}

/** The colours of a flame for a turbo trail, null = kerosene. */
export function palette(colors) {
  if (!colors?.length) return PLAIN
  const [a, b] = [rgb(colors[0]), rgb(colors.at(-1))]
  return lit({ root: mix(a, [0.55, 0.75, 1.5], 0.35), body: a, tip: mix(b, a, 0.15) })
}

const SHAPE = `
uniform vec4 shape;  // length, how torn it is, where it starts, brightness
uniform vec4 rupture; // damaged nozzle, force, sole flame, direction
float pulse(float nozzle) { return abs(rupture.x-nozzle)<0.25 ? rupture.y : 0.0; }
uniform vec4 lean;   // where the tip goes: x, y; seconds; how wide it is
float wide(float u) { return mix(0.8+0.22*smoothstep(0.0,0.18,u),0.3,smoothstep(0.16,0.95,u))*lean.w; }
vec2 middle(float u) { return lean.xy*u*u; }
`
const VERTEX = `
attribute vec2 jet; // seed, power
varying vec3 at; varying vec3 eye; varying vec2 own;
${SHAPE}
void main() {
  own = jet;
  float spit = pulse(jet.x);
  if (rupture.z>.5 && spit<.001) { gl_Position=vec4(2.,2.,2.,1.); return; }
  float far = shape.x*(0.8+0.2*jet.y)*(1.+spit*.24);
  float u = position.z;
  vec3 p = vec3(position.xy*(wide(u)*1.5+0.25+0.5*u)+middle(u),u*far);
  p.xy += vec2(rupture.w*.68,.82)*spit*u*u;
  at = p;
  mat4 place = modelMatrix*instanceMatrix;
  eye = (inverse(place)*vec4(cameraPosition,1.0)).xyz;
  gl_Position = projectionMatrix*viewMatrix*place*vec4(p,1.0);
}`
const FRAGMENT = `
varying vec3 at; varying vec3 eye; varying vec2 own;
uniform sampler2D noise; uniform vec3 root; uniform vec3 body; uniform vec3 tip; uniform float inside; uniform float glass;
${SHAPE}
void main() {
  float spit = pulse(own.x);
  float far = shape.x*(0.8+0.2*own.y)*(1.+spit*.24);
  vec2 lift = vec2(rupture.w*.68,.82)*spit;
  vec3 way = normalize(at-eye);
  // Where the line of sight enters and leaves the volume.
  float a = inside>0.5 ? 0.0 : length(at-eye);
  float b = a+far*1.5;
  float cut = 1e-5*(way.z<0.0 ? -1.0 : 1.0);
  float z0 = -eye.z/(way.z+cut), z1 = (far-eye.z)/(way.z+cut);
  a = max(a,min(z0,z1)); b = min(b,max(z0,z1));
  // A cylinder around the bent flame.
  float reach = 1.75*lean.w+0.35;
  vec2 bow = lean.xy*0.33;
  reach += length(lean.xy + lift)*0.7;
  vec2 o = eye.xy-bow;
  float qa = dot(way.xy,way.xy)+1e-6, qb = dot(o,way.xy), qc = dot(o,o)-reach*reach;
  float root2 = qb*qb-qa*qc;
  if(root2<=0.0) discard;
  root2 = sqrt(root2);
  a = max(a,(-qb-root2)/qa); b = min(b,(-qb+root2)/qa);
  if(b<=a) discard;

  float time = lean.z;
  float seed = own.x*7.31;
  float flick = 0.9+0.1*sin(time*71.0+seed)*sin(time*43.0+seed*3.0);
  float step1 = (b-a)/float(STEPS);
  float jitter = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))+time*7.0);
  vec3 light = vec3(0.0);
  float clear = 1.0;
  for(int k=0;k<STEPS;k++) {
    vec3 p = eye+way*(a+(float(k)+jitter)*step1);
    float u = clamp(p.z/far,0.0,1.0);
    vec2 q = p.xy-middle(u)-lift*u*u;
    // Gas that tears more and more on its way. It runs backwards with the jet.
    vec2 n1 = texture2D(noise,vec2(q.x*0.085+seed*0.13,p.z*0.030-time*2.3)).rg;
    vec2 n2 = texture2D(noise,vec2(q.y*0.085+seed*0.37,p.z*0.034-time*2.7+0.4)).ba;
    vec2 swirl = vec2(n1.x-0.5,n2.x-0.5);
    float torn = shape.y + spit*.22;
    q += swirl*(0.25+2.3*u*u+torn*1.2)*lean.w;
    float r = length(q);
    float start = smoothstep(shape.z-0.7,shape.z+1.1+torn*2.0,p.z+(n1.y-0.5)*2.0*min(1.0,shape.z));
    float w = wide(u);
    // Hot body: soft at the edge, eaten by the air towards the tip.
    float gas = exp(-r*r/(w*w)*1.9);
    float bite = (n1.y+n2.y)*0.5;
    float ends = 1.0-smoothstep(0.34+0.5*bite,0.74+0.34*bite,u);
    gas = max(0.0,gas-(0.05+0.62*u+torn*0.35)*(1.05-bite))*ends;
    float v = u+0.12*(bite-0.5);
    // Thin shell that burns blue right behind the lip.
    float shell = exp(-14.0*(r-0.78*lean.w)*(r-0.78*lean.w))*exp(-p.z*0.6);
    // Core: the gas is squeezed again and again, bright knots, each paler than the last.
    float cell = fract(p.z/(far*0.115)-0.55)-0.5;
    float fade = exp(-u*4.2)*(1.0-0.75*torn);
    float cone = (0.46-0.5*u)*lean.w*(1.0-0.72*abs(cell));
    float core = u<0.8 ? exp(-1.5*r*r/(cone*cone+0.004))*fade : 0.0;
    // Two cones, tip to tip with the next ones: that is what a shock diamond is.
    float facet = abs(cell)*4.6+r/(0.3*lean.w);
    float knot = exp(-facet*facet*0.9)*fade;

    // Blue, then nearly white where both burn, then the body, then the dark tip.
    // One fades while the other rises, over half of the length: no border, no pink between.
    float cool = smoothstep(0.02,0.5,v);
    vec3 warm = mix(body,vec3(1.0,0.66,0.3),0.5);
    vec3 hue = root*(1.0-smoothstep(0.0,0.36,v))+body*smoothstep(0.1,0.52,v)+warm*1.6*cool*(1.0-cool);
    hue = mix(hue,tip,smoothstep(0.42,0.98,v));
    hue = mix(hue,vec3(1.6,.19,.008),spit*smoothstep(.08,.43,v));
    vec3 hot = mix(0.5*max(root,vec3(0.35))+0.5,warm,smoothstep(0.08,0.46,v));
    // The tail is thin: one sees the road through it.
    gas *= 1.0-0.78*smoothstep(0.2,0.95,u);
    vec3 glow = hue*gas+root*shell*0.5+hot*core*2.1+(hot*0.5+0.5)*knot*5.0;
    float thick = (gas*0.42+core*0.5+knot*1.1)*start*step1;
    light += clear*glow*start*step1*(0.8+0.4*bite);
    clear *= exp(-thick*0.55);
  }
  // Seen along its axis the gas hides itself.
  light *= shape.w*flick*(0.72+0.28*own.y)/(1.0+max(0.0,b-a-2.0)*0.22);
  // Very bright gas turns pale, as on film, and keeps its colour elsewhere.
  float top = max(light.r,max(light.g,light.b));
  light = mix(light,vec3(top),smoothstep(1.6,6.0,top)*0.55);
  float cover = (1.0-clear)*min(1.0,shape.w)*0.7;
  if(top<0.004) discard;
  gl_FragColor = vec4(light,cover);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  if(glass>0.5) gl_FragColor.a = max(gl_FragColor.a,max(gl_FragColor.r,max(gl_FragColor.g,gl_FragColor.b)));
}`

let sheet = null
/** Soft noise that repeats, four different ones in the four channels. */
export function clouds(T, Data) {
  if (sheet) return sheet
  const N = 128
  const data = new Uint8Array(N * N * 4)
  let seed = 20261
  const dice = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 16777216
  for (let c = 0; c < 4; c++) {
    const sum = new Float32Array(N * N)
    let all = 0
    for (let cells = 5 + c, gain = 1; cells <= 64; cells *= 2, gain *= 0.52) {
      const grid = Float32Array.from({ length: cells * cells }, dice)
      all += gain
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const [u, v] = [(x * cells) / N, (y * cells) / N]
          const [i, j] = [Math.floor(u), Math.floor(v)]
          const ease = t => t * t * t * (t * (t * 6 - 15) + 10)
          const [s, t] = [ease(u - i), ease(v - j)]
          const g = (a, b) => grid[((b + j) % cells) * cells + ((a + i) % cells)]
          const low = g(0, 0) + (g(1, 0) - g(0, 0)) * s
          const high = g(0, 1) + (g(1, 1) - g(0, 1)) * s
          sum[y * N + x] += gain * (low + (high - low) * t)
        }
    }
    for (let k = 0; k < N * N; k++)
      data[k * 4 + c] = 255 * Math.max(0, Math.min(1, (sum[k] / all - 0.5) * 1.9 + 0.5))
  }
  sheet = new Data(data, N, N)
  sheet.wrapS = sheet.wrapT = 1000 // repeat
  sheet.magFilter = 1006
  sheet.minFilter = 1008 // smooth, with smaller copies
  sheet.generateMipmaps = true
  sheet.needsUpdate = true
  return sheet
}

function hull(T) {
  const N = 10
  const rows = [0, 0.12, 0.3, 0.55, 0.8, 1]
  const at = []
  const index = []
  // The sides of the polygon must stay outside the circle.
  const out = 1 / Math.cos(Math.PI / N)
  rows.forEach((z, k) => {
    for (let q = 0; q < N; q++) {
      const a = (q * Math.PI * 2) / N
      at.push(Math.cos(a) * out, Math.sin(a) * out, z)
      const e = (q + 1) % N
      if (k)
        index.push(k * N - N + q, k * N - N + e, k * N + e, k * N - N + q, k * N + e, k * N + q)
    }
  })
  const last = N * (rows.length - 1)
  for (let q = 1; q + 1 < N; q++) index.push(0, q + 1, q, last, last + q, last + q + 1)
  const g = new T.Geometry()
  g.setAttribute('position', new T.Attribute(new Float32Array(at), 3))
  g.setIndex(new T.Attribute(new Uint16Array(index), 1))
  return g
}

/** The flames of one rover. Up to six nozzles, one draw call. */
export function jets(T, Data, { steps = 14 } = {}) {
  const uniforms = {
    shape: { value: new T.V4(12, 0, 0, 0) },
    rupture: { value: new T.V4(0, 0, 0, 0) },
    lean: { value: new T.V4(0, 0, 0, 1) },
    root: { value: new T.V3() },
    body: { value: new T.V3() },
    tip: { value: new T.V3() },
    noise: { value: clouds(T, Data) },
    inside: { value: 0 },
    // The garage draws on a clear canvas: light needs an alpha of its own there.
    glass: { value: 0 },
  }
  const material = new T.Shader({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    defines: { STEPS: steps },
    uniforms,
    transparent: true,
    depthWrite: false,
    fog: false,
    // Light that also covers a little of what is behind it.
    blending: 5,
    blendEquation: 100,
    blendSrc: 201,
    blendDst: 205,
  })
  const mesh = new T.Instanced(hull(T), material, 6)
  const own = new T.InstancedAttribute(new Float32Array(12), 2)
  mesh.geometry.setAttribute('jet', own)
  mesh.name = 'Fire'
  mesh.frustumCulled = false
  mesh.renderOrder = 6
  mesh.visible = false
  mesh.count = 0
  mesh.onBeforeRender = renderer => (uniforms.glass.value = +(renderer.getClearAlpha() < 1))
  const m = new T.Matrix()
  return {
    mesh,
    /** nozzles: { x, y, z, r, power } in the frame of the body. */
    place(nozzles) {
      nozzles.forEach((n, k) => {
        const e = m.elements
        e.fill(0)
        e[0] = e[5] = e[10] = n.r
        // Neighbours lean together and flow into one tail.
        if (Math.abs(n.x) < 0.2) e[8] = -0.7 * n.x * n.r
        e[12] = n.x
        e[13] = n.y
        e[14] = n.z - n.r * 0.25
        e[15] = 1
        mesh.setMatrixAt(k, m)
        own.setXY(k, k + 1, n.power)
      })
      mesh.count = nozzles.length
      mesh.instanceMatrix.needsUpdate = own.needsUpdate = true
    },
    colour(p) {
      uniforms.root.value.set(...p.root)
      uniforms.body.value.set(...p.body)
      uniforms.tip.value.set(...p.tip)
    },
    /** Length, how torn, where it starts, brightness; its lean x, y; seconds; width. */
    set(long, torn, start, light, x, y, time, wide, port = 0, force = 0, solo = false, side = 0) {
      uniforms.rupture.value.set(port, force, +solo, side)
      uniforms.shape.value.set(long, torn, start, light)
      uniforms.lean.value.set(x, y, time % 300, wide)
      mesh.visible = light > 0.01 && mesh.count > 0
    },
    /** The camera is in the flame: draw the far side of the volume. */
    inside(on) {
      uniforms.inside.value = +on
      material.side = on ? 1 : 0
    },
    dispose() {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
}
