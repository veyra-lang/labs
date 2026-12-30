// The sea bed of the dive: sand with moving light, kelp, corals, fish and the
// Watcher. Code draws all of it. In the dark the reef shines by itself.
import * as R from '../../packages/engine/render/index.mjs'
import { rng, surface } from '../paint.mjs'

const tau = Math.PI * 2
const wave = (x, z) =>
  0.62 * Math.sin(x * 0.31 + z * 0.17) +
  0.38 * Math.sin(x * 0.73 - z * 0.41 + 2) +
  0.17 * Math.sin(x * 1.63 + z * 1.27)
// The ground dips under the diver, so nothing stands in front of the lens.
export function ground(x, z) {
  const d = Math.hypot(x, z)
  return -5.1 + wave(x, z) * Math.min(1, d / 9) + 0.0022 * Math.max(0, d - 9) ** 2
}
const shared = `
  uniform float seconds,light;
  uniform vec3 water;
  varying vec3 at;
  varying vec3 eye;
  float mesh2(vec2 p){
    vec2 q=p;float c=0.;
    for(int i=0;i<3;++i){
      q+=vec2(sin(q.y*1.7+seconds*.62),cos(q.x*1.5-seconds*.51))*.62;
      c+=1./(1.+9.*abs(sin(q.x)+cos(q.y)));
      q=q*1.37+vec2(1.7,9.2);
    }
    return c*.5;
  }
  // The diver's lamp: a soft cone, strongest close by.
  float torch(){
    float far=length(eye);
    return light*smoothstep(.62,.99,-eye.z/far)*exp(-far*.085)*3.4;
  }
  float haze(){return exp(-length(eye)*.052);}
  // Water takes the red first, then everything turns blue.
  vec3 through(vec3 c){
    float d=length(eye);
    c*=exp(-d*vec3(.085,.026,.012));
    return mix(vec3(.004,.10,.17)*(.25+light*.75),c,exp(-d*.045))*water;
  }
`
export function reef(scene, seconds, light) {
  const water = { value: new R.Vec3(1, 1, 1) }
  const uniforms = { seconds, light, water }
  const rand = rng(4021)
  const root = new R.Group()
  scene.add(root)
  function layer(geo, vertexShader, fragmentShader, order, more = {}) {
    const { uniforms: extra, ...rest } = more
    const mesh = new R.Mesh(
      geo,
      new R.Program({
        uniforms: { ...uniforms, ...extra },
        transparent: true,
        side: 'both',
        vertexShader,
        fragmentShader: shared + fragmentShader,
        ...rest,
      }),
    )
    mesh.frustumCulled = false
    mesh.renderOrder = order
    root.add(mesh)
    return mesh
  }
  const build = (data, index) => {
    const geo = new R.Geometry()
    for (const [name, [list, n]] of Object.entries(data))
      geo.setAttribute(name, new R.FloatAttribute(list, n))
    geo.setIndex(index)
    return geo
  }
  function sand() {
    const v = [],
      tilt = [],
      idx = [],
      across = 120,
      rows = 62
    for (let r = 0; r <= rows; r++)
      for (let i = 0; i <= across; i++) {
        const d = 2.5 + 40 * (r / rows) ** 1.7,
          an = -2.2 + (4.4 * i) / across
        const x = Math.sin(an) * d,
          z = -Math.cos(an) * d
        v.push(x, ground(x, z), z)
        const sx = ground(x - 0.2, z) - ground(x + 0.2, z),
          sz = ground(x, z - 0.2) - ground(x, z + 0.2),
          size = Math.hypot(sx, 0.4, sz)
        tilt.push(sx / size, 0.4 / size, sz / size)
        if (r < rows && i < across) {
          const n = r * (across + 1) + i
          idx.push(n, n + 1, n + across + 1, n + 1, n + across + 1, n + across + 2)
        }
      }
    layer(
      build({ position: [v, 3], tilt: [tilt, 3] }, idx),
      `attribute vec3 tilt;varying vec3 at,eye,up;void main(){at=position;up=tilt;vec4 v=modelViewMatrix*vec4(position,1.);eye=v.xyz;gl_Position=projectionMatrix*v;}`,
      `varying vec3 up;float grain(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5);}
      void main(){
        vec3 n=normalize(up);
        float ripple=sin(at.x*5.2+at.z*2.1+1.8*sin(at.z*.9))*.5+.5;
        float speck=grain(floor(at.xz*26.));
        float slope=smoothstep(.8,1.,n.y);
        vec3 base=mix(vec3(.07,.15,.19),vec3(.33,.41,.38),slope)*(.72+.18*ripple+.16*speck);
        float net=mesh2(at.xz*.62);
        vec3 c=base*(.13+light*.30)*vec3(.42,.88,1.12);
        c+=vec3(.16,.62,.72)*net*net*(.10+light*.42)*slope;
        c+=base*vec3(1.35,1.16,.92)*torch()*1.5;
        // Glowing patches wake when the lamp is off.
        vec2 cell=floor(at.xz*2.3);
        float k=grain(cell);
        float dot1=1.-smoothstep(.03,.13,length(fract(at.xz*2.3)-.5-.26*vec2(sin(k*40.),cos(k*61.))));
        float calm=.5+.5*sin(seconds*.9+k*30.);
        vec3 glow=mix(vec3(.1,.92,.86),vec3(.62,.35,1.),step(.6,fract(k*7.)))*dot1*step(.7,k)*calm*(1.-light)*.9;
        gl_FragColor=vec4(through(c)+glow*haze(),smoothstep(.02,.34,haze()));
      }`,
      -8,
    )
  }
  function kelp() {
    const v = [],
      spec = [],
      idx = []
    for (let i = 0; i < 128; i++) {
      const an = -2 + 4 * rand(),
        d = 10 + 20 * rand() ** 0.8
      // Leave open water straight ahead.
      if (Math.abs(an) < 0.36 && d < 19) continue
      const x = Math.sin(an) * d,
        z = -Math.cos(an) * d,
        tall = 2.2 + rand() * 6.4,
        phase = rand() * tau
      for (let j = 0; j <= 26; j++) {
        const n = v.length / 3
        for (const side of [-1, 1]) {
          v.push(x, ground(x, z) - 0.1, z)
          spec.push(side, j / 26, tall, phase)
        }
        if (j < 26) idx.push(n, n + 1, n + 2, n + 1, n + 2, n + 3)
      }
    }
    layer(
      build({ position: [v, 3], spec: [spec, 4] }, idx),
      `attribute vec4 spec;uniform float seconds;varying vec3 at,eye;varying vec3 leaf;
      void main(){
        float s=spec.y,h=s*spec.z;
        vec3 p=position;
        float sway=sin(seconds*.55+spec.w+h*.42)*.42+sin(seconds*.23+position.x*.3)*.5;
        p.x+=sway*s*s*(1.+spec.z*.13);
        p.z+=.3*cos(seconds*.41+spec.w+h*.5)*s;
        p.y+=h;
        at=p;leaf=vec3(spec.x,s,spec.w);
        vec4 v=modelViewMatrix*vec4(p,1.);
        float fronds=.35+.65*abs(sin(s*spec.z*3.4+spec.w));
        v.x+=spec.x*(.045+.20*fronds*sin(min(1.,s*1.04)*3.14159));
        eye=v.xyz;gl_Position=projectionMatrix*v;
      }`,
      `varying vec3 leaf;
      void main(){
        float edge=abs(leaf.x);
        float vein=1.-smoothstep(.0,.16,edge);
        vec3 body=mix(vec3(.012,.10,.10),vec3(.12,.22,.09),leaf.y*.8);
        vec3 c=body*(.18+.62*light*leaf.y)+vec3(.05,.30,.31)*pow(edge,5.)*(.12+light*.75);
        c+=body*vec3(1.7,1.4,.8)*torch()*1.1+vein*vec3(.05,.12,.05)*light;
        float bead=pow(.5+.5*sin(leaf.y*64.+leaf.z*9.),60.)*pow(1.-edge,2.);
        vec3 glow=vec3(.12,.95,.78)*bead*(1.-light)*(.55+.45*sin(seconds*1.3+leaf.z*5.+leaf.y*8.))*1.3;
        gl_FragColor=vec4(through(c)+glow*haze()*1.6,smoothstep(.10,.5,haze()));
      }`,
      -7,
    )
  }
  function corals() {
    const v = [],
      tint = [],
      spec = [],
      idx = []
    const inks = [
      [0.82, 0.3, 0.26],
      [0.84, 0.6, 0.32],
      [0.72, 0.36, 0.56],
      [0.34, 0.66, 0.6],
      [0.5, 0.42, 0.78],
    ]
    for (let k = 0; k < 74; k++) {
      const an = -1.9 + 3.8 * rand(),
        d = 5.6 + 13 * rand() ** 1.2
      const cx = Math.sin(an) * d,
        cz = -Math.cos(an) * d,
        ink = inks[Math.floor(rand() * inks.length)],
        tubes = 3 + Math.floor(rand() * 6),
        fat = rand() < 0.4
      for (let i = 0; i < tubes; i++) {
        const x = cx + (rand() - 0.5) * 1.3,
          z = cz + (rand() - 0.5) * 1.3,
          tall = (fat ? 0.35 : 0.6) + rand() * (fat ? 0.5 : 1.25),
          wide = fat ? 0.24 + rand() * 0.22 : 0.07 + rand() * 0.08,
          lx = (rand() - 0.5) * 0.7,
          lz = (rand() - 0.5) * 0.7,
          y = ground(x, z) - 0.08
        for (let j = 0; j <= 7; j++) {
          const s = j / 7,
            r = wide * (fat ? Math.sqrt(Math.max(0, 1 - s * s)) : 0.7 + 0.5 * s * s)
          for (let q = 0; q <= 9; q++) {
            const u = (q / 9) * tau,
              n = v.length / 3
            v.push(
              x + lx * s * tall + Math.cos(u) * r,
              y + s * tall,
              z + lz * s * tall + Math.sin(u) * r,
            )
            tint.push(...ink)
            spec.push(s, Math.cos(u), Math.sin(u), fat ? 1 : 0)
            if (j < 7 && q < 9) idx.push(n, n + 1, n + 10, n + 1, n + 10, n + 11)
          }
        }
      }
    }
    layer(
      build({ position: [v, 3], tint: [tint, 3], spec: [spec, 4] }, idx),
      `attribute vec3 tint;attribute vec4 spec;varying vec3 at,eye,ink;varying vec4 kind;
      void main(){at=position;ink=tint;kind=spec;vec4 v=modelViewMatrix*vec4(position,1.);eye=v.xyz;gl_Position=projectionMatrix*v;}`,
      `varying vec3 ink;varying vec4 kind;
      void main(){
        float round1=.5+.5*kind.y;
        float ridges=.84+.16*sin(kind.x*46.+kind.y*3.)*(1.-.6*kind.w);
        ridges*=.55+.45*smoothstep(0.,.45,kind.x);
        float net=mesh2(at.xz*.62+at.y);
        vec3 c=ink*(.05+light*.42)*(.45+.55*round1)*ridges;
        c+=ink*net*light*.22+ink*torch()*(.28+.62*round1)*ridges;
        float tip=smoothstep(.72,1.,kind.x);
        c+=ink*tip*.12;
        vec3 glow=mix(ink,vec3(.3,1.,.95),.35)*(tip*1.5+.10*round1)*(1.-light)*(.65+.35*sin(seconds*1.1+at.x*3.));
        gl_FragColor=vec4(through(c)+glow*haze(),smoothstep(.06,.4,haze()));
      }`,
      -7.5,
    )
  }
  function fish() {
    const v = [],
      spec = [],
      idx = []
    const body = [
      [1, 0],
      [0.45, 0.3],
      [0.45, -0.26],
      [-0.35, 0.16],
      [-0.35, -0.14],
      [-0.62, 0.02],
      [-1, 0.27],
      [-1, -0.25],
    ]
    const faces = [0, 1, 2, 1, 2, 3, 2, 3, 4, 3, 4, 5, 5, 6, 7]
    for (let school = 0; school < 4; school++)
      for (let i = 0; i < 84; i++) {
        const n = v.length / 3,
          a = rand() * tau,
          r = Math.sqrt(rand())
        const ox = Math.cos(a) * r * 3.4,
          oy = Math.sin(a) * r * 1,
          oz = (rand() - 0.5) * 3
        for (const [x, y] of body) {
          v.push(x, y, ox)
          spec.push(oy, oz, school, rand() * 0.0001 + i)
        }
        idx.push(...faces.map(f => f + n))
      }
    layer(
      build({ position: [v, 3], spec: [spec, 4] }, idx),
      `attribute vec4 spec;uniform float seconds,startle;varying vec3 at,eye;varying vec2 side;varying float who;
      void main(){
        float s=spec.z,i=spec.w;
        float way=mod(s,2.)<.5?1.:-1.;
        float turn=-1.75*way+way*mod(seconds*(.055+.012*s)+s*.93,3.5);
        float r=10.5+s*2.3+spec.y+startle*5.;
        float a=turn+position.z*way/r+.03*sin(seconds*.9+i);
        float bob=spec.x+.24*sin(seconds*.8+i*1.7)+.7*sin(seconds*.19+s*2.);
        vec3 c=vec3(sin(a)*r,-1.9+s*1.25+bob,-cos(a)*r);
        vec3 ahead=vec3(cos(a),0.,sin(a))*way;
        float size=.15+.05*fract(i*.37);
        float tail=min(0.,position.x)*sin(seconds*9.+i*2.1)*.5;
        vec3 p=c+ahead*position.x*size+vec3(0.,position.y*size*1.15,0.)+vec3(sin(a),0.,-cos(a))*tail*size;
        at=p;side=position.xy;who=i;
        vec4 v=modelViewMatrix*vec4(p,1.);eye=v.xyz;gl_Position=projectionMatrix*v;
      }`,
      `varying vec2 side;varying float who;
      void main(){
        float flank=smoothstep(.3,-.05,side.y);
        float flash=pow(.5+.5*sin(seconds*1.3+who*.61+at.x*.7),9.);
        vec3 c=mix(vec3(.03,.16,.24),vec3(.42,.78,.86),flank)*(.16+light*(.5+.8*flash));
        c+=vec3(.95,.98,.9)*torch()*(.35+flash);
        float lamp=1.-smoothstep(.0,.16,length(side-vec2(.45,-.02)));
        vec3 glow=vec3(.2,.95,1.)*lamp*(1.-light)*1.7;
        gl_FragColor=vec4(through(c)+glow*haze(),smoothstep(.12,.55,haze()));
      }`,
      -6,
      { uniforms: { startle } },
    )
  }
  const startle = { value: 0 }
  sand()
  corals()
  kelp()
  fish()

  const image = new R.Bitmap(portrait().canvas)
  const show = { value: 0 },
    near = { value: 0 }
  const watcher = layer(
    R.plane(2, 1),
    `varying vec3 at,eye;varying vec2 uv0;void main(){uv0=uv;at=position;vec4 v=modelViewMatrix*vec4(position,1.);eye=v.xyz;gl_Position=projectionMatrix*v;}`,
    `uniform sampler2D look;uniform float show,near;varying vec2 uv0;
    void main(){
      vec4 t=texture2D(look,uv0);
      float glow=max(0.,max(t.g,t.r)-.3);
      vec3 c=t.rgb*(.55+light*.5+near*.6)+t.rgb*glow*(.7+.4*sin(seconds*3.));
      gl_FragColor=vec4(c,t.a*show);
    }`,
    -5,
    { depthWrite: false, uniforms: { look: { value: image }, show, near } },
  )
  watcher.visible = false
  return {
    root,
    water,
    startle,
    // age and side come from the rules. strike brings it to the lens.
    watcher(angle, side, age, state) {
      watcher.visible = state > 0
      if (!state) return
      const strike = state === 2 ? Math.min(1, (age - 2.6) / 0.35) : 0
      const leave = Math.max(0, (age - 4.6) / 1.8)
      const d = 13 - strike * 8.4 + leave * 9
      show.value = Math.min(1, age / 1.2) * Math.max(0, 1 - leave)
      near.value = strike
      // On a strike the head comes to the lens, not the flank.
      const slip = -4.2 * side * strike
      watcher.position.set(
        Math.sin(angle) * d + Math.cos(angle) * slip,
        0.3 + 0.35 * Math.sin(age * 1.6) - strike * 0.5,
        -Math.cos(angle) * d + Math.sin(angle) * slip,
      )
      watcher.rotation.set(0, -angle, 0.05 * Math.sin(age * 1.3))
      watcher.scale.set(-6.4 * side, 6.4 + strike * 1.2, 1)
    },
  }
}

// A long old fish with a lamp of its own.
function portrait() {
  const g = surface(1024, 512)
  g.clearRect(0, 0, 1024, 512)
  const body = new Path2D()
  body.moveTo(70, 292)
  body.bezierCurveTo(96, 150, 250, 92, 420, 118)
  body.bezierCurveTo(600, 142, 760, 190, 880, 236)
  body.bezierCurveTo(930, 200, 970, 150, 1008, 128)
  body.bezierCurveTo(988, 210, 988, 306, 1012, 392)
  body.bezierCurveTo(968, 362, 926, 318, 884, 288)
  body.bezierCurveTo(760, 330, 620, 372, 470, 390)
  body.bezierCurveTo(360, 402, 270, 398, 214, 372)
  body.bezierCurveTo(176, 356, 150, 340, 178, 322)
  body.bezierCurveTo(140, 322, 100, 318, 70, 292)
  const fins = new Path2D()
  fins.moveTo(380, 122)
  for (let i = 0; i <= 8; i++) {
    fins.lineTo(400 + i * 44, 58 + i * 13 + (i % 2) * 22)
    fins.lineTo(418 + i * 44, 126 + i * 11)
  }
  fins.lineTo(380, 150)
  fins.moveTo(430, 360)
  fins.bezierCurveTo(440, 430, 520, 474, 590, 470)
  fins.bezierCurveTo(560, 430, 540, 396, 548, 356)
  const skin = g.createLinearGradient(0, 80, 0, 410)
  skin.addColorStop(0, '#2a6b83')
  skin.addColorStop(0.3, '#123f55')
  skin.addColorStop(0.75, '#071e2f')
  skin.addColorStop(1, '#04121e')
  g.fillStyle = '#0d3448'
  g.fill(fins)
  g.strokeStyle = '#3f8ea077'
  g.lineWidth = 2
  g.stroke(fins)
  g.fillStyle = skin
  g.fill(body)
  g.save()
  g.clip(body)
  const rand = rng(88)
  for (let i = 0; i < 900; i++) {
    g.fillStyle = i % 3 ? '#04182766' : '#59a8b530'
    const x = 90 + rand() * 860,
      y = 100 + rand() * 300
    g.beginPath()
    g.ellipse(x, y, 3 + rand() * 9, 2 + rand() * 3, 0.2, 0, tau)
    g.fill()
  }
  g.lineWidth = 14
  g.strokeStyle = '#7fd6e455'
  g.stroke(body)
  // Gill slits.
  g.lineWidth = 5
  g.strokeStyle = '#020c15'
  for (let i = 0; i < 4; i++) {
    g.beginPath()
    g.arc(300 + i * 24, 250, 86, -0.6, 0.7)
    g.stroke()
  }
  g.restore()
  // The mouth and its teeth.
  g.fillStyle = '#01060c'
  g.beginPath()
  g.moveTo(72, 292)
  g.bezierCurveTo(130, 268, 200, 280, 262, 312)
  g.bezierCurveTo(220, 352, 170, 352, 150, 338)
  g.bezierCurveTo(140, 322, 100, 318, 72, 292)
  g.fill()
  g.fillStyle = '#dcefe6'
  for (let i = 0; i < 11; i++) {
    const x = 92 + i * 15,
      y = 284 - Math.sin((i / 10) * Math.PI) * 10 + i * 1.6
    g.beginPath()
    g.moveTo(x - 4, y)
    g.lineTo(x + 5, y)
    g.lineTo(x - 1, y + 20 + (i % 3) * 9)
    g.fill()
    if (i < 8) {
      g.beginPath()
      g.moveTo(x + 40, 344 - i * 3)
      g.lineTo(x + 49, 343 - i * 3)
      g.lineTo(x + 43, 322 - (i % 2) * 9 - i * 2)
      g.fill()
    }
  }
  const glow = (x, y, r, ink) => {
    const c = g.createRadialGradient(x, y, 0, x, y, r)
    c.addColorStop(0, '#fff')
    c.addColorStop(0.18, ink)
    c.addColorStop(1, ink + '00')
    g.fillStyle = c
    g.beginPath()
    g.arc(x, y, r, 0, tau)
    g.fill()
  }
  for (let i = 0; i < 19; i++)
    glow(330 + i * 29, 292 + 22 * Math.sin(i * 0.35) - i * 1.4, 13, '#4ff3ff')
  for (let i = 0; i < 12; i++) glow(400 + i * 36, 340 - i * 4, 7, '#a9f6d2')
  // The eye.
  glow(196, 214, 62, '#ffb03a')
  g.fillStyle = '#ffd467'
  g.beginPath()
  g.arc(196, 214, 25, 0, tau)
  g.fill()
  g.fillStyle = '#150a02'
  g.beginPath()
  g.ellipse(196, 214, 7, 21, 0, 0, tau)
  g.fill()
  g.fillStyle = '#fff'
  g.beginPath()
  g.arc(187, 204, 5, 0, tau)
  g.fill()
  // The lure.
  g.strokeStyle = '#3c8194'
  g.lineWidth = 5
  g.beginPath()
  g.moveTo(236, 132)
  g.bezierCurveTo(200, 40, 100, 20, 56, 96)
  g.stroke()
  glow(54, 104, 52, '#8dffe0')
  return g
}
