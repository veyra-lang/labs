// Honed concrete under the collection. One decal, one batch of raised
// wheel stops. The existing sun, contact patches and planar reflector are
// shared by the whole row, even while the camera is between bays.
const VERTEX = `
varying vec2 ground;
void main() {
  ground=(modelMatrix*vec4(position,1.)).xz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const SURFACE = `
varying vec2 ground;
uniform float pitch,centre,shelf,serial[5],first;
uniform sampler2D stencil;
float grain(vec2 p){
  vec3 q=fract(vec3(p.xyx)*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float line(float d,float r,float aa){return 1.-smoothstep(r-aa,r+aa,abs(d));}
void main(){
  float index=floor(-ground.x/pitch+.5);
  vec2 p=vec2(-ground.x-pitch*index,ground.y);
  float x=abs(p.x),z=p.y;
  float edge=pitch*.5-x;
  float aa=clamp(fwidth(p.x)+fwidth(p.y),.001,.016)*.45;
  vec2 d=ground-vec2(centre,0.);
  float alpha=(1.-smoothstep(1.05,2.05,abs(d.y)))*(1.-smoothstep(2.,3.,abs(d.x)));
  float lit=1.-smoothstep(.11,.98,abs(index+centre/pitch));
  float salt=grain(floor(ground*242.));
  float stone=grain(floor(ground*611.));
  float flecks=(salt-.5)*.041+(stone-.5)*.024;
  float beam=exp(-7.*abs(p.x+.20-z*.27))*.09;
  float pool=exp(-dot(p,p)*1.2)*(.45+.55*lit);
  vec3 concrete=vec3(.123,.137,.147)+pool*vec3(.123,.119,.103)+beam*vec3(.8,.86,1.)+flecks;
  concrete-=line(x-.23,.078,.108)*.028;
  concrete-=line(edge,.004,aa)*.074;
  concrete-=line(z+.965,.003,aa)*.066;
  float mainLine=line(edge-.044,.011,aa);
  float slim=line(edge-.075,.002,aa);
  float cross=line(z+.91,.012,aa)*smoothstep(.32,.325,x)*step(.047,edge);
  float rim=clamp((mainLine+slim*.68)*smoothstep(-.965,-.957,z)*(1.-smoothstep(.6,.61,z))+cross,0.,1.);
  float scratch=smoothstep(.02,.24,salt*.62+stone*.38);
  float hazard=step(.5,fract((p.x+.58*z)*10.))*line(z-.49,.042,aa)*step(x,.535);
  vec3 warm=mix(vec3(.57,.59,.58),vec3(.98,.74,.24),lit);
  concrete=mix(concrete,warm,(rim+hazard*.67)*scratch*.88);
  // Parking numbers are part of the road and keep their correct perspective.
  vec2 uv=(p-vec2(.125,-.685))/vec2(.29,.269)+.5;
  float n=serial[int(clamp(index-first,0.,4.))];
  if(n>=1. && n<=40. && min(uv.x,uv.y)>0. && max(uv.x,uv.y)<1.){
    vec2 cell=vec2(mod(n-1.,8.),floor((n-1.)/8.));
    uv.y=1.-uv.y;
    float mark=texture2D(stencil,(cell+uv)/vec2(8.,5.)).a;
    concrete=mix(concrete,vec3(.91,.91,.86),mark*scratch*(.46+.38*lit));
  }
  float rail=exp(-40.*abs(z-.56))*line(x-.24,.13,.09);
  float led=line(edge-.091,.004,aa)*line(z+.54,.188,aa);
  vec3 lamp=mix(vec3(.2,.55,.8),vec3(.9,1.,.12),lit);
  concrete+=lamp*(rail*.45+led*.88+exp(-44.*abs(edge-.092))*line(z+.54,.19,.10)*.09);
  concrete*=1.-line(z-.653,.073,.064)*line(x-.225,.20,.052)*.63;
  gl_FragColor=vec4(concrete,alpha*.975*shelf);
}`
const CURB_V = `
attribute vec3 ink;
varying vec3 paint;
uniform float centre,pitch,shelf;
void main(){
  vec4 world=modelMatrix*vec4(position,1.);
  float bay=floor(world.x/pitch+.5);
  float lit=1.-smoothstep(.11,.98,abs(bay-centre/pitch));
  paint=ink.r>1.?mix(vec3(.42,.73,.95),vec3(.93,1.,.16),lit):ink;
  world.y*=shelf;
  gl_Position=projectionMatrix*viewMatrix*world;
}`

function digits(host) {
  const canvas = host.ui.ownerDocument.createElement('canvas')
  canvas.width = 768
  canvas.height = 480
  const c = canvas.getContext('2d')
  c.font = 'italic 900 68px sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = '#fff'
  for (let i = 0; i < 40; i++)
    c.fillText(String(i + 1).padStart(2, '0'), (i % 8) * 96 + 47, Math.floor(i / 8) * 96 + 53, 82)
  const map = new host.paint3d.Canvas(canvas)
  map.flipY = false
  map.anisotropy = 4
  return map
}

function stops(T, pitch) {
  const pos = [],
    paint = []
  function quad(a, b, c, d, ink) {
    for (const p of [a, b, c, a, c, d]) {
      pos.push(...p)
      paint.push(...ink)
    }
  }
  for (let slot = -2; slot <= 2; slot++)
    for (const side of [-1, 1]) {
      const x = slot * pitch + side * 0.239
      const face = (l, r, y, h, z, w, ink) =>
        quad([x + l, y, z], [x + r, y, z], [x + r, h, w], [x + l, h, w], ink)
      face(-0.172, 0.172, 0, 0.016, 0.568, 0.572, [0.066, 0.072, 0.079])
      face(-0.167, 0.167, 0.016, 0.061, 0.572, 0.613, [0.13, 0.155, 0.178])
      face(-0.167, 0.167, 0.061, 0.061, 0.613, 0.696, [0.3, 0.325, 0.343])
      face(-0.167, 0.167, 0.061, 0, 0.696, 0.733, [0.09, 0.114, 0.14])
      for (const sign of [-1, 1]) {
        const u = x + sign * 0.167
        quad(
          [u, 0, 0.569],
          [u, 0.061, 0.613],
          [u, 0.061, 0.696],
          [u, 0, 0.733],
          [0.105, 0.111, 0.116],
        )
        const edge = sign * 0.139
        face(edge - 0.013, edge + 0.013, 0.018, 0.062, 0.571, 0.611, [0.72, 0.5, 0.12])
        face(edge - 0.013, edge + 0.013, 0.062, 0.062, 0.611, 0.695, [0.9, 0.706, 0.26])
      }
      face(-0.099, 0.099, 0.032, 0.046, 0.583, 0.596, [2, 2, 2])
    }
  const geo = new T.Geometry()
  geo.setAttribute('position', new T.Attribute(new Float32Array(pos), 3))
  geo.setAttribute('ink', new T.Attribute(new Float32Array(paint), 3))
  return geo
}

export function apron(host, scene, sun, pitch) {
  const { T } = host
  const shadow = scene.getObjectByName('Workshop shadows')
  const mirror = scene.getObjectByName('Workshop floor reflection')
  const from = sun.position.x,
    to = sun.target.position.x
  let surface, curbs, uniforms
  function build() {
    uniforms = {
      pitch: { value: pitch },
      centre: { value: 0 },
      serial: { value: new Float32Array(5) },
      first: { value: 0 },
      stencil: { value: digits(host) },
      shelf: { value: 0 },
    }
    surface = new T.Mesh(
      new T.Plane(6.1, 4.2),
      new T.Shader({
        vertexShader: VERTEX,
        fragmentShader: SURFACE,
        uniforms,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    )
    surface.name = 'Bay paint'
    surface.rotation.x = -Math.PI * 0.5
    surface.position.y = -0.001
    surface.renderOrder = -7
    curbs = new T.Mesh(
      stops(T, pitch),
      new T.Shader({
        vertexShader: CURB_V,
        fragmentShader: 'varying vec3 paint;void main(){gl_FragColor=vec4(paint,1.);}',
        uniforms,
        side: 2,
        toneMapped: false,
      }),
    )
    curbs.name = 'Charging stops'
    scene.add(surface, curbs)
  }
  function aim(x) {
    sun.position.x = from + x
    sun.target.position.x = to + x
    if (shadow) shadow.position.x = x
    if (mirror) mirror.position.x = x
  }
  return {
    show(x, amount, visible, position) {
      aim(x)
      if (amount && !surface) build()
      if (!surface) return
      surface.visible = curbs.visible = amount > 0
      surface.position.x = x
      curbs.position.x = -pitch * Math.round(position)
      uniforms.centre.value = x
      uniforms.shelf.value = amount
      const first = Math.round(position) - 2
      uniforms.first.value = first
      uniforms.serial.value.fill(0)
      for (const spot of visible) uniforms.serial.value[spot.bay - first] = spot.index + 1
    },
    dispose() {
      aim(0)
      if (!surface) return
      for (const mesh of [surface, curbs]) {
        mesh.removeFromParent()
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      uniforms.stencil.value.dispose()
      uniforms.stencil.value.image.width = uniforms.stencil.value.image.height = 0
    },
  }
}
