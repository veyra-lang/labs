// The last step of a frame: corners, bloom, shafts of light, speed and colour.
import { APPLY, CALM, lensOf, LOOK } from './light/corners.mjs'
import { RGB11 } from './quality.mjs'

const FULL = `varying vec2 at; void main(){ at=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`
const DOWN = `
varying vec2 at; uniform sampler2D map; uniform vec2 texel; uniform float first;
vec3 tap(vec2 o){ vec3 c=texture2D(map,at+o*texel).rgb; return dot(c,vec3(1.))<1e4?clamp(c,vec3(0.),vec3(24.)):vec3(0.); }
float weight(vec3 c){ return 1./(1.+max(c.r,max(c.g,c.b))*first); }
void main(){
  vec3 a=tap(vec2(-1.,-1.)),b=tap(vec2(1.,-1.)),c=tap(vec2(-1.,1.)),d=tap(vec2(1.,1.)),e=tap(vec2(0.));
  float wa=weight(a),wb=weight(b),wc=weight(c),wd=weight(d),we=weight(e)*4.;
  vec3 v=(a*wa+b*wb+c*wc+d*wd+e*we)/(wa+wb+wc+wd+we);
  if(first>.5){
    float m=max(v.r,max(v.g,v.b));
    float soft=clamp(m-1.05,0.,1.5); soft=soft*soft/3.01;
    v*=max(soft,m-1.8)/max(m,1e-4);
  }
  gl_FragColor=vec4(v,1.);
}`
const UP = `
varying vec2 at; uniform sampler2D map; uniform vec2 texel; uniform float gain;
void main(){
  vec3 v=texture2D(map,at).rgb*4.;
  v+=(texture2D(map,at+vec2(texel.x,0.)).rgb+texture2D(map,at-vec2(texel.x,0.)).rgb+texture2D(map,at+vec2(0.,texel.y)).rgb+texture2D(map,at-vec2(0.,texel.y)).rgb)*2.;
  v+=texture2D(map,at+texel).rgb+texture2D(map,at-texel).rgb+texture2D(map,at+vec2(texel.x,-texel.y)).rgb+texture2D(map,at+vec2(-texel.x,texel.y)).rgb;
  gl_FragColor=vec4(v*gain/16.,1.);
}`
const FINAL = `
varying vec2 at; uniform sampler2D map; uniform sampler2D glow; uniform sampler2D wide;
${APPLY}
uniform vec3 tint; uniform vec4 look; uniform vec4 sun; uniform vec4 rush; uniform float aspect; uniform float bloom; uniform float crisp;
uniform bool highField;
float grain(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec2 out2=at-vec2(.5,.46);
  float far=dot(out2*vec2(aspect,1.),out2*vec2(aspect,1.));
  vec3 c=texture2D(map,at).rgb;
  if(!(dot(c,vec3(1.))<1e4)) c=vec3(0.);
  if (crisp>.0 && (rush.x<.02 || far<.34)) {
    // A restrained reconstruction of fine lettering and grain. Limit it by
    // local contrast so bright wet edges never acquire white or black halos.
    vec2 d=1./vec2(textureSize(map,0));
    vec3 l=texture2D(map,at-vec2(d.x,0.)).rgb;
    vec3 r=texture2D(map,at+vec2(d.x,0.)).rgb;
    vec3 u=texture2D(map,at+vec2(0.,d.y)).rgb;
    vec3 b=texture2D(map,at-vec2(0.,d.y)).rgb;
    vec3 lo=min(c,min(min(l,r),min(u,b)));
    vec3 hi=max(c,max(max(l,r),max(u,b)));
    vec3 gain=crisp/(1.+(hi-lo)*2.8);
    vec3 pad=min(vec3(.025),.095*(hi-lo));
    c=max(vec3(0.),clamp(c+gain*(c-(l+r+u+b)*.25),lo-pad,hi+pad));
  }
  if(rush.x>.002 && far>.3){
    // Speed: the edge of the view stretches away from the road ahead.
    // The road ahead and the rover stay sharp: it starts at two thirds of the half width.
    float pull=rush.x*smoothstep(.3,1.,far)*.032;
    vec3 s=vec3(0.); float n=grain(gl_FragCoord.xy+rush.w)*.9;
    if(highField){
      // Preserve peripheral motion without splitting the colour channels.
      for(int i=0;i<4;i++) s+=texture2D(map,at-out2*pull*((float(i)+n)*.25)).rgb;
      s*=.25;
    }else{
      // Neighbouring taps already carry all three channels. Interpolate
      // the +/- .12 fringes from those taps, including both end points.
      vec3 before=texture2D(map,at-out2*pull*((n-1.)/7.)).rgb;
      vec3 current=texture2D(map,at-out2*pull*(n/7.)).rgb;
      for(int i=0;i<7;i++){
        vec3 next=texture2D(map,at-out2*pull*((float(i+1)+n)/7.)).rgb;
        s+=vec3(mix(current.r,next.r,.84),current.g,mix(current.b,before.b,.84));
        before=current;
        current=next;
      }
      s/=7.;
    }
    c=mix(c,s,smoothstep(.002,.05,rush.x)*smoothstep(.28,.36,far));
  }
  c=cornered(c,at);
  vec3 g=texture2D(glow,at).rgb;
  c+=g*bloom;
  if(sun.w>.001){
    // Pair neighbouring taps at the same total intensity and reach.
    vec2 step2=(sun.xy-at)/(highField?9.:18.); vec2 p=at+step2*grain(gl_FragCoord.xy);
    vec3 s=vec3(0.); float w=highField?1.93:1.;
    for(int i=0;i<16;i++){
      if(highField && i==8) break;
      s+=texture2D(wide,p).rgb*w; w *= highField ? .8649 : .93; p+=step2;
    }
    c+=s*sun.w*.085*tint;
  }
  float edge=smoothstep(.12,.95,far);
  c*=1.-look.w*edge;
  c*=tint*look.x;
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=max(vec3(0.),mix(vec3(l),c,look.z));
  c=mix(c,c*c/(c+.18)*1.18,look.y-1.);
  c+=rush.z*vec3(.9,.97,1.);
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb+=(grain(gl_FragCoord.xy+rush.w*7.)-.5)*.012;
}`

const HALF = 1016
const LINEAR = 1006

export function post(T, renderer, Depth, perf) {
  const triangle = new T.Geometry()
  triangle.setAttribute(
    'position',
    new T.Attribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
  )
  const make = (fragmentShader, uniforms, blend) =>
    new T.Shader({
      vertexShader: FULL,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
      ...(blend ? { transparent: true, blending: 2 } : {}),
    })
  const down = make(DOWN, {
    map: { value: null },
    texel: { value: new T.V2() },
    first: { value: 0 },
  })
  const up = make(
    UP,
    { map: { value: null }, texel: { value: new T.V2() }, gain: { value: 1 } },
    true,
  )
  const final = make(FINAL, {
    map: { value: null },
    glow: { value: null },
    wide: { value: null },
    tint: { value: new T.V3(1, 1, 1) },
    look: { value: new T.V4(1, 1, 1, 0) },
    sun: { value: new T.V4() },
    rush: { value: new T.V4() },
    aspect: { value: 1 },
    bloom: { value: 0.5 },
    crisp: { value: 0 },
    highField: { value: false },
    corner: { value: null },
    corners: { value: 0 },
  })
  const lens = { value: new T.V4(1, 1, 0.1, 100) }
  const look1 = make(LOOK, { depth: { value: null }, texel: { value: new T.V2() }, lens })
  const calm = make(CALM, { map: { value: null }, texel: { value: new T.V2() } })
  const quad = new T.Mesh(triangle, final)
  quad.frustumCulled = false
  const scene = new T.Scene()
  scene.add(quad)
  const eye = new T.Camera(50, 1, 0.1, 10)
  const target = (w, h, options) =>
    new T.Target(w, h, {
      type: HALF,
      minFilter: LINEAR,
      magFilter: LINEAR,
      depthBuffer: false,
      ...options,
    })
  let main
  let chain = []
  let half = []
  let size = ''
  let alive = true
  const sunAt = new T.V3()

  function release() {
    main?.dispose()
    for (const t of [...chain, ...half]) t.dispose()
    main = null
    chain = []
    half = []
    size = ''
    for (const material of [look1, calm, down, up, final])
      for (const item of Object.values(material.uniforms))
        if (item.value?.isTexture) item.value = null
  }
  function resize(w, h) {
    const key = w + 'x' + h
    if (key === size) return
    release()
    size = key
    const field = !!perf?.budget?.highField
    const quarter = field || perf?.budget?.winter
    const hdr = perf?.budget?.packed ? RGB11 : undefined
    main = target(w, h, { ...hdr, depthBuffer: true, samples: perf?.budget?.samples ?? 4 })
    if (Depth) {
      main.depthTexture = new Depth(w, h, 1014)
      const a = Math.max(2, w >> (field ? 2 : 1))
      const b = Math.max(2, h >> (field ? 2 : 1))
      for (let k = 0; k < 2; k++) half.push(target(a, b, { type: 1009 }))
    }
    chain = []
    // A broad glow starts at quarter size on a snowy road. Keep the
    // sharper contact shade around the tracks, and every colour pixel.
    for (let k = quarter ? 2 : 1; k <= (quarter ? 5 : 6); k++) {
      const a = Math.max(2, Math.round(w / 2 ** k))
      const b = Math.max(2, Math.round(h / 2 ** k))
      chain.push(target(a, b, hdr))
      if (Math.min(a, b) < 12) break
    }
  }
  function pass(material, to) {
    quad.material = material
    renderer.setRenderTarget(to)
    renderer.render(scene, eye)
  }

  return {
    /** Draw the world with `draw()` and finish the frame. */
    render(draw, camera, sunDir, look, motion) {
      const canvas = renderer.domElement
      resize(canvas.width, canvas.height)
      const auto = renderer.autoClear
      renderer.setRenderTarget(main)
      draw()
      renderer.autoClear = false
      if (half.length) {
        lensOf(camera, lens.value)
        look1.uniforms.depth.value = main.depthTexture
        look1.uniforms.texel.value.set(1 / main.width, 1 / main.height)
        pass(look1, half[0])
        calm.uniforms.map.value = half[0].texture
        calm.uniforms.texel.value.set(1 / half[0].width, 1 / half[0].height)
        pass(calm, half[1])
      }
      let from = main
      down.uniforms.first.value = 1
      for (const to of chain) {
        down.uniforms.map.value = from.texture
        down.uniforms.texel.value.set(1 / from.width, 1 / from.height)
        pass(down, to)
        down.uniforms.first.value = 0
        from = to
      }
      for (let k = chain.length - 2; k >= 0; k--) {
        up.uniforms.map.value = chain[k + 1].texture
        up.uniforms.texel.value.set(1 / chain[k + 1].width, 1 / chain[k + 1].height)
        up.uniforms.gain.value = 0.86
        pass(up, chain[k])
      }
      const u = final.uniforms
      u.corners.value = half.length ? 0.75 : 0
      u.corner.value = half[1]?.texture ?? null
      u.map.value = main.texture
      u.glow.value = chain[0].texture
      u.highField.value = !!(perf?.budget?.highField || (perf?.budget?.winter && !perf?.ultra))
      const wideIndex = u.highField.value || perf?.budget?.winter ? 1 : 2
      u.wide.value = chain[Math.min(wideIndex, chain.length - 1)].texture
      u.tint.value.set(...look.tint)
      u.look.value.set(look.exposure, look.contrast, look.saturation, look.vignette)
      u.bloom.value = look.bloom * 0.34
      u.crisp.value = perf?.ultra ? 0.46 : 0
      u.aspect.value = canvas.width / canvas.height
      sunAt.copy(sunDir).multiplyScalar(1e3).add(camera.position).project(camera)
      const ahead =
        sunAt.z < 1 ? Math.max(0, 1 - Math.max(0, Math.hypot(sunAt.x, sunAt.y) - 0.8) / 0.9) : 0
      u.sun.value.set(sunAt.x * 0.5 + 0.5, sunAt.y * 0.5 + 0.5, 0, look.shafts * ahead)
      u.rush.value.set(motion.blur, 0, motion.flash, motion.time % 97)
      pass(final, null)
      renderer.autoClear = auto
    },
    release,
    dispose() {
      if (!alive) return
      alive = false
      release()
      look1.dispose()
      calm.dispose()
      down.dispose()
      up.dispose()
      final.dispose()
      triangle.dispose()
    },
  }
}
