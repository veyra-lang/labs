// The last step of a frame: bloom, shafts of light, speed and colour.
const FULL = `varying vec2 at; void main(){ at=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`
const DOWN = `
varying vec2 at; uniform sampler2D map; uniform vec2 texel; uniform float first;
vec3 tap(vec2 o){ return min(texture2D(map,at+o*texel).rgb,vec3(24.)); }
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
uniform vec3 tint; uniform vec4 look; uniform vec4 sun; uniform vec4 rush; uniform float aspect; uniform float bloom;
float grain(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec2 out2=at-vec2(.5,.46);
  float far=dot(out2*vec2(aspect,1.),out2*vec2(aspect,1.));
  vec3 c=texture2D(map,at).rgb;
  if(rush.x>.002){
    // Speed: the edge of the view stretches away from the road ahead.
    float pull=rush.x*smoothstep(.02,.5,far)*.075;
    vec3 s=vec3(0.); float n=grain(gl_FragCoord.xy+rush.w)*.9;
    for(int i=0;i<7;i++){
      float k=(float(i)+n)/7.;
      vec2 p=at-out2*pull*k;
      s+=vec3(texture2D(map,p-out2*pull*.12).r,texture2D(map,p).g,texture2D(map,p+out2*pull*.12).b);
    }
    c=mix(c,s/7.,smoothstep(.002,.05,rush.x));
    float ray=atan(out2.y,out2.x*aspect)*34.;
    float cell=floor(ray);
    float lane=grain(vec2(cell,floor(rush.w*9.+cell*.37)));
    float streak=smoothstep(.78,1.,lane)*smoothstep(.5,.0,abs(fract(ray)-.5))*smoothstep(.09,.42,far);
    c+=rush.y*streak*vec3(1.,1.02,.92)*.55;
  }
  vec3 g=texture2D(glow,at).rgb;
  c+=g*bloom;
  if(sun.w>.001){
    vec2 step2=(sun.xy-at)/18.; vec2 p=at+step2*grain(gl_FragCoord.xy);
    vec3 s=vec3(0.); float w=1.;
    for(int i=0;i<16;i++){ s+=texture2D(wide,p).rgb*w; w*=.93; p+=step2; }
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

export function post(T, renderer) {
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
  })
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
  let size = ''
  let alive = true
  const sunAt = new T.V3()

  function resize(w, h) {
    const key = w + 'x' + h
    if (key === size) return
    size = key
    main?.dispose()
    for (const t of chain) t.dispose()
    main = target(w, h, { depthBuffer: true, samples: 4 })
    chain = []
    for (let k = 1; k <= 6; k++) {
      const a = Math.max(2, Math.round(w / 2 ** k))
      const b = Math.max(2, Math.round(h / 2 ** k))
      chain.push(target(a, b))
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
      u.map.value = main.texture
      u.glow.value = chain[0].texture
      u.wide.value = chain[Math.min(2, chain.length - 1)].texture
      u.tint.value.set(...look.tint)
      u.look.value.set(look.exposure, look.contrast, look.saturation, look.vignette)
      u.bloom.value = look.bloom * 0.34
      u.aspect.value = canvas.width / canvas.height
      sunAt.copy(sunDir).multiplyScalar(1e3).add(camera.position).project(camera)
      const ahead =
        sunAt.z < 1 ? Math.max(0, 1 - Math.max(0, Math.hypot(sunAt.x, sunAt.y) - 0.8) / 0.9) : 0
      u.sun.value.set(sunAt.x * 0.5 + 0.5, sunAt.y * 0.5 + 0.5, 0, look.shafts * ahead)
      u.rush.value.set(motion.blur, motion.lines, motion.flash, motion.time % 97)
      pass(final, null)
      renderer.autoClear = auto
    },
    dispose() {
      if (!alive) return
      alive = false
      main?.dispose()
      for (const t of chain) t.dispose()
      down.dispose()
      up.dispose()
      final.dispose()
      triangle.dispose()
    },
  }
}
