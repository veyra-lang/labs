import * as R from '../../packages/engine/render/index.mjs'
import { buildFloor, buildChalk, buildErase, centre } from './architecture.mjs'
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
  uniform float t,phase,chase,pressure,studio;
  uniform vec3 amber,red;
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
    if(studio>.5) roomTint*=vec3(1.,.92,.8);
    if(studio>1.5)roomTint*=vec3(.74,1.08,1.11);
    if(studio>2.5)roomTint*=vec3(1.34,.83,1.2);
    if(studio>3.5)roomTint=vec3(.79,.81,1.15);
    if(studio>4.5)roomTint=vec3(1.02,.68,.59);
    if(chase>.5) roomTint=vec3(.62,.85,.96);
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
    if(material==${id.static}.){
      float y=floor(uv0.y*158.);
      float tear=fract(sin(y*8.940+floor(t*8.))*728.281);
      float band=1.-smoothstep(.0,.07,abs(uv0.y-fract(t*.103)));
      colour=base*vec3(1.,.79,.67)+vec3(.08,.02,.03)*(band+.48*tear);
    }else if(material==${id.ember}.||material==${id.gold}.||material==${id.splice}.){
      colour=base*(1.41+.12*sin(t*2.7));
    }else if(chase>.5){
      float corridor=1.-smoothstep(.12,1.92,length(point.xz-cameraPosition.xz));
      colour*=mix(.65,.94,reach);
      colour+=vec3(.049,.112,.12)*pool*.49;
      colour+=vec3(.22,.038,.019)*pressure*(1.-height*.6)*(.62+.38*corridor);
    }
    if(chase>.5){
      vec3 a=point-amber;
      vec3 r=point-red;
      float gold=1.-smoothstep(.4,5.1,length(a));
      float burnt=1.-smoothstep(.6,5.6,length(r));
      colour+=vec3(.39,.178,.028)*gold*gold*(.72+.54*base.r);
      colour+=vec3(.31,.019,.011)*burnt*burnt*(.86+.25*base.r);
    }
    float haze=smoothstep(3.,22.,distanceToEye);
    colour=mix(colour,vec3(.18,.16,.09)*roomTint,haze*.72);
    if(chase>.5)colour=mix(colour,vec3(.044,.075,.104),haze*.62);
    gl_FragColor=vec4(colour,1.);
  }`
// A tall figure that never comes into focus. It is only light and noise.
const figure = `
  varying vec2 uv0;
  varying float far;
  void main(){
    uv0=uv;
    vec4 eye=modelViewMatrix*vec4(position,1.);
    far=-eye.z;
    gl_Position=projectionMatrix*eye;
  }`
const shade = `
  uniform float t,near;
  varying vec2 uv0;
  varying float far;
  float hash(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
  float bar(vec2 p,vec2 a,vec2 b,float r){
    vec2 d=b-a;float k=clamp(dot(p-a,d)/dot(d,d),0.,1.);
    return length(p-a-d*k)-r;
  }
  void main(){
    vec2 p=(uv0-vec2(.5,0.))*vec2(1.,2.3);
    float row=floor(uv0.y*90.);
    p.x+=(hash(vec2(row,floor(t*14.)))-.5)*(.02+.05*near);
    float sway=.02*sin(t*1.3);
    float d=length((p-vec2(sway,2.03))*vec2(1.25,1.))-.125;
    d=min(d,bar(p,vec2(sway,1.86),vec2(0.,1.02),.115-.03*p.y*.4));
    d=min(d,bar(p,vec2(-.13,1.72),vec2(-.2-.02*sin(t),.82),.035));
    d=min(d,bar(p,vec2(.13,1.72),vec2(.2+.02*sin(t*1.2),.78),.035));
    d=min(d,bar(p,vec2(-.055,1.05),vec2(-.08,.03),.05));
    d=min(d,bar(p,vec2(.055,1.05),vec2(.08,.03),.05));
    float body=1.-smoothstep(-.012,.02,d);
    float eyes=smoothstep(.028,.012,length((p-vec2(sway-.045,2.05))*vec2(1.,1.4)))
      +smoothstep(.028,.012,length((p-vec2(sway+.045,2.05))*vec2(1.,1.4)));
    float halo=(1.-smoothstep(0.,.2,d))*.4;
    float alpha=max(body,halo);
    if(alpha<.02)discard;
    vec3 c=vec3(.012,.012,.02)+eyes*vec3(1.,.93,.74)*(1.1+.3*sin(t*9.));
    gl_FragColor=vec4(c,max(alpha,eyes));
  }`
const screenVertex = `
  varying vec2 uv0;
  void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}
`
const playback = `
  varying vec2 uv0;
  uniform sampler2D footage;
  uniform float t,noise,shift,fade,gloom,fright;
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
    // A weak battery closes the picture and lets the light stutter.
    float stutter=1.-gloom*(.22+.4*step(.86,grain(vec2(tick,7.))));
    colour*=stutter*mix(1.,1.-smoothstep(.02,.24,dist),gloom*.82);
    colour=mix(colour,vec3(.62,.05,.03)*(.4+dist*3.),fright*.5);
    colour=mix(colour,vec3(.94,1.,.9),fade);
    gl_FragColor=vec4(colour,1.);
  }
`
function geometry(data) {
  const g = new R.Geometry()
  g.setAttribute('position', new R.FloatAttribute(data.p, 3))
  g.setAttribute('uv', new R.FloatAttribute(data.uv, 2))
  g.setAttribute('layer', new R.FloatAttribute(data.light, 3))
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
  const canvas = materials()
  if (!gl) return { ...fallback(app, canvas) }
  const renderer = new R.Renderer({
    canvas: c,
    context: gl,
    alpha: false,
    antialias: false,
    preserveDrawingBuffer: true,
  })
  const scene = new R.Scene(),
    lens = new R.Perspective(68, 1, 0.038, 33)
  renderer.setClearColor(0x19170f)
  const atlas = new R.Bitmap(canvas)
  atlas.flipY = false
  atlas.colorSpace = 'linear'
  atlas.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
  const target = new R.Target(1, 1, { depthBuffer: true })
  const uniforms = {
    atlas: { value: atlas },
    t: { value: 0 },
    phase: { value: 0 },
    studio: { value: 0 },
    chase: { value: 0 },
    pressure: { value: 0 },
    amber: { value: new R.Vec3() },
    red: { value: new R.Vec3() },
    footage: { value: target.texture },
    noise: { value: 1 },
    shift: { value: 0 },
    fade: { value: 0 },
    gloom: { value: 0 },
    fright: { value: 0 },
    near: { value: 0 },
  }
  const mat = new R.Program({
    vertexShader: architecture,
    fragmentShader: fluorescent,
    uniforms,
    side: 'both',
  })
  const plate = new R.Scene(),
    flat = new R.Orthographic(-1, 1, 1, -1, 0, 1)
  const post = new R.Mesh(
    R.plane(2, 2),
    new R.Program({
      vertexShader: screenVertex,
      fragmentShader: playback,
      uniforms,
      depthTest: false,
      depthWrite: false,
    }),
  )
  post.frustumCulled = false
  plate.add(post)
  const floor = new R.Mesh(new R.Geometry(), mat),
    chalk = new R.Mesh(new R.Geometry(), mat)
  const erase = new R.Mesh(new R.Geometry(), mat)
  scene.add(floor, chalk, erase)
  const shape = R.plane(1.05, 2.42)
  const ghost = new R.Mesh(
    shape,
    new R.Program({
      vertexShader: figure,
      fragmentShader: shade,
      uniforms,
      transparent: true,
      depthWrite: false,
      side: 'both',
    }),
  )
  ghost.visible = false
  scene.add(ghost)
  function signal() {
    erase.geometry.dispose()
    const data = buildErase(app)
    function spill(uniform, room) {
      if (room < 0) uniform.value.set(0, -100, 0)
      else {
        const [x, z] = centre(room, get('size'))
        uniform.value.set(x, 1.35, z)
      }
    }
    const gold = get('gold')
    spill(uniforms.amber, gold >= 0 && get('goldAt') < 0 && !app.e.burned(gold) ? gold : -1)
    spill(uniforms.red, get('head') < 0 ? -1 : app.a['frames.room'][get('head')])
    erase.visible = data.indices.length > 0
    erase.geometry = geometry(data)
    uniforms.chase.value = get('budget') > 0 ? 1 : 0
    uniforms.pressure.value =
      get('budget') > 0
        ? Math.min(
            1,
            0.17 +
              (0.63 * get('used')) / get('budget') +
              (get('budget') - get('used') < 5 ? 0.19 : 0),
          )
        : 0
  }
  function ink() {
    chalk.geometry.dispose()
    chalk.visible = get('marks') > 0 || get('inkRoom') >= 0
    chalk.geometry = geometry(buildChalk(app))
  }
  function rebuild(open = false) {
    floor.geometry.dispose()
    floor.geometry = geometry(buildFloor(app, open))
    uniforms.phase.value = get('found')
    uniforms.studio.value = Math.ceil(get('archive') / 10)
    ink()
    signal()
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
    uniforms.gloom.value = view.gloom ?? 0
    uniforms.fright.value = view.fright ?? 0
    const at = view.ghost
    ghost.visible = !!at
    if (at) {
      ghost.position.set(at.x, 1.21, at.z)
      ghost.rotation.set(0, Math.atan2(view.x - at.x, view.z - at.z), 0)
      uniforms.near.value = at.near
    }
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
    signal,
    rebuild,
  }
}
