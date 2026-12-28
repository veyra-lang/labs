import * as T from 'three'
import { buildFloor, buildChalk } from './architecture.mjs'
import { materials, id, stride } from './materials.mjs'
import { fallback } from './fallback.mjs'

// Walls, cabinets, tape labels and fixtures share one atlas and one draw.
// Local light falloff is evaluated in world space, stable across camera turns.
const architecture = `
  attribute vec3 layer;
  varying vec2 uv0;
  varying vec3 point, finish;
  void main(){
    uv0 = uv;
    finish = layer;
    point = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }`
const fluorescent = `
  uniform sampler2D atlas;
  uniform float t,phase;
  varying vec2 uv0;
  varying vec3 point,finish;
  float bitAt(float code,float bit) {return mod(floor(code / bit),2.);}
  void main(){
    float material = floor(finish.x+.5);
    vec2 origin=vec2(mod(material,${stride}.),floor(material/${stride}.));
    vec4 paint=texture2D(atlas,(origin+uv0*.991+.0045)/${stride}.);
    if(paint.a<.36)discard;
    vec2 room=fract(point.xz/3.8+.5)-.5;
    float height=point.y/2.74;
    float reach=exp(-4.3*dot(room,room));
    float pool=.73+.52*reach;
    float distanceToEye=length(cameraPosition-point);
    float exposure=finish.y;
    float code=finish.z;
    vec2 seam=abs(uv0*2.-1.);
    float edge=max(seam.x,seam.y);
    float flash=1.+.013*sin(t*4.2)+.009*sin(t*7.7);
    vec3 roomTint=vec3(1.,.992,.88);
    if(phase>.5)roomTint=vec3(.79,1.,.975);
    if(phase>1.5)roomTint=vec3(1.05,.848,.765);
    if(phase>2.5)roomTint=vec3(.83,.916,1.08);
    vec3 light=roomTint*(.81+.19*exposure);
    vec3 base=paint.rgb;
    if(material==${id.wall}.||material==${id.damaged}.){
      float ceilingEdge=smoothstep(.72,1.,height);
      float floorEdge=1.-smoothstep(.0,.37,height);
      float corner=.73+.35*smoothstep(.0,.64,1.-seam.x);
      float grate=sin(uv0.x*18.+.4)*.035+1.;
      exposure*=(.86+.49*height-.27*ceilingEdge-.26*floorEdge)*corner*grate;
      light*=mix(vec3(.79,.70,.53),vec3(1.),smoothstep(.03,.45,height));
    }else if(material==${id.carpet}.){
      vec2 wall=vec2(bitAt(code,8.)*(1.-smoothstep(.0,.19,uv0.x))+bitAt(code,2.)*smoothstep(.81,1.,uv0.x),
        bitAt(code,1.)*(1.-smoothstep(.0,.19,uv0.y))+bitAt(code,4.)*smoothstep(.81,1.,uv0.y));
      float ao=1.-.41*max(wall.x,wall.y)-.10*min(wall.x,wall.y);
      exposure*=pool*ao*1.14;
      light*=vec3(1.,.975,.88);
    }else if(material==${id.ceiling}.){
      exposure*=(.61+.62*exp(-9.*dot(room,room)))*(1.-.13*pow(edge,5.));
    }else if(material==${id.light}.){
      exposure*=finish.y>1.?1.6*flash:.82;
      light=mix(roomTint,vec3(.97,1.,.96),.62);
    }else if(material==${id.lit}.||material==${id.exitOpen}.||material==${id.exit}.){
      exposure*=1.33+.14*sin(t*3.);
      light=vec3(1.);
    }else if(material>=${id.digit}.&&material<=${id.marker}.){
      exposure*=1.08;light=vec3(1.,.84,.77);
    }else{
      exposure*=(.81+.23*height+.13*reach);
      if(material==${id.paint}.||material==${id.steel}.)exposure*=1.-.09*pow(edge,6.);
    }
    vec3 colour=base*exposure*light;
    float haze=smoothstep(3.,22.,distanceToEye);
    colour=mix(colour,vec3(.18,.16,.09)*roomTint,haze*.72);
    gl_FragColor=vec4(colour,1.);
  }`
const screenVertex = `
  varying vec2 uv0;
  void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}
`
const playback = `
  varying vec2 uv0;
  uniform sampler2D footage;
  uniform float t,noise,shift,fade;
  float grain(vec2 p){
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  void main(){
    vec2 p=uv0-.5;
    float dist=dot(p,p);
    float tick=floor(t*23.);
    float row=floor(uv0.y*456.);
    float damage=grain(vec2(row,tick))-.5;
    float roll=1.-smoothstep(0.,.041,abs(fract(t*.086)-uv0.y));
    float wobble=sin(uv0.y*21.+t)*.00052;
    float torn=shift*(.025*sin(row*.05+t*19.)+.012*damage);
    vec2 uv=.5+p*(.991+.034*dist*noise);
    uv.x+=noise*(wobble+damage*(.0012+roll*.004))+torn;
    vec2 delta=vec2((.00075+.0016*dist+.0005*damage)*noise+.005*shift,0.);
    vec3 colour=texture2D(footage,uv).rgb;
    colour.r=texture2D(footage,uv+delta).r;
    colour.b=texture2D(footage,uv-delta).b;
    vec3 blur=texture2D(footage,uv+vec2(.004,0.)).rgb;
    colour=mix(colour,blur,.064*noise);
    float scan=sin(uv0.y*1450.)*.017+damage*.035;
    float grit=grain(floor(gl_FragCoord.xy)+vec2(tick,41.))-.5;
    colour+=noise*(scan+grit*.092+roll*.025)+shift*(damage*.22+grit*.2);
    colour=clamp((colour-.32)*(1.+.098*noise)+.32,0.,1.);
    colour*=1.-dist*(.56+.43*noise);
    colour=mix(colour,vec3(.94,1.,.9),fade);
    gl_FragColor=vec4(colour,1.);
  }
`
function geometry(data) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(data.p, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(data.uv, 2))
  g.setAttribute('layer', new T.Float32BufferAttribute(data.light, 3))
  g.setIndex(data.indices)
  return g
}

export function camera(app) {
  const { c, get } = app
  const gl = c.getContext('webgl2', {
    alpha: false,
    antialias: false,
    preserveDrawingBuffer: true,
    powerPreference: 'low-power',
  })
  const canvas = materials(app.tr)
  if (!gl) return { ...fallback(app, canvas), language: () => materials(app.tr, canvas) }
  const renderer = new T.WebGLRenderer({
    canvas: c,
    context: gl,
    alpha: false,
    antialias: false,
    preserveDrawingBuffer: true,
  })
  const scene = new T.Scene(),
    lens = new T.PerspectiveCamera(68, 1, 0.038, 33)
  renderer.setClearColor(0x19170f)
  const atlas = new T.CanvasTexture(canvas)
  atlas.flipY = false
  atlas.colorSpace = T.NoColorSpace
  atlas.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
  const target = new T.WebGLRenderTarget(1, 1, { depthBuffer: true })
  const uniforms = {
    atlas: { value: atlas },
    t: { value: 0 },
    phase: { value: 0 },
    footage: { value: target.texture },
    noise: { value: 1 },
    shift: { value: 0 },
    fade: { value: 0 },
  }
  const mat = new T.ShaderMaterial({
    vertexShader: architecture,
    fragmentShader: fluorescent,
    uniforms,
    side: T.DoubleSide,
  })
  const plate = new T.Scene(),
    flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const post = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      vertexShader: screenVertex,
      fragmentShader: playback,
      uniforms,
      depthTest: false,
      depthWrite: false,
    }),
  )
  post.frustumCulled = false
  plate.add(post)
  const floor = new T.Mesh(new T.BufferGeometry(), mat),
    chalk = new T.Mesh(new T.BufferGeometry(), mat)
  scene.add(floor, chalk)
  function ink() {
    chalk.geometry.dispose()
    chalk.visible = get('marks') > 0
    chalk.geometry = geometry(buildChalk(app))
  }
  function rebuild(open = false) {
    floor.geometry.dispose()
    floor.geometry = geometry(buildFloor(app, open))
    uniforms.phase.value = get('found')
    ink()
  }
  function resize() {
    const w = app.px,
      h = app.py,
      r = Math.min(app.ratio, Math.sqrt(1450000 / (w * h)), 1.6)
    const width = Math.max(1, Math.round(w * r)),
      height = Math.max(1, Math.round(h * r))
    renderer.setSize(width, height, false)
    target.setSize(width, height)
    lens.aspect = w / h
    lens.fov = Math.max(63, Math.min(96, 74 / Math.pow(lens.aspect, 0.27)))
    lens.updateProjectionMatrix()
  }
  function draw(view) {
    lens.position.set(view.x, view.height, view.z)
    lens.rotation.order = 'YXZ'
    lens.rotation.set(view.pitch, -view.yaw, view.roll, 'YXZ')
    uniforms.t.value = view.time
    uniforms.noise.value = view.vhs ? 1 : 0
    uniforms.shift.value = view.shift
    uniforms.fade.value = view.fade
    renderer.setRenderTarget(target)
    renderer.render(scene, lens)
    renderer.setRenderTarget(null)
    renderer.render(plate, flat)
  }
  resize()
  return {
    draw,
    resize,
    ink,
    rebuild,
    language() {
      materials(app.tr, canvas)
      atlas.needsUpdate = true
    },
  }
}
