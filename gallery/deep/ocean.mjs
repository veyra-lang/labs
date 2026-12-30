import * as R from '../../packages/engine/render/index.mjs'
import { rng } from '../paint.mjs'
import { reef } from './reef.mjs'

// Gate coordinates use the same isotropic frame as the Veyra steering.
// The shrinking outer arc is the actual time left to cross.
const routeWater = `
 uniform vec4 passage,lure,tide,thermal;
 uniform float reduced;
 vec3 crossing(vec3 waterColour){
    float biome=tide.x;
    float t=seconds*(1.-reduced);
    vec2 p=(uv0-.5)*2.*vec2(max(1.,aspect),max(1.,1./aspect));
    vec3 seabed=biome<1.?vec3(.035,.38,.53):biome<2.?vec3(.01,.42,.335):vec3(.24,.114,.446);
    vec3 mist=biome<1.?vec3(.38,.93,1.):biome<2.?vec3(.52,1.,.79):vec3(.875,.56,1.);
    vec3 colour=mix(waterColour*vec3(.525,.66,.72),seabed,.19+.26*uv0.y);
    // Defocused shoals at different depths pass the gate.
    float banks=abs(uv0.x-.5)*1.98;
    for(int i=0;i<2;++i){
      float layer=float(i);
      float y=uv0.y+layer*.13;
      float u=uv0.x*(14.+layer*14.)+.17*sin(y*13.+t*.81+layer);
      float h=hash(vec2(floor(u),layer+biome));
      float tip=.12+banks*banks*(.24+.52*h)-layer*.05;
      float blade=abs(fract(u)-.5);
      float stem=1.-smoothstep(.047,.14,blade);
      float leaf=1.-smoothstep(.12,.21,blade+sin(y*103.+h*31.)*.13);
      float rock=smoothstep(.03,.25,h)*smoothstep(.0,.13,(tip-uv0.y)+.10-.22*blade);
      float chimney=(1.-smoothstep(.19,.28,blade))*(.48+.52*smoothstep(.4,.68,h));
      float shape=biome<1.?rock:biome<2.?max(stem,leaf):chimney;
      if(biome>1.5){
        float fumes=1.-smoothstep(.02,.29,blade);
        float jet=exp(-abs(uv0.y-tip)*13.)*smoothstep(.1,.45,uv0.y)*smoothstep(.33,.86,banks);
        colour+=vec3(.21,.084,.54)*fumes*jet*(.66+.23*sin(19.*uv0.y-t));
      }
      colour=mix(colour,vec3(.002,.047,.093)*(1.-layer*.53),
        (.45+.34*layer)*(1.-smoothstep(tip-.052,tip+.026,uv0.y))*shape);
    }
    vec2 lane=normalize(vec2(.001,.08)+tide.zw);
    vec2 q=vec2(dot(p,lane),dot(p,vec2(-lane.y,lane.x)));
    float band=floor(q.y*13.);
    float salt=hash(vec2(19.,band));
    float flow=q.x-t*(.23+length(tide.zw)*.19)+21.*salt;
    float thread=abs(fract(q.y*13.)-.5-.32*sin(flow*5.+salt*4.));
    float mote=1.-smoothstep(.0,.11,thread);
    colour+=mist*.105*mote*pow(max(0.,cos(flow*3.1)),11.)*(.44+salt);
    if(thermal.z>.0){
      vec2 axis=p-thermal.xy;
      float radius=length(axis)/thermal.z;
      float spin=atan(axis.y,axis.x)*3.-t*1.41+radius*7.;
      float plume=(1.-smoothstep(.0,1.39,radius))*(.43+.4*sin(spin));
      colour+=vec3(.88,.16,.18)*plume;
      colour+=vec3(.48,.085,.097)*exp(-23.*abs(radius-1.));
    }
    vec2 radial=p-passage.xy;
    float d=length(radial),r=passage.z;
    if(lure.w>1.5)return colour+.14*mist*exp(-1.3*length(p));
    float clock=fract(atan(radial.x,radial.y)/6.2831853+1.);
    vec3 light=mix(vec3(1.,.73,.34),vec3(.40,1.,.84),tide.y);
    if(thermal.w>.0){
      float rays=sin(atan(radial.y,radial.x)*12.);
      float call=step(1.5,thermal.w);
      colour+=mix(vec3(.71,.91,1.),vec3(.92,.9,.42),call)*(1.-smoothstep(.002,.012,abs(d-r-.056)))*smoothstep(-.3,.16,rays);
      light=mix(vec3(.81,.91,.99),vec3(1.,.88,.34),call);
    }
    float pixels=clamp(fwidth(d),.0014,.011);
    colour+=light*(.062*(1.-smoothstep(.93*r,r,d))+.164*exp(-abs(d-r)*28.));
    float edge=1.-smoothstep(.002,.002+pixels,abs(d-r));
    float track=1.-smoothstep(.003,.003+pixels,abs(d-r-.025));
    colour=mix(colour,light,.76*edge);
    colour=mix(colour,vec3(.98,.94,.71),track*(.13+.83*step(clock,passage.w)));
    float l=length(p-lure.xy);
    colour+=vec3(.43,.92,.99)*(.57*exp(-42.*l)+.22*exp(-8.*l));
    colour=mix(colour,vec3(.996,.984,.883),1.-smoothstep(.013,.019+pixels,l));
    colour+=vec3(.68,.98,1.)*.65*(1.-smoothstep(.002,.002+pixels,abs(l-.044)));
    if(lure.z>0.)colour+=mist*.37*lure.z*exp(-73.*abs(l-.03-.38*(1.-lure.z)));
    return colour;
 }
`

const water = `
  varying vec2 uv0;
  uniform float seconds, light, aspect, azimuth;
  uniform vec3 water;
  float hash(vec2 p){return fract(sin(dot(p,vec2(128.77,311.3)))*43758.54);}
  float cloud(vec2 p){
    vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
  }
  ${routeWater}
  void main(){
    vec2 p=uv0-.5;p.x*=aspect;
    vec2 source=vec2(-.37-azimuth*.52,.83);
    float theta=atan((p.x-source.x)/(source.y-p.y));
    float flow=seconds*.075;
    float rays=.46*cloud(vec2(theta*16.,flow))+.35*cloud(vec2(theta*24.,flow+10.))+.19*cloud(vec2(theta*94.,flow*.36));
    float surface=exp(-2.87*length((source-p)*vec2(.72,1.)));
    float lamp=exp(-4.*length(p));
    float clarity=.075+light*.925;
    vec3 col=vec3(.006,.026,.068)+vec3(.005,.067,.088)*uv0.y;
    col+=clarity*vec3(.055,.54,.73)*(.13+.22*uv0.y+surface*(.18+rays*2.9)+.20*lamp);
    col+=vec3(.012,.085,.11)*lamp*light;
    float ridge=cloud(vec2((p.x+azimuth)*4.,5.))*.19+pow(abs(uv0.x-.5)*2.,5.)*.18-.057;
    // The gates keep their dark banks. The open dive has a real sea bed.
    if(passage.z>0.)col*=.59+.41*smoothstep(ridge-.01,ridge+.015,uv0.y);
    else col*=water;
    col*=1.-.4*dot(uv0-.5,uv0-.5)*2.;
    col+=.015*(hash(floor(gl_FragCoord.xy))-.5);
    if(passage.z>0.)col=crossing(col);
    gl_FragColor=vec4(col,1.);
  }`
const bellShader = `
  varying vec2 uv0;
  varying float edge;
  uniform float seconds, pulse, opacity, kind;
  uniform vec3 tint;
  void main(){
    float u=uv0.x*6.2831853;
    float s=uv0.y;
    float f=kind==1.?12.:16.;
    float d=u*f + .65*sin(s*4.+seconds*.41);
    float rib=pow(.5+.5*cos(d),24.);
    float thread=pow(.5+.5*cos(d*3.+s*4.),29.);
    float peak=pow(.5+.5*cos(d*.25+cos(s*8.)*.3),3.)*(1.-smoothstep(.0,.56,s));
    float rim=exp(-abs(s-.944)*110.)+.58*exp(-abs(s-.99)*215.);
    float fringe=pow(.5+.5*cos(u*72.),3.)*smoothstep(.87,.916,s);
    float veins=(.072+rib*.52+thread*.095)*smoothstep(.05,.46,s);
    float v=.065+pow(edge,3.)*.84+veins+rim*.98+peak*.59+fringe*.29;
    float knot=cos(d)*.5+.5;
    float pearls=pow(knot,21.)*exp(-abs(s-.811-.026*cos(d*4.))*57.);
    float glint=pow(.5+.5*cos(u*4.-seconds*.69),6.)*exp(-abs(s-.4)*12.);
    vec3 c=mix(tint,vec3(.82,.99,1.),clamp(pearls+.77*rim+glint+peak*.57,0.,1.));
    c+=tint*(pulse*.049+.07);
    gl_FragColor=vec4(c,opacity*(v+.77*pearls+glint*.65));
  }`
const sway = `
  uniform float seconds,pulse,kind;
  varying vec2 uv0;
  varying float edge;
  void main(){
    uv0=uv;
    float s=uv.y;
    float a=uv.x*6.2831853;
    float r=sin(s*1.88);
    r*=1.+.069*cos(a*(kind==1.?12.:16.))*pow(s,2.)+.057*pulse;
    float h=(cos(s*1.84)+.14)*(.82-pulse*.048);
    h+=.042*sin(16.*a)*s*s;
    vec3 p=vec3(r*cos(a),h,r*sin(a));
    vec4 v=modelViewMatrix*vec4(p,1.);
    vec3 n=normalize(normalMatrix*vec3(cos(a)*sin(s*1.84),cos(s*1.84),sin(a)*sin(s*1.84)));
    edge=1.-abs(dot(n,normalize(-v.xyz)));
    gl_Position=projectionMatrix*v;
  }`
const strand = `
  attribute vec4 spec;
  varying vec2 uv0;
  uniform float seconds,pulse;
  varying float lace;
  void main(){
    uv0=uv; float t=uv.y, side=uv.x;
    float base=spec.x,rad=spec.y,len=spec.z;
    lace=spec.w;
    float phase=seconds+base*2.;
    float v=base+sin(t*3.1+phase*.6)*t*.39;
    float r=rad*(1.+.056*pulse-t*.36);
    float fall=t*len;
    float flutter=cos(fall*5.+phase);
    vec3 p=vec3(cos(v)*r+.085*sin(fall*3.3-phase)*t,-.046-fall+.052*flutter*t,sin(v)*r);
    p.x+=.6*t*t+.115*sin(fall*2.-seconds)*t;
    p.z+=.11*sin(t*9.-phase)*t;
    float frill=sin(t*52.+phase)*.5+.5;
    float width=mix(.009,.046+.081*frill,lace)*(.97-.85*t);
    p.y+=mix(0.,.062,lace)*frill*side;
    vec4 mv=modelViewMatrix*vec4(p,1.);
    mv.x+=side*width;
    mv.z+=lace*.051*sin(fall*31.+phase);
    gl_Position=projectionMatrix*mv;
  }`
const thread = `
  varying vec2 uv0;
  uniform float seconds,opacity;
  uniform vec3 tint;
  varying float lace;
  void main(){
    float t=uv0.y;
    float f=.5+.5*sin(t*89.-seconds*2.);
    float a=mix(.55+.35*f,.11+.22*f+.32*pow(abs(uv0.x),4.),lace);
    gl_FragColor=vec4(mix(tint,vec3(.95,.91,1.),f*.44),opacity*a*(1.-t*t));
  }`

function tentacles() {
  const uv = [],
    spec = [],
    idx = [],
    v = [],
    rand = rng(297)
  for (let i = 0; i < 42; i++) {
    const lace = i < 7,
      k = lace ? i / 7 : (i - 7) / 35
    const base = k * Math.PI * 2,
      r = lace ? 0.18 + rand() * 0.21 : 0.74 + rand() * 0.21
    const len = lace ? 1.27 + rand() * 1.28 : 0.47 + rand() * 3.37
    for (let j = 0; j <= 65; j++) {
      const n = v.length / 3
      for (const side of [-1, 1]) {
        uv.push(side, j / 65)
        spec.push(base, r, len, +lace)
        v.push(0, 0, 0)
      }
      if (j < 65) idx.push(n, n + 1, n + 2, n + 1, n + 2, n + 3)
    }
  }
  const geo = new R.Geometry()
  geo.setAttribute('position', new R.FloatAttribute(v, 3))
  geo.setAttribute('uv', new R.FloatAttribute(uv, 2))
  geo.setAttribute('spec', new R.FloatAttribute(spec, 4))
  geo.setIndex(idx)
  return geo
}
export function ocean(app) {
  const { c, a, get } = app
  const scene = new R.Scene(),
    camera = new R.Perspective(54, 1, 0.1, 55)
  const renderer = new R.Renderer({ canvas: c, antialias: true, alpha: false })
  const seconds = { value: 0 },
    light = { value: 1 },
    aspect = { value: 1 },
    azimuth = { value: 0 }
  const passage = { value: new R.Vec4() },
    lure = { value: new R.Vec4() },
    thermal = { value: new R.Vec4() },
    tide = { value: new R.Vec4() }
  const reduced = { value: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0 }
  const floor = reef(scene, seconds, light)
  const wall = new R.Mesh(
    R.plane(2, 2),
    new R.Program({
      uniforms: {
        seconds,
        light,
        aspect,
        azimuth,
        water: floor.water,
        passage,
        lure,
        tide,
        thermal,
        reduced,
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 uv0; void main(){uv0=uv;gl_Position=vec4(position.xy,0.99,1.);}',
      fragmentShader: water,
    }),
  )
  wall.frustumCulled = false
  wall.renderOrder = -10
  scene.add(wall)
  const rand = rng(73001),
    p = []
  for (let i = 0; i < 8300; i++) p.push(rand() * 43 - 21, rand() * 25 - 12, rand() * -25)
  const dust = new R.Geometry()
  dust.setAttribute('position', new R.FloatAttribute(p, 3))
  scene.add(
    new R.Points(
      dust,
      new R.Program({
        uniforms: { seconds, light },
        transparent: true,
        blending: 'add',
        depthWrite: false,
        vertexShader: `varying float bright; uniform float seconds;
      void main(){
        vec3 p=position;
        p.y=mod(p.y+12.+seconds*(.064+.019*sin(p.z)),24.)-12.;
        p.x+=.26*sin(seconds*.33+p.y);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        bright=fract(sin(position.x*53.9)*6783.34);
        gl_PointSize=clamp(23./max(.3,-mv.z),.9,10.)*(.46+.76*bright);
      }`,
        fragmentShader: `uniform float light;varying float bright;
      void main(){float v=1.-smoothstep(0.,.5,length(gl_PointCoord-.5));
      gl_FragColor=vec4(.71,.95,1.,v*(.026+.41*bright*bright)*(.63+.37*light));}`,
      }),
    ),
  )
  const shell = R.plane(2, 2, 112, 30),
    veils = tentacles()
  const halo = R.plane(7.5, 7.5)
  const pods = Array.from({ length: 9 }, (_, i) => {
    const node = new R.Group(),
      kind = i % 3
    const uniforms = {
      seconds,
      pulse: { value: 0 },
      opacity: { value: 1 },
      kind: { value: kind },
      tint: {
        value: new R.Vec3(
          ...[
            [0.13, 0.91, 1],
            [1, 0.36, 0.225],
            [0.66, 0.47, 1],
          ][kind],
        ),
      },
    }
    const common = {
      uniforms,
      transparent: true,
      side: 'both',
      depthWrite: false,
      blending: 'add',
    }
    function mesh(geo, vs, fs) {
      const obj = new R.Mesh(
        geo,
        new R.Program({ ...common, vertexShader: vs, fragmentShader: fs }),
      )
      obj.frustumCulled = false
      node.add(obj)
    }
    mesh(shell, sway, bellShader)
    mesh(veils, strand, thread)
    mesh(
      halo,
      `varying vec2 uv0;
      void main(){uv0=uv;vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
      p.xy+=position.xy*length(modelMatrix[0].xyz);gl_Position=projectionMatrix*p;}`,
      `uniform float opacity;uniform vec3 tint; varying vec2 uv0;
      void main(){float d=length(uv0-.5);gl_FragColor=vec4(tint,opacity*.223*exp(-d*d*42.)*(1.-smoothstep(.35,.5,d)));}`,
    )
    scene.add(node)
    return { node, uniforms, normalTint: uniforms.tint.value.clone() }
  })
  // Delayed light packets follow the simulation's predecessor links.
  // Draw only the short luminous train between two active neighbours.
  const packets = new R.Geometry()
  const centres = new R.Attribute(new Float32Array(9 * 8 * 3), 3).setUsage(R.DynamicDrawUsage)
  packets.setAttribute('position', centres)
  const motes = new R.Points(
    packets,
    new R.Program({
      transparent: true,
      blending: 'add',
      depthWrite: false,
      vertexShader: `void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*p;
      gl_PointSize=clamp(128./max(.1,-p.z),3.,32.);
    }`,
      fragmentShader: `void main(){
      float r=length(gl_PointCoord-.5);
      gl_FragColor=vec4(.47,.92,1.,.62*exp(-r*r*35.));
    }`,
    }),
  )
  motes.frustumCulled = false
  scene.add(motes)
  function propagate() {
    const t = get('wave')
    let count = 0
    if (t >= 0)
      for (let i = 0; i < 9; i++) {
        const origin = a['bell.source'][i]
        if (origin < 0) continue
        const start = a['bell.arrival'][origin],
          end = a['bell.arrival'][i]
        for (let j = 0; j < 8; j++) {
          const f = (t - start - j * 0.026) / (end - start)
          if (f <= 0 || f >= 1) continue
          const axis = name => {
            const v = a['bell.' + name]
            return (1 - f) * v[origin] + f * v[i]
          }
          centres.setXYZ(
            count++,
            axis('x') + 0.032 * Math.sin(11 * i + j),
            axis('y') + 0.16 * Math.sin(Math.PI * f),
            axis('z'),
          )
        }
      }
    packets.setDrawRange(0, count)
    centres.needsUpdate = count > 0
    motes.visible = count > 0
  }
  let focal = 2
  function resize() {
    renderer.setPixelRatio(app.ratio)
    renderer.setSize(app.px, app.py, false)
    aspect.value = camera.aspect = app.px / app.py
    camera.fov = aspect.value < 1 ? 72 : 54
    focal = 1 / Math.tan((camera.fov * Math.PI) / 360)
    camera.updateProjectionMatrix()
  }
  function draw() {
    const voyage = get('migration')
    floor.root.visible = !voyage
    if (voyage) {
      const theta = get('migrationTime')
      const safe = get('sheltered')
      seconds.value = reduced.value ? 0 : theta
      passage.value.set(
        get('beaconX'),
        get('beaconY'),
        get('reach'),
        get('tideTicks') / get('tideSpan'),
      )
      lure.value.set(get('lureX'), get('lureY'), get('signalTime') / 108, voyage === 3 ? 2 : 0)
      tide.value.set(
        get('habitat'),
        safe >= app.e.quota() ? 1 : 0,
        get('currentX'),
        get('currentY'),
      )
      thermal.value.set(
        get('eddyX'),
        get('eddyY'),
        get('eddyRadius'),
        app.e.echoGate() ? (app.e.callWindow() ? 2 : 1) : 0,
      )
      light.value = 0.65
      azimuth.value = 0.15
      motes.visible = false
      camera.rotation.set(0, 0, 0)
    } else {
      passage.value.z = 0
      seconds.value = get('time')
      propagate()
      light.value = 1 - get('dark')
      azimuth.value = get('yaw')
      camera.rotation.set(get('pitch'), -get('yaw'), 0, 'YXZ')
    }
    const mag = voyage ? 1 : get('zoom')
    if (camera.zoom !== mag) {
      camera.zoom = mag
      camera.updateProjectionMatrix()
    }
    pods.forEach(({ node, uniforms, normalTint }, i) => {
      uniforms.tint.value.copy(normalTint)
      if (voyage) {
        node.visible = !a['school.lost'][i]
        if (!node.visible) return
        const depth = 6 + 0.51 * (i % 3)
        const scale = (depth * Math.min(1, camera.aspect)) / focal
        const arrived = voyage === 3
        const slot = arrived ? app.e.homeSlot(i) : i
        node.visible = slot >= 0
        if (!node.visible) return
        const theta = arrived ? (slot * 2 * Math.PI) / get('sheltered') : 0
        const x = arrived ? 0.57 * Math.cos(theta) : a['school.x'][i],
          y = arrived ? 0.415 * Math.sin(theta) : a['school.y'][i]
        node.position.set(x * scale, y * scale, -depth)
        const warned = a['school.warned'][i] !== 0
        if (warned) uniforms.tint.value.set(1, 0.48, 0.09)
        const intensity = get('signalTime') / 108
        uniforms.opacity.value = arrived ? 0.75 : warned ? 0.83 : 0.51 + 0.055 * intensity
        uniforms.pulse.value = Math.sin(i * 1.63 + seconds.value * 3.25)
        node.scale.setScalar(scale * ((arrived ? 0.112 : 0.049) + (i % 3) * 0.008))
        node.rotation.set(
          0.16,
          i * 1.173 + seconds.value * 0.15,
          -0.34 * Math.max(-1, Math.min(1, a['school.vx'][i])),
        )
        return
      }
      node.position.set(a['bell.x'][i], a['bell.y'][i], a['bell.z'][i])
      node.rotation.set(
        0.26 + 0.18 * Math.sin(i + seconds.value * 0.44),
        i * 1.173 + seconds.value * 0.082,
        0.22 * Math.sin(3.127 * i + seconds.value * 0.63),
      )
      node.scale.setScalar(a['bell.radius'][i])
      const response = a['bell.glow'][i]
      uniforms.pulse.value = a['bell.pulse'][i] + 0.58 * response
      if (i === sea.gold) uniforms.tint.value.set(1, 0.78, 0.18)
      const k = i % 3 === 2 ? get('dark') ** 4 : light.value ** 1.25
      uniforms.opacity.value =
        Math.max(k * (i < 3 ? 0.98 : 0.635), response * 1.14) + 0.13 * response
      node.visible = uniforms.opacity.value > 0.015
    })
    renderer.render(scene, camera)
  }
  resize()
  const sea = {
    // The bell that is worth more tonight, or -1.
    gold: -1,
    resize,
    draw,
    floor,
    get focal() {
      return focal
    },
  }
  return sea
}
