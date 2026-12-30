import * as R from '../../packages/engine/render/index.mjs'
import { rng, clamp, tau } from '../paint.mjs'
import { Boxes, dispose } from './boxes.mjs'
import { roadStage } from './road-scene.mjs'
import { voxelWorld } from '../../src/index.mjs'

export const colors = [
  '000000',
  '98bf53',
  'a26b4a',
  '545d74',
  '8e5337',
  '177759',
  'ec752a',
  'd97c39',
  '44c8d1',
  'd79951',
  'ac9674',
  'c0682f',
  '774630',
  '355364',
  'ffbd47',
  'be4123',
  'fff0c8',
  'e9c47e',
  'f7aaa0',
  'a9804c',
  '539a45',
  'afcf64',
  '296995',
  'ebeee3',
  'ffa93e',
  '64453b',
].map(c => '#' + c)
const c = h => new R.RGB(h)
const voxelShader = `
  float random3(vec3 p){
    p=fract(p*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  vec3 voxelPaint(vec3 pos,vec3 norm,int id){
    vec3 loc=pos-norm*.002;
    vec3 tile=floor(loc);
    vec3 f=fract(loc);
    vec2 uv=abs(norm.x)>.5?f.zy:abs(norm.y)>.5?f.xz:f.xy;
    vec2 grid=floor(uv*8.);
    float n=random3(tile);
    float d=random3(tile+vec3(grid,1.)*.37);
    vec3 base=palette[id];
    if(id==1 && norm.y<.5) {
      if(f.y<.70-.22*random3(tile+vec3(grid.x)))base=palette[2];
      else base*=.79;
    }
    if(id==3 || id==2 || id==23){
      if(d>.88&&n>.66)base*=.74;
    }
    if(id==7){
      vec2 q=floor(uv*6.);
      float vein=random3(tile+vec3(q*.61,.18));
      base=vein>.58?mix(palette[7],vec3(1.,.51,.092),step(.8,vein)):palette[3]*.71;
    }
    if(id==8)base+=vec3(.18,.50,.45)*step(.69,d);
    if(id==4 || id==25) {
      if(abs(norm.y)>.5)base*=.76+.43*step(.5,fract(length(grid-3.5)*.51));
      else base*=.68+.54*random3(tile+vec3(grid.x,1.,1.));
    }
    if(id==9){
      float board=floor(uv.y*3.);
      base*=.84+.27*random3(tile+vec3(board));
      if(fract(uv.y*3.)<.052 || uv.x<.025)base*=.48;
      if((uv.x<.10||uv.x>.9)&&abs(fract(uv.y*3.)-.5)<.087)base=palette[3]*.43;
    }
    if(id==10||id==17||id==19){
      float edge=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
      if(edge<.029)base*=.61;
      if(id==19 && edge<.075)base=palette[14];
    }
    if(id==11){
      vec2 t=abs(uv-.5);
      base*=.58;
      if(min(t.x,t.y)<.22)base=palette[7];
      if(min(t.x,t.y)<.047)base=vec3(1.,.51,.09);
      if(max(t.x,t.y)<.26)base=palette[12];
      if(max(t.x,t.y)<.16)base=palette[7];
    }
    if(id==15||id==22){
      base*=mix(.67,1.,step(.09,fract(uv.x*2.)));
      base*=mix(.54,1.,step(.09,fract(uv.y*2.)));
    }
    if(id==20||id==5||id==6){
      base*=.66+.48*d+.19*n;
      if(norm.y>.5)base*=1.22;
    }
    float grain=(d-.5)*.10;
    return base*(.86+.25*n+grain);
  }`
// Glowing cracks for the Falling isles. A column map names the piece and the
// island. Edges between two pieces of a hot island burn along the blocks.
const cracks = `
  uniform sampler2D seams;
  uniform float heat[28];
  uniform float molten;
  uniform float pulse;
  float seamAt(ivec2 cell, ivec2 way, vec4 me, float side) {
    vec4 other = texelFetch(seams, clamp(cell + way, ivec2(0), ivec2(159)), 0);
    return other.g > 0. && (other.r != me.r || other.g != me.g) ? side : 0.;
  }
  vec3 lava(vec3 point, vec3 face, inout vec3 base) {
    vec3 at = point - face * .02;
    ivec2 cell = clamp(ivec2(floor(at.xz)), ivec2(0), ivec2(159));
    vec4 me = texelFetch(seams, cell, 0);
    float fire = heat[int(me.g * 255. + .5)];
    if (fire <= 0.) return vec3(0.);
    vec2 f = fract(at.xz);
    float edge = 0.;
    if (abs(face.x) < .5) {
      edge = max(edge, seamAt(cell, ivec2(1, 0), me, f.x));
      edge = max(edge, seamAt(cell, ivec2(-1, 0), me, 1. - f.x));
    }
    if (abs(face.z) < .5) {
      edge = max(edge, seamAt(cell, ivec2(0, 1), me, f.y));
      edge = max(edge, seamAt(cell, ivec2(0, -1), me, 1. - f.y));
    }
    float grow = min(1., fire);
    float burn = smoothstep(1. - .5 * grow, 1., edge);
    float flick = .8 + .2 * sin(pulse * 8. + at.x * 1.7 + at.y * 2.3 + at.z);
    base *= 1. - .3 * grow;
    float deep = smoothstep(.5, -14., at.y - 34.) * step(abs(face.y), .5);
    return vec3(1., .3, .045) * (burn * 2.6 + .05 + .16 * deep) * grow * flick;
  }`
function voxelMat(shared, loose = false) {
  // Feed the greedy mesh with one material ID and an occlusion value per
  // corner. Keep diffuse light, fog and shadow code shared with the engine.
  const palette = new Float32Array(
    colors.flatMap(hex => {
      const { r, g, b } = c(hex)
      return [r, g, b]
    }),
  )
  return new R.Diffuse({
    uniforms: { palette: { value: palette }, ...shared },
    patch(shader) {
      shader.vertex = shader.vertex.replace(
        'void main(){',
        `
        in float blockId;
        in float ao;
        ${loose ? 'in vec3 home; in vec3 face; out vec3 rockPoint; flat out vec3 rockFace;' : ''}
        out float obstruction;
        flat out int blockMaterial;
        void main(){
        ${loose ? 'rockPoint = home; rockFace = face;' : ''}
        obstruction = ao;
        blockMaterial = int(blockId + .5);`,
      )
      shader.fragment = shader.fragment
        .replace(
          'in vec3 surfaceNormal;',
          `
        in vec3 surfaceNormal;
        in float obstruction;
        flat in int blockMaterial;
        uniform vec3 palette[26];
        ${loose ? 'in vec3 rockPoint; flat in vec3 rockFace;' : ''}
        ${voxelShader}
        ${cracks}`,
        )
        .replace(
          '// surface',
          `
        albedo = obstruction * voxelPaint(${loose ? 'rockPoint, rockFace' : 'worldPoint, baseNormal'}, blockMaterial);
        ${
          loose
            ? `float vein = random3(floor(vec3(rockPoint.x * .5 + rockPoint.z * .5, rockPoint.y * 2., 3.)));
        emission += vec3(1., .3, .05) * step(.9, vein) * (1. - abs(rockFace.y)) * smoothstep(-26., 34., worldPoint.y) * .55;
        albedo *= .88;`
            : 'if (molten > 0.) emission += lava(worldPoint, baseNormal, albedo);'
        }
        if (blockMaterial == 24 || blockMaterial == 14) emission += vec3(1.,.39,.065);
        if (blockMaterial == 8) emission += vec3(.013,.18,.13);`,
        )
    },
  })
}
function geometry(world, chunk, packed) {
  const [bx, by, bz] = world.origin(chunk),
    n = packed.length / 2
  const ao = new Float32Array(4 * n),
    p = new Float32Array(12 * n),
    norm = new Float32Array(n * 12),
    id = new Uint8Array(4 * n),
    index = new Uint32Array(6 * n)
  for (let f = 0; f < n; f++) {
    const bits = packed[f * 2],
      dims = packed[f * 2 + 1]
    const x = bx + (bits & 63),
      y = by + ((bits >>> 6) & 63),
      z = bz + ((bits >>> 12) & 63),
      dir = (bits >>> 18) & 7
    const axis = dir >>> 1,
      s = dir & 1 ? -1 : 1,
      dx = dims & 255,
      dy = dims >>> 8
    const du = axis === 0 ? 2 : 0,
      dv = axis === 1 ? 2 : 1,
      cell = [0, 0, 0]
    for (let i = 0; i < 4; i++) {
      const o = f * 12 + i * 3,
        u = i === 1 || i === 2 ? dx : 0,
        v = i >= 2 ? dy : 0
      p[o] = x + (axis === 0 ? 0 : u)
      p[o + 1] = y + (axis === 1 ? 0 : v)
      p[o + 2] = z + (axis === 0 ? u : axis === 1 ? v : 0)
      norm[o + axis] = s
      id[4 * f + i] = bits >>> 21
      const u1 = u ? 1 : -1,
        v1 = v ? 1 : -1
      cell[0] = p[o]
      cell[1] = p[o + 1]
      cell[2] = p[o + 2]
      if (s < 0) cell[axis]--
      if (u) cell[du]--
      if (v) cell[dv]--
      cell[du] += u1
      const left = world.get(cell[0], cell[1], cell[2]) ? 1 : 0
      cell[dv] += v1
      const corner = world.get(cell[0], cell[1], cell[2]) ? 1 : 0
      cell[du] -= u1
      const right = world.get(cell[0], cell[1], cell[2]) ? 1 : 0
      ao[4 * f + i] = left && right ? 0.34 : 1 - 0.23 * (left + right) - 0.16 * corner
    }
    const k = 4 * f
    if ((axis === 2) === (s === 1)) index.set([k, k + 1, k + 2, k, k + 2, k + 3], 6 * f)
    else index.set([k, k + 2, k + 1, k, k + 3, k + 2], 6 * f)
  }
  const geo = new R.Geometry()
  geo.setAttribute('position', new R.Attribute(p, 3))
  geo.setAttribute('normal', new R.Attribute(norm, 3))
  geo.setAttribute('blockId', new R.Attribute(id, 1))
  geo.setAttribute('ao', new R.Attribute(ao, 1))
  geo.setIndex(new R.Attribute(index, 1))
  geo.computeBoundingSphere()
  return geo
}
function atmosphere(scene) {
  const u = {
    light: { value: 1 },
    sun: { value: new R.Vec3() },
    mist: { value: new R.RGB() },
    time: { value: 0 },
  }
  const sky = new R.Mesh(
    R.sphere(640, 36, 24),
    new R.Program({
      side: 'back',
      depthWrite: false,
      uniforms: u,
      vertexShader: `varying vec3 ray;void main(){ray=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);gl_Position=p.xyww;}`,
      fragmentShader: `varying vec3 ray;uniform float light,time;uniform vec3 sun,mist;
      float hash(vec2 p) { return fract(sin(dot(mod(p,200.),vec2(13.71,77.912)))*4551.8); }
      void main(){
        vec3 d=normalize(ray);
        float h=clamp(d.y,0.,1.);
        vec3 blue=mix(vec3(.015,.026,.13),vec3(.069,.475,.78),light);
        vec3 col=mix(mist,blue,smoothstep(-.16,.65,h));
        vec3 shine=vec3(1.,.74,.35)*exp(-length(sun-d)*5.)*light;
        float dist=length(sun-d);
        col+=shine;
        if(dist<.066) col=vec3(1.,.976,.86);
        vec2 st=vec2(atan(d.x,-d.z),d.y)*140.;
        if(hash(floor(st))>.978 && length(fract(st)-.5)<.15)col+=vec3(1.,.93,.79)*(1.-light);
        gl_FragColor=vec4(col,1.);
      }`,
    }),
  )
  sky.renderOrder = -3000
  sky.frustumCulled = false
  scene.add(sky)
  const rand = rng(18932),
    clouds = new R.Group(),
    cl = new Boxes(),
    under = new Boxes(),
    far = new Boxes()
  for (let i = 0; i < 104; i++) {
    const a = rand() * tau,
      r = 106 + rand() * 133
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r
    const y = rand() < 0.52 ? rand() * 24 + 67 : rand() * 8 + 10
    for (let j = 0; j < 7; j++) {
      const s = 6 + rand() * 14
      cl.add(
        x + rand() * 31 - 15,
        y + rand() * 5,
        z + rand() * 8,
        s,
        2 + rand() * 6,
        3 + rand() * 8,
        '#fff9e8',
      )
    }
    const tx = 80 + (rand() - 0.5) * 340,
      tz = 80 + (rand() - 0.5) * 340
    for (let j = 0; j < 8; j++) {
      const v = rand() * 28 + 9
      under.add(
        tx + rand() * 29,
        rand() * 8,
        tz + rand() * 25,
        v,
        8 + rand() * 10,
        v * 0.85,
        rand() > 0.5 ? '#ddeaf0' : '#fff4dd',
      )
    }
    if (i % 3 === 0) {
      const dx = 80 + Math.cos(a) * (r + 23),
        dz = 80 + Math.sin(a) * (r + 23),
        fy = 19 + rand() * 31
      for (let j = 0; j < 9; j++) {
        const w = 2 + rand() * 7,
          yy = fy + rand() * 5
        far.add(
          dx + rand() * 13,
          yy - 5,
          dz + rand() * 12,
          w,
          6 + rand() * 8,
          w,
          rand() > 0.5 ? '#8a9e97' : '#7f909c',
        )
        far.add(
          dx + rand() * 10,
          yy + 1,
          dz + rand() * 10,
          w + 0.3,
          3,
          w,
          rand() > 0.5 ? '#98b571' : '#b0c484',
        )
      }
    }
  }
  scene.add(clouds)
  cl.mesh(clouds, true, false)
  const mist = under.mesh(scene, true, false)
  far.mesh(scene, true, false)
  const floor = new R.Mesh(R.plane(900, 900), new R.Diffuse({ color: 0xb8dbdf }))
  floor.rotation.x = -Math.PI / 2
  floor.position.set(80, -1, 80)
  scene.add(floor)
  const skyFill = new R.Hemisphere(0xfff8e6, 0xc0c8e9, 1.78)
  const sun = new R.Sun(0xffe6c6, 2.38)
  const shadow = sun.shadow
  sun.castShadow = true
  shadow.mapSize.set(2048, 2048)
  Object.assign(shadow.camera, { left: -48, right: 48, bottom: -48, top: 48, near: 1, far: 240 })
  shadow.normalBias = 0.026
  shadow.bias = -0.00015
  shadow.radius = 2
  scene.add(skyFill, sun, sun.target)
  const fog = (scene.fog = new R.FogExp2(0xf4dfb2, 0.0097))
  const night = c('#304669'),
    day = c('#a5d9ec'),
    gold = c('#ffb776')
  let last = -1,
    tx = -200,
    tz = -200
  // The Falling isles move the cloud floor and light the sky for a moment.
  const mood = {
    flash: 0,
    moon: 0,
    haze: 0,
    sea(y) {
      mist.position.y = y
      floor.position.y = y - 1
    },
  }
  function tick(time, cycle, px, pz, force, renderer, shadows) {
    renderer.shadowMap.enabled = shadows !== 'off'
    const edgeSize = shadows === 'full' ? 2048 : 1024
    if (shadow.mapSize.x !== edgeSize) {
      shadow.mapSize.set(edgeSize, edgeSize)
      renderer.shadowMap.needsUpdate = true
    }
    clouds.position.set(80 + Math.sin(time * 0.023) * 12, 0, 80 + Math.sin(time * 0.017) * 9)
    const a = cycle * tau,
      elev = Math.sin(a),
      light = clamp((elev + 0.18) * 1.6)
    const edge = clamp(1 - Math.abs(elev) * 2.12)
    fog.color
      .copy(night)
      .lerp(day, light)
      .lerp(gold, edge * light * 0.71)
    u.mist.value.copy(fog.color).convertLinearToSRGB()
    u.light.value = light
    u.time.value = time
    u.sun.value.set(-Math.cos(a), elev, -0.64).normalize()
    skyFill.intensity = 0.35 + light * 0.82
    skyFill.color.set('#96b3ee').lerp(c('#fff8e6'), light)
    sun.intensity = 2.94 * light + 0.08
    sun.color.set('#ffeccd').lerp(c('#ffab63'), edge)
    if (force || Math.abs(cycle - last) > 0.002 || Math.abs(px - tx) + Math.abs(pz - tz) > 15) {
      tx = Math.round(px)
      tz = Math.round(pz)
      sun.target.position.set(tx, 34, tz)
      sun.position.set(tx - 75 * Math.cos(a), 34 + Math.max(23, elev * 102), tz + 50)
      renderer.shadowMap.needsUpdate = true
      last = cycle
    }
    if (mood.haze || mood.moon || mood.flash) {
      fog.color.lerp(c('#ff7a3d'), mood.haze * 0.34)
      u.mist.value.copy(fog.color).convertLinearToSRGB()
      skyFill.intensity += mood.moon * 0.95 + mood.flash * 2.6
      sun.intensity += mood.moon * 0.55
    }
    return light
  }
  tick.mood = mood
  return tick
}

function turbine(group, x, y, z, parts) {
  const pole = new Boxes()
  for (let j = 0; j < 7; j++) {
    const w = 1.6 - j * 0.13
    pole.add(x, y + j + 0.45, z, w, 1, w, j === 1 || j === 6 ? '#704433' : '#f1d8a2')
    if (j === 0 || j === 5) pole.add(x, y + j + 0.88, z, w + 0.14, 0.22, w + 0.14, '#5e3b2b')
  }
  pole.add(x, y + 5.88, z + 0.79, 0.57, 0.53, 1.21, '#874524')
  pole.mesh(group)
  const wheel = new R.Group()
  wheel.position.set(x, y + 5.88, z + 1.26)
  group.add(wheel)
  const blade = new Boxes()
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2
    const piece = (a, b, w, h, col, d = 0) =>
      blade.add(
        a * Math.cos(angle) - b * Math.sin(angle),
        a * Math.sin(angle) + b * Math.cos(angle),
        d,
        w,
        h,
        0.12,
        col,
        angle,
      )
    piece(0, 2.53, 0.14, 5.15, '#75361b')
    for (let j = 0; j < 7; j++) {
      const r = 1.3 + j * 0.53,
        b = 0.47 + j * 0.068
      piece(b * 0.46, r, b, 0.54, j === 5 ? '#d35527' : '#fff0c1', 0.084)
      piece(b * 0.48, r - 0.245, b + 0.05, 0.052, '#bd8848', 0.15)
    }
  }
  blade.add(0, 0, 0.24, 0.79, 0.79, 0.48, '#cf7527').add(0, 0, 0.56, 0.47, 0.47, 0.23, '#fff5cd')
  blade.mesh(wheel, true, false)
  parts.push(wheel)
}
function props(scene, app, w) {
  const { a, e } = app,
    group = new R.Group(),
    wheels = [],
    stones = [],
    beams = [],
    details = new Boxes(),
    lamp = new Boxes()
  scene.add(group)
  const mounts = []
  for (let i = 0; i < e.machines.value; i++) {
    const x = a['machine.x'][i] + 0.5,
      y = a['machine.y'][i] + 1,
      z = a['machine.z'][i] + 0.5,
      id = a['machine.kind'][i]
    const active = a.energized[a['machine.cell'][i]] === 1
    if (id === 12) {
      if (mounts.length < 40) turbine(group, x, y, z, active ? wheels : [])
      mounts.push(i)
    } else if (id === 13) {
      for (const s of [-1, 1]) {
        details
          .add(x + s * 0.88, y + 1.56, z, 0.44, 3.55, 0.65, '#304945')
          .add(x + s * 0.88, y + 3.24, z, 0.63, 0.36, 0.78, '#ce8435')
          .add(x + s * 0.7, y + 3.57, z, 0.52, 0.33, 0.62, '#f8d589')
          .add(x + s * 0.5, y + 3.88, z, 0.54, 0.32, 0.49, '#ab612c')
      }
      for (let k = 0; k < 3; k++)
        details.add(
          x,
          y + k * 0.24,
          z,
          2.9 - 0.58 * k,
          0.28,
          2.6 - 0.61 * k,
          k === 1 ? '#dcab5d' : '#5f5851',
        )
      const gem = new R.Mesh(
        R.octahedron(0.71),
        new R.Standard({
          color: active ? 0x9ffff2 : 0xb5b3a5,
          flatShading: true,
          emissive: active ? 0x1cf0bd : 0x352411,
        }),
      )
      gem.position.set(x, y + 2, z)
      gem.scale.y = 1.61
      group.add(gem)
      stones.push(gem)
      if (active) {
        const beam = new R.Mesh(
          R.cylinder(0.66, 0.27, 60, 8),
          new R.Flat({
            color: 0x66ffdf,
            transparent: true,
            opacity: 0.3,
            depthWrite: false,
            blending: 'add',
          }),
        )
        beam.position.set(x, y + 32, z)
        group.add(beam)
        beams.push(beam)
        const light = new R.PointLight(0x50ffc1, 12, 6)
        light.position.set(x, y + 1.5, z)
        group.add(light)
      }
    } else if (id === 11 && active) {
      lamp
        .add(x, y + 0.018, z, 0.94, 0.045, 0.089, '#98fff2')
        .add(x, y + 0.026, z, 0.13, 0.04, 0.96, '#98fff2')
    } else if (id === 14) {
      details
        .add(x, y + 0.6, z, 0.11, 1.45, 0.11, '#664328')
        .add(x, y + 1.71, z, 0.63, 0.17, 0.63, '#523c21')
      lamp.add(x, y + 1.32, z, 0.44, 0.6, 0.44, active ? '#7bfff3' : '#ffb541')
    }
  }
  if (details.objects.length) details.mesh(group)
  if (lamp.objects.length) lamp.mesh(group, false, false)
  return {
    dispose: () => {
      dispose(group)
      scene.remove(group)
    },
    tick(t) {
      wheels.forEach(m => (m.rotation.z = 0.47 - t * 0.58))
      stones.forEach((m, i) => {
        m.rotation.y = t * 1.4
        m.position.y = 38 + 0.21 * Math.sin(t * 1.45 + i)
      })
      beams.forEach((m, i) => (m.material.opacity = 0.29 + 0.13 * Math.cos(t * 2 + i)))
    },
  }
}
function nature(scene, world) {
  const rand = rng(7512),
    flowers = new Boxes(),
    grass = new Boxes()
  for (let x = 8; x < 152; x++)
    for (let z = 8; z < 152; z++) {
      const y = world.top(x, z)
      if (y < 1 || world.get(x, y, z) !== 1 || rand() < 0.5) continue
      for (let j = 0; j < 2; j++) {
        const w = 0.05 + rand() * 0.1
        const h = 0.12 + rand() * 0.28
        grass.add(
          x + rand(),
          y + 1 + h / 2,
          z + rand(),
          w,
          h,
          w,
          rand() > 0.5 ? '#acc837' : '#83aa35',
          rand() - 0.5,
        )
      }
      if (rand() < 0.18) {
        flowers.add(x + 0.55, y + 1.23, z + 0.52, 0.075, 0.46, 0.075, '#538731')
        flowers.add(
          x + 0.55,
          y + 1.5,
          z + 0.52,
          0.22,
          0.21,
          0.23,
          rand() > 0.5 ? '#fff5a8' : '#fa5c35',
        )
      }
    }
  const group = new R.Group()
  scene.add(group)
  flowers.mesh(group, true, false)
  grass.mesh(group, true, false)
  return () => {
    dispose(group)
    scene.remove(group)
  }
}
export function airship() {
  const group = new R.Group(),
    hull = new Boxes()
  const color = '#df6a36'
  for (let j = 0; j < 11; j++) {
    const r = Math.sqrt(1 - ((j - 5) / 6) ** 2)
    hull.add(0, 0, j - 5, 6.6 * r, 3.2 * r, 1.05, j % 4 === 0 ? color : '#fce7ac')
    hull.add(0, 0, j - 5, 4.7 * r, 5.3 * r, 1.07, j % 4 === 0 ? color : '#faeece')
  }
  hull.add(0, -3.6, 0.41, 2.7, 0.68, 5.2, '#754027').add(0, 0, 5.3, 9, 0.23, 1.71, '#b33e1e')
  for (const s of [-1, 1]) hull.add(s * 1.1, -2.62, 0.45, 0.15, 2.8, 0.14, '#422a1b')
  hull.mesh(group, true, false)
  return group
}
function kite(scene, dx, dz, size, phase) {
  const group = airship()
  scene.add(group)
  group.scale.setScalar(size)
  return t => {
    const a = t * 0.042 + phase
    group.position.set(
      80 + dx * Math.sin(a),
      51 + Math.sin(a * 4) * 2 + phase,
      80 + dz * Math.cos(a),
    )
    group.rotation.y = Math.PI / 2 + a
  }
}
function hand(camera) {
  const group = new R.Group(),
    tool = new Boxes()
  tool
    .add(0, -0.105, 0, 0.062, 0.66, 0.054, '#8e5531')
    .add(0, 0.204, 0, 0.085, 0.078, 0.084, '#d39054')
    .add(0, 0.242, 0, 0.37, 0.09, 0.099, '#516271')
    .add(-0.18, 0.214, 0, 0.09, 0.074, 0.095, '#d89238')
    .add(-0.244, 0.165, 0, 0.062, 0.075, 0.073, '#fee2a1')
    .add(0.184, 0.198, 0, 0.07, 0.092, 0.093, '#f7c275')
    .add(0, -0.224, 0, 0.123, 0.19, 0.116, '#344e42')
    .add(0, -0.12, 0, 0.11, 0.034, 0.116, '#dfa24d')
  const m = tool.mesh(group, true, false)
  m.material.depthTest = false
  m.material.depthWrite = false
  m.renderOrder = 200
  group.scale.setScalar(0.54)
  camera.add(group)
  return group
}

export function buildScene(app) {
  const { c: canvas, vm, e } = app
  const world = voxelWorld(vm, 'Land')
  const renderer = new R.Renderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  })
  const display = new R.DisplayQuality({
    gl: renderer.getContext(),
    maxPixels: 6000000,
    maxSide: 4096,
  })
  function fit(limit = 6000000) {
    display.maxPixels = limit
    if (display.resize(app.px, app.py, devicePixelRatio))
      renderer.setSize(display.width, display.height, false)
  }
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false
  const scene = new R.Scene(),
    camera = new R.Perspective(65, 1, 0.045, 700)
  scene.add(camera)
  const tool = hand(camera)
  tool.scale.setScalar(app.phone ? 0.19 : 0.36)
  const block = new R.Mesh(
    R.box(0.115, 0.115, 0.115),
    new R.Diffuse({ depthTest: false, depthWrite: false }),
  )
  block.renderOrder = 199
  camera.add(block)
  const roads = roadStage(scene, camera, app)
  roads.hide()
  const weather = atmosphere(scene)
  const ships = [
    kite(scene, 56, 48, 0.71, 2.45),
    kite(scene, 78, 61, 0.64, 4.0),
    kite(scene, 42, 39, 0.32, 1.5),
  ]
  const shared = {
    seams: { value: new R.Texture(new Uint8Array(160 * 160 * 4), 160, 160) },
    heat: { value: new Float32Array(28) },
    molten: { value: 0 },
    pulse: { value: 0 },
  }
  shared.seams.value.minFilter = shared.seams.value.magFilter = 'nearest'
  const mat = voxelMat(shared),
    meshes = new Map()
  const outline = new R.LineSegments(
    R.edges(R.box(1.013, 1.013, 1.013)),
    new R.LinePaint({ color: 0xfff5aa, depthTest: true }),
  )
  scene.add(outline)
  let revision = -1,
    machines,
    flowers,
    flowerTime = -1,
    initial = true,
    wild = true,
    quads = 0
  function redraw(force = false) {
    const pending = world.dirtyChunks()
    for (const id of pending) {
      const data = world.mesh(id),
        old = meshes.get(id)
      if (old) {
        quads -= old.geometry.index.count / 6
        scene.remove(old)
        old.geometry.dispose()
        meshes.delete(id)
      }
      if (!data.length) continue
      const mesh = new R.Mesh(geometry(world, id, data), mat)
      mesh.castShadow = mesh.receiveShadow = true
      scene.add(mesh)
      meshes.set(id, mesh)
      quads += data.length / 2
    }
    if (force || revision !== e.revision.value) {
      revision = e.revision.value
      machines?.dispose()
      machines = props(scene, app, world)
      if (pending.length && wild) flowerTime = app.time + 0.15
    }
    if (wild && (force || initial)) {
      flowers?.()
      flowers = nature(scene, world)
      initial = false
      flowerTime = -1
    }
    if (pending.length) renderer.shadowMap.needsUpdate = true
    return pending.length
  }
  function draw(t, mode, equipped = 0, first = false, channel) {
    fit()
    if (revision !== e.revision.value) redraw()
    if (flowerTime > 0 && t >= flowerTime) {
      flowers?.()
      flowers = nature(scene, world)
      flowerTime = -1
    }
    const x = e.px.value,
      y = e.py.value,
      z = e.pz.value,
      s = e.stride.value
    const play = mode === 'live'
    const voyage = mode === 'voyage'
    tool.visible = play && !first && !app.phone && !e.sail.value && e.mining.value > 0
    block.visible = play && !first && !app.phone && !e.sail.value && !tool.visible
    outline.visible = play && e.aim() !== 0
    if (outline.visible) {
      outline.position.set(
        e.Land_hitX.value + 0.5,
        e.Land_hitY.value + 0.5,
        e.Land_hitZ.value + 0.5,
      )
      outline.material.color.set(e.mining.value > 0 ? '#ff814a' : '#fff2a1')
    }
    if (!voyage) roads.hide()
    let focus
    if (voyage) {
      focus = (channel ?? roads).draw(t)
    } else if (mode === 'title') {
      const theta = 0.22 + 0.14 * Math.sin(t * 0.092)
      const r = app.phone ? 40 : 32
      camera.position.set(
        80 + Math.sin(theta) * r,
        47 + Math.cos(t * 0.26) * 1.1,
        74 + Math.cos(theta) * r,
      )
      camera.lookAt(app.phone ? 80 : 68, app.phone ? 41 : 38, app.phone ? 78 : 76)
      camera.fov = app.phone ? 61 : 49
    } else if (first) {
      const offset = app.phone ? 21 : 13
      camera.position.set(80.5, app.phone ? 43 : 40, 76.5 + offset)
      camera.lookAt(80.5, 35.15, 76.5)
      camera.fov = app.phone ? 70 : 60
    } else {
      const walk = Math.min(1, Math.hypot(e.vx.value, e.vz.value) / 4) * +e.onGround.value
      camera.position.set(x, y + 1.57 + Math.sin(s * 3.1) * 0.045 * walk, z)
      camera.rotation.order = 'YXZ'
      camera.rotation.set(e.pitch.value, -e.yaw.value, 0)
      camera.fov = e.sail.value ? 78 : 70
      const strike = e.mining.value > 0 ? Math.abs(Math.sin(t * 12)) : 0
      tool.position.set(
        0.39 * Math.min(1, camera.aspect) + walk * 0.016 * Math.cos(s * 1.55),
        -0.29 + 0.02 * Math.sin(t * 2) + strike * 0.059,
        -0.59 - strike * 0.055,
      )
      tool.rotation.set(0.08 - strike * 0.92, -0.34, 0.285 + strike * 0.88)
      if (block.visible) {
        block.material.color.set(colors[equipped])
        block.position.set(
          0.35 * Math.min(1, camera.aspect) + walk * 0.012 * Math.cos(s * 1.55),
          -0.257 + 0.01 * Math.sin(t * 2),
          -0.55,
        )
        block.rotation.set(-0.25, 0.67, 0.14)
      }
    }
    camera.updateProjectionMatrix()
    weather(t, e.daylight.value, focus?.x ?? x, focus?.z ?? z, false, renderer, display.shadows)
    machines?.tick(t)
    ships.forEach(animate => animate(t))
    renderer.render(scene, camera)
  }
  return {
    world,
    renderer,
    display,
    fit,
    scene,
    camera,
    redraw,
    draw,
    roads,
    shared,
    looseStone: () => voxelMat(shared, true),
    mood: weather.mood,
    // The Falling isles plant their own grass, one bed for each island.
    meadow(on) {
      wild = on
      flowers?.()
      flowers = null
      flowerTime = -1
    },
    get quads() {
      return quads
    },
    resize() {
      camera.aspect = app.px / app.py
      camera.updateProjectionMatrix()
      fit()
    },
    dispose() {
      display.dispose()
      renderer.dispose()
    },
  }
}
