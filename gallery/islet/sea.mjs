import * as T from 'three'
import { Water } from 'three/addons/objects/Water.js'
import { rng, tau } from '../paint.mjs'

// A tileable normal map made from the analytic derivatives of crossing swells.
function ripples() {
  const n = 192,
    data = new Uint8Array(n * n * 4),
    rand = rng(311)
  const waves = Array.from({ length: 20 }, (_, i) => [
    3 + Math.trunc(rand() * (6 + i)),
    1 + Math.trunc(rand() * (12 + i)),
    rand() * tau,
    1 / (i + 1) ** 0.55,
  ])
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let u = 0,
        v = 0
      for (const [a, b, p, t] of waves) {
        const k = Math.cos((tau * (a * x + b * y)) / n + p) * t
        u += (k * a) / (a + b)
        v += (k * b) / (a + b)
      }
      const i = 4 * (x + y * n)
      data[i] = 128 + 12 * u
      data[i + 1] = 128 + 13 * v
      data[i + 2] = 251
      data[i + 3] = 255
    }
  const map = new T.DataTexture(data, n, n)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}
export const noise = `
  float grid(vec2 p){
    vec3 x = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    x += dot(x, x.yzx+33.33);
    return fract((x.x+x.y)*x.z);
  }
  float valueNoise(vec2 p){
    vec2 i=floor(p);
    vec2 f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(grid(i),grid(i+vec2(1.,0.)),f.x),
               mix(grid(i+vec2(0.,1.)),grid(i+1.),f.x),f.y);
  }
  float fBm(vec2 p){
    return valueNoise(p)*.54+valueNoise(p*2.08)*.26+valueNoise(p*4.22)*.14+valueNoise(p*8.46)*.06;
  }
`

export function sky(scene, day) {
  const u = {
    time: { value: 0 },
    evening: { value: 0 },
    solar: { value: day },
    style: { value: 2 },
  }
  const material = new T.ShaderMaterial({
    depthWrite: false,
    side: T.BackSide,
    uniforms: u,
    vertexShader: `varying vec3 point;
    void main(){
      point=position;
      vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      gl_Position=clip.xyww;
    }`,
    fragmentShader: `varying vec3 point;
    uniform vec3 solar;
    uniform float time,evening,style;
    ${noise}
    void main(){
      vec3 v=normalize(point);
      float t=pow(clamp((v.y+.02)*3.1,0.,1.),.51);
      vec3 sunrise=mix(vec3(1.0,.307,.146),vec3(.068,.056,.117),t);
      vec3 daylight=mix(vec3(.84,.923,.92),vec3(.054,.235,.51),t);
      vec3 sky=mix(daylight,sunrise,evening);
      vec2 uv=v.xz/max(.041,v.y+.17)+vec2(time*.013,0.);
      float cumulus=fBm(uv*vec2(1.8,1.25)+.123);
      float cloud=smoothstep(.38,.655,cumulus);
      cloud*=smoothstep(.004,.072,v.y);
      if(style<1.5)cloud=step(.49,cloud);
      vec3 milk=mix(vec3(1.,1.,.995),vec3(1.,.567,.332),evening);
      sky=mix(sky,milk*(.43+.75*fBm(uv*1.51)),.73*cloud);
      float haze = exp(-40.*abs(v.y));
      sky=mix(sky, mix(vec3(.79,.88,.84),vec3(.75,.314,.204),evening),haze*.7);
      float sun=max(0.,dot(v,solar));
      sky+=(1.-.56*cloud)*mix(vec3(1.,.87,.57),vec3(1.,.41,.054),evening)
        *(.40*pow(sun,9.)+1.67*pow(sun,90.)+12.*smoothstep(.99949,.99982,sun));
      gl_FragColor=vec4(sky,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
  const dome = new T.Mesh(new T.SphereGeometry(430, 40, 18), material)
  dome.frustumCulled = false
  dome.renderOrder = -5
  scene.add(dome)
  return u
}

export function ocean(scene, sun, grid, small) {
  const data = new Uint8Array(grid.spec.width * grid.spec.depth)
  const shore = new T.DataTexture(data, grid.spec.width, grid.spec.depth, T.RedFormat)
  shore.minFilter = shore.magFilter = T.LinearFilter
  const water = new Water(new T.PlaneGeometry(1250, 1250), {
    textureWidth: small ? 384 : 768,
    textureHeight: small ? 256 : 512,
    waterNormals: ripples(),
    sunDirection: sun.clone(),
    sunColor: 0xfff0d7,
    waterColor: 0x007e89,
    distortionScale: 2.3,
    fog: true,
    clipBias: 0.001,
  })
  water.rotation.x = -Math.PI * 0.5
  water.position.set(48, 9, 48)
  const m = water.material
  m.uniforms.size.value = 6.9
  m.uniforms.shore = { value: shore }
  m.uniforms.dim = { value: new T.Vector2(grid.spec.width, grid.spec.depth) }
  m.uniforms.style = { value: 2 }
  m.fragmentShader =
    'uniform sampler2D shore;uniform vec2 dim;uniform float style;\n' +
    noise +
    m.fragmentShader.replace(
      'vec3 outgoingLight = albedo;',
      `
      vec2 P=worldPosition.xz;
      vec2 st=(P+.5)/dim;
      float local=step(.001,min(st.x,st.y))*step(max(st.x,st.y),.999);
      vec2 warp=vec2(0.);
      float rippled=sin(P.y*1.7+cos(P.x*.46+time*2.)*1.1-time*4.0);
      if(style>1.5)warp=surfaceNormal.xz*.011;
      float h=texture2D(shore,st+warp).r*local;
      float foam=smoothstep(.13,.41,h+rippled*.078);
      float beds=fBm(P*.113+warp*8.);
      float rim=1.-smoothstep(27.,67.,length(P-vec2(46.,49.)));
      vec3 deep=mix(vec3(.002,.040,.082),vec3(.004,.229,.270),rim*(.32+.81*beds));
      vec3 surf=mix(deep,vec3(.058,.49,.42),smoothstep(.05,.4,h));
      surf*=.80+.42*valueNoise(P*vec2(.77,2.4)+vec2(time*.31,0.));
      float varF=clamp(.10+reflectance*.68,.03,.87);
      vec3 outgoingLight=mix(surf*(.44+.56*getShadowMask()),reflectionSample,varF)
        +specularLight*1.38;
      outgoingLight*=mix(.53,1.0,smoothstep(.25,.55,sunDirection.y));
      float ripple=sin(P.y*3.+P.x*1.07+time*.9+9.*beds+9.*surfaceNormal.z);
      outgoingLight+=smoothstep(.978,1.,ripple)*smoothstep(.5,.8,beds)*.066;
      float cap=foam*(.33+.65*smoothstep(.34,.69,valueNoise(P*2.5+time*.4)));
      cap+=smoothstep(.927,.999,ripple)*step(.02,h)*.23;
      if(style<1.5){
        outgoingLight=mix(surf,reflectionSample,.14)*(.53+.47*getShadowMask());
        cap=step(.59,cap);
      }
      outgoingLight=mix(outgoingLight,vec3(.71,.91,.86),cap);
    `,
    )
  scene.add(water)
  function update() {
    // Only the waterline is needed. The rest of the 3D field stays in Wasm.
    const { width: w, depth: d } = grid.spec
    const base = 9 * w * d
    for (let i = 0; i < data.length; i++) {
      const j = base + i
      data[i] = Math.round(
        155 * grid.density[j] + 66 * grid.density[j - d * w] + 34 * grid.density[j - 2 * d * w],
      )
    }
    shore.needsUpdate = true
  }
  return { update, material: m, water }
}

export function stoneMaterial() {
  const u = { style: { value: 2 } }
  const m = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.92 })
  m.onBeforeCompile = shader => {
    shader.uniforms.style = u.style
    shader.vertexShader =
      'varying vec3 vRock;varying vec3 vRockN;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvRock = position;vRockN=normal;',
      )
    shader.fragmentShader =
      'varying vec3 vRock;varying vec3 vRockN;uniform float style;\n' +
      noise +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
      if(style>1.5){
        vec3 p=vRock;
        vec2 uv=vec2(p.x+p.z*.72,p.y);
        vec2 bedding=vec2(p.x-p.z*.47,p.y+p.z*.028);
        float strata=fBm(bedding*vec2(.098,.68));
        float patchiness=fBm(p.xz*.87+vec2(.36,p.y));
        float fine=valueNoise((bedding+uv)*12.);
        float top=smoothstep(.41,.89,vRockN.y);
        vec3 limestone=mix(vec3(.129,.123,.114),vec3(.661,.536,.381), smoothstep(.16,.88,strata));
        float veins=sin(uv.y*13.+uv.x*.27+3.*strata+1.7*patchiness);
        limestone*=mix(.68,1.18,patchiness)*(.88+.21*fine)*(.88+.18*veins);
        float dirt=step(11.,p.y)*(1.-top)*step(.78*diffuseColor.r,diffuseColor.g);
        diffuseColor.rgb=mix(diffuseColor.rgb,limestone,.80*dirt);
        vec3 grass=mix(vec3(.055,.078,.013),vec3(.48,.44,.148),smoothstep(.21,.81,patchiness));
        diffuseColor.rgb=mix(diffuseColor.rgb,grass,top*.6*smoothstep(14.,21.,p.y));
        float st=fBm(uv*vec2(.27,.53));
        float vein=p.y*2.29 + p.x*.19+2.6*st+sin(p.x*.62+p.z*.4);
        float grain=valueNoise(uv*vec2(3.1,10.8));
        float lines=smoothstep(.82,.99,cos(vein));
        float grain2=fBm((p.xz+vec2(-.8,1.)*p.y)*vec2(2.4,.91));
        float vertical=1.-smoothstep(.56,.94,vRockN.y);
        vec3 shale=mix(vec3(.41,.4,.36),vec3(.80,.73,.60),st*st);
        vec3 band=mix(vec3(1.),shale,lines*.74*vertical);
        float rockLight=(.76+.35*grain2+.20*grain)*(.70+.54*st);
        float wet=smoothstep(8.7,11.9,p.y+.56*grain);
        diffuseColor.rgb*=band*rockLight*mix(.44,1.,wet);
        diffuseColor.rgb*=1.-.15*vertical*pow(valueNoise(uv*vec2(2.9,.18)),3.);
      }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
      if(style>1.5){
        vec2 strataUV=vec2(vRock.x+vRock.z*.77,vRock.y);
        float displace= .101*fBm(strataUV*vec2(.56,2.6))+.052*valueNoise(strataUV*vec2(3.21,6.11))+.014*valueNoise(strataUV*vec2(17.,25.));
        vec3 dx=dFdx(-vViewPosition), dz=dFdy(-vViewPosition);
        vec3 a=cross(dz,normal), b=cross(normal,dx);
        float det=dot(dx,a);
        vec3 slope=sign(det)*(dFdx(displace)*a+dFdy(displace)*b);
        normal=normalize(normal-slope/max(abs(det),.0000001));
      }`,
        )
  }
  return { material: m, uniforms: u }
}
