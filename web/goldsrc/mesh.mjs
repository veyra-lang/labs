// The whole visible port is one indexed draw. An array texture gives each
// repeated tile isolated mip levels. Lighting is one compact monochrome sheet.
import { polygons } from './import.mjs'
import code, { offset } from './gen/atlas.mjs'

let paint
export function palette() {
  if (paint) return paint
  const bytes = Uint8Array.from(atob(code), c => c.charCodeAt(0))
  const { exports: e } = new WebAssembly.Instance(new WebAssembly.Module(bytes), { math: Math })
  e.atlas()
  const source = new Uint8Array(e.memory.buffer, offset, 64 * 64 * 56 * 4)
  paint = new Uint8Array(64 * 64 * 52 * 4)
  for (let t = 0; t < 52; t++) {
    for (let y = 0; y < 64; y++) {
      const at = ((t >> 3) * 64 + y) * 2048 + (t & 7) * 256
      paint.set(source.subarray(at, at + 256), (t * 64 + y) * 256)
    }
  }
  return paint
}

function lighting(description, data) {
  // Sort by row height only while placing rectangles. Polygons keep their
  // original order, and all sample centres stay inside their own rectangle.
  const byHeight = [],
    n = description.length / 5
  const bases = new Uint32Array(n * 2)
  let k = 0
  for (let i = 0; i < n; i++) {
    const size = description[i * 5 + 3],
      w = size & 255,
      h = (size >>> 8) & 255
    byHeight.push({ i, k, w, h })
    k += w * h
  }
  if (k !== data.length) throw Error('Missing arena lighting.')
  byHeight.sort((a, b) => b.h - a.h)
  const width = 512
  let x = 0,
    y = 0,
    step = 0
  for (const box of byHeight) {
    if (x + box.w > width) {
      y += step
      step = 0
      x = 0
    }
    bases[2 * box.i] = x
    bases[2 * box.i + 1] = y
    step = Math.max(step, box.h)
    x += box.w
  }
  const height = y + step
  const sheet = new Uint8Array(width * height * 4)
  for (const { i, k, w, h } of byHeight) {
    const start = bases[2 * i] + bases[2 * i + 1] * width
    for (let row = 0; row < h; row++)
      for (let col = 0; col < w; col++) {
        const v = data[k + row * w + col]
        const index = 4 * (start + row * width + col)
        sheet[index] = Math.round(((v & 31) * 255) / 31)
        sheet[index + 1] = v & 128 ? 255 : 0
        sheet[index + 2] = ((v >>> 5) & 3) * 85
        sheet[index + 3] = 255
      }
  }
  return { width, height, bases, sheet }
}

const vertexShader = `
attribute vec2 shadeAt;
attribute float tile;
varying vec3 surface;
varying vec3 world;
varying vec2 lamp;
varying float distanceToEye;
varying float sun;
void main(){
  surface=vec3(uv,tile);
  world=position;
  lamp=shadeAt;
  sun=dot(normal,normalize(vec3(-.42,.62,.80)));
  vec4 point=modelViewMatrix*vec4(position,1.);
  distanceToEye=length(point.xyz);
  gl_Position=projectionMatrix*point;
}`
const fragmentShader = `
precision highp sampler2DArray;
uniform sampler2DArray colours;
uniform sampler2D energy;
uniform float dusk;
varying vec3 surface;
varying vec3 world;
varying vec2 lamp;
varying float distanceToEye;
varying float sun;
void main(){
  vec4 tile=texture(colours,surface);
  if(tile.a<.43) discard;
  vec3 incoming=texture2D(energy,lamp).rgb;
  float day=incoming.r;
  float open=smoothstep(.33,.69,incoming.g);
  float face=smoothstep(-.13,.8,sun);
  float sunRay=open*(.58+.42*face);
  float contact=incoming.b*.32;
  float lum=clamp((day-.58)*1.15+.18*face,0.,.86);
  vec3 rgb=tile.rgb;
  float neon=0.;
  float id=floor(surface.z+.5);
  if(id>=12. && id<=14.){
    vec2 win=fract(surface.xy*2.);
    vec2 key=floor(surface.xy*2.);
    float pick=fract(sin(dot(key,vec2(12.79,31.37)))*4279.43);
    if(win.x>.225 && win.x<.78 && win.y>.26 && win.y<.775 && abs(win.x-.5)>.036 && abs(win.y-.47)>.038){
      vec3 glass=vec3(.16,.27,.39)+vec3(.14,.08,.17)*(1.-win.y);
      if(pick>.76){
        glass=mix(vec3(1.,.51,.21),vec3(1.,.85,.54),.65*step(.58,pick+win.y-.65));
        neon=.75;
      }else if(pick<.09){
        glass=vec3(.30,.75,.80);
        neon=.53;
      }
      rgb=mix(glass,rgb,.15);
    }
  }
  if(id==22.){
    float lane=abs(fract((world.x+.2)/9.)-.5);
    float mark=(1.-step(.016,lane))*(1.-step(.51,fract((world.z+1.)/3.)));
    float paint=step(.24,fract(world.z*13.+world.x*4.))*mark;
    rgb=mix(rgb,vec3(.96,.72,.44),paint*.72);
  }
  vec3 shade=vec3(.49,.54,.78)+lum*vec3(.60,.44,.32);
  shade+=sunRay*vec3(.66,.36,.15);
  vec3 c=rgb*shade*(1.-contact)+vec3(.029,.013,.067)*(1.-sunRay);
  c+=sunRay*vec3(.072,.027,.0);
  float litSign=max(neon,step(5.5,id)*step(id,7.5));
  if(id==27.||id==28.) litSign=max(litSign,.84);
  c=mix(c,rgb*1.11,litSign);
  float mist=smoothstep(12.,102.,distanceToEye);
  if(dusk>.5){
     vec3 shadow=vec3(.57,.61,.92)+lum*vec3(.69,.69,.65);
     vec3 coat=rgb*(shadow+sunRay*vec3(.49,.29,.26))*(1.-contact);
     coat+=vec3(.020,.012,.044);
     coat+=max(day-.55,0.)*vec3(.07,.12,.17);
     if(id==37.)litSign=.9;
     if(id==46.)litSign=1.;
     c=mix(coat,rgb*1.13,litSign);
  }
  c=mix(c,mix(vec3(.84,.59,.70),vec3(.60,.46,.74),dusk),mist*.84);
  gl_FragColor=vec4(c,1.);
}`

export function geometry(THREE, arena) {
  const { positions: p, transform: t, refs, description: d, material, light } = polygons(arena)
  const l = lighting(d, light),
    n = refs.length
  const positions = new Float32Array(3 * n)
  const uvs = new Float32Array(2 * n),
    shadeAt = new Float32Array(2 * n)
  const tile = new Uint8Array(n),
    triangles = new Uint16Array(3 * arena.triangles)
  let point = 0,
    indices = 0
  for (let i = 0; i < arena.faces; i++) {
    const a = d[5 * i],
      j = a * 10,
      w = (d[5 * i + 3] & 255) - 1,
      h = (d[5 * i + 3] >>> 8) - 1
    const sx = l.bases[2 * i] + 0.5,
      sy = l.bases[2 * i + 1] + 0.5
    const size = d[5 * i + 4],
      start = point
    for (let m = 0; m < size; m++, point++) {
      const k = 3 * refs[point]
      const x = p[k],
        y = -p[k + 2],
        z = p[k + 1]
      positions[3 * point] = x / arena.unit
      positions[3 * point + 1] = z / arena.unit
      positions[3 * point + 2] = -y / arena.unit
      const wall = arena.dusk && Math.abs(t[j + 6]) > 0.001
      const u = arena.dusk
        ? 16 * w * (Number(m === 1 || m === 2) ^ Number(wall))
        : x * t[j] + y * t[j + 1] + z * t[j + 2] + t[j + 3]
      const v = arena.dusk
        ? 16 * h * (Number(m >= 2) ^ Number(wall))
        : x * t[j + 4] + y * t[j + 5] + z * t[j + 6] + t[j + 7]
      uvs[point * 2] = u / t[j + 8]
      uvs[point * 2 + 1] = v / t[j + 9]
      shadeAt[point * 2] =
        (sx +
          (arena.dusk
            ? w * Number(m === 1 || m === 2)
            : Math.max(0, Math.min(w, u / 16 - d[5 * i + 1])))) /
        l.width
      shadeAt[point * 2 + 1] =
        (sy + (arena.dusk ? h * Number(m >= 2) : Math.max(0, Math.min(h, v / 16 - d[5 * i + 2])))) /
        l.height
      tile[point] = material[a]
      if (m > 1) {
        triangles[indices++] = start
        triangles[indices++] = point
        triangles[indices++] = point - 1
      }
    }
  }
  if (indices !== triangles.length || point !== n) throw Error('Arena face count mismatch.')
  const geo = new THREE.BufferGeometry()
  for (const [name, bytes, stride] of [
    ['position', positions, 3],
    ['uv', uvs, 2],
    ['tile', tile, 1],
    ['shadeAt', shadeAt, 2],
  ])
    geo.setAttribute(name, new THREE.BufferAttribute(bytes, stride))
  geo.setIndex(new THREE.BufferAttribute(triangles, 1))
  geo.computeVertexNormals()
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return { geo, l }
}

export async function createArenaMesh(THREE, arena) {
  const { geo, l } = geometry(THREE, arena)
  const paint = new THREE.DataArrayTexture(palette(), 64, 64, 52)
  paint.magFilter = THREE.NearestFilter
  paint.minFilter = THREE.NearestMipmapLinearFilter
  paint.wrapS = paint.wrapT = THREE.RepeatWrapping
  paint.generateMipmaps = true
  paint.needsUpdate = true
  const energy = new THREE.DataTexture(l.sheet, l.width, l.height, THREE.RGBAFormat)
  energy.magFilter = energy.minFilter = THREE.LinearFilter
  energy.needsUpdate = true
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      colours: { value: paint },
      energy: { value: energy },
      dusk: { value: arena.dusk ? 1 : 0 },
    },
    side: THREE.FrontSide,
    toneMapped: false,
  })
  material.addEventListener('dispose', () => {
    paint.dispose()
    energy.dispose()
  })
  const scene = new THREE.Mesh(geo, material)
  scene.name = arena.name
  return scene
}
