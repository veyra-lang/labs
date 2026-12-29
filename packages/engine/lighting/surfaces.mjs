import * as R from '../render/index.mjs'
import { skyFunctions, skyLighting } from './environment.mjs'

// Preserve any earlier application patch. All storage belongs to this rig.
// There is no global shader substitution and no shared material registry.
export function surfaceControls() {
  const blank = new R.Texture(new Uint8Array(4), 1, 1)
  const uniforms = {
    vyShadowSamples: { value: 20 },
    vyNoise: { value: 1 },
    vyDetail: { value: 1 },
    vyRough: { value: 1 },
    vyScatter: { value: 1 },
    vyLight: { value: new R.Vec3() },
    vyRadiance: { value: new R.RGB() },
    vyMirror: { value: blank },
    vyProject: { value: new R.Mat4() },
    vyReflection: { value: 0 },
    vySource: { value: null },
    vyFiltered: { value: null },
    vyEnvironment: { value: 0 },
  }
  const touched = new Map()
  function attach(material, { mirror = false, amber = false } = {}) {
    if (!(material instanceof R.Standard)) throw TypeError('Expected a Veyra standard material.')
    if (touched.has(material)) throw Error('Surface is already attached.')
    const before = material.patch
    touched.set(material, before)
    material.patch = function (input) {
      const shader = before?.call(this, input) ?? input
      if (!shader.fragment.includes('// surface') || !shader.fragment.includes('// lighting'))
        throw Error('A lighting surface needs the Veyra material and radiance patch points.')
      Object.assign(shader.uniforms, uniforms)
      const shadow = `
        if(delta.x<=0.)return texture(shadeMap,uvw);
        float sum=0.;
        float angle=6.28318530718*fract(dot(gl_FragCoord.xy,vec2(.073,.193)));
        for(int i=0;i<32;i++){
          if(i>=vyShadowSamples)break;
          float density=sqrt((float(i)+.5)/float(vyShadowSamples));
          vec2 offset=delta*density*vec2(cos(angle),sin(angle));
          sum+=texture(shadeMap,vec3(uvw.xy+offset,uvw.z));
          angle+=2.39996323;
        }
        return sum/float(vyShadowSamples);
      `
      shader.fragment = shader.fragment
        .replace(
          'uniform sampler2DShadow shadeMap;',
          'uniform int vyShadowSamples;\n uniform sampler2DShadow shadeMap;',
        )
        .replace(/\/\/ shadow filter[\s\S]*?\/\/ shadow end/, shadow)
      const definitions = `
        uniform float vyNoise, vyDetail, vyRough, vyScatter, vyReflection;
        uniform vec3 vyLight, vyRadiance;
        uniform sampler2D vyMirror;
        uniform mat4 vyProject;
        ${skyFunctions}
      `
      shader.fragment = shader.fragment
        .replace(/void\s+main\s*\(/, signature => definitions + '\n' + signature)
        .replace(
          '// surface',
          `
          // surface
          ${material.map ? 'albedo=mix(tint,albedo,vyNoise);' : ''}
          ${material.roughnessMap ? 'roughnessValue=mix(roughness*.62,roughnessValue,vyRough);' : ''}
          ${material.normalMap ? 'normalView=normalize(mix(baseNormal,normalView,vyDetail));' : ''}
          // Curvature within one pixel broadens glints on filigree. Bound
          // this term so a smooth metal face still has a crisp highlight.
          vec3 vyDx=dFdx(baseNormal),vyDy=dFdy(baseNormal);
          float vyVariance=.22*(dot(vyDx,vyDx)+dot(vyDy,vyDy));
          roughnessValue=sqrt(min(1.,roughnessValue*roughnessValue+min(.19,vyVariance)));
        `,
        )
        .replace(
          '// lighting',
          `
          // lighting
          ${skyLighting}
          ${amber ? embeddedScatter : ''}
          ${mirror ? mirrorSurface : ''}
        `,
        )
      return shader
    }
    material.needsUpdate = true
    return material
  }
  function apply(values, light, colour, environment = null) {
    uniforms.vyNoise.value = values.noise
    uniforms.vyDetail.value = values.normal
    uniforms.vyRough.value = values.roughness
    uniforms.vyScatter.value = values.scattering
    uniforms.vyReflection.value = values.reflection
    uniforms.vyEnvironment.value = environment ? values.environment : 0
    uniforms.vySource.value = environment?.source ?? blank
    uniforms.vyFiltered.value = environment?.buffer.texture ?? blank
    uniforms.vyLight.value.copy(light)
    uniforms.vyRadiance.value.copy(colour)
  }
  function dispose() {
    for (const [m, before] of touched) {
      m.patch = before
      m.needsUpdate = true
    }
    touched.clear()
    blank.dispose()
  }
  return { attach, apply, uniforms, dispose, blank }
}

// Single scattering in a homogeneous sphere. Integrate along the eye ray,
// solving the remaining path to the sun analytically at each sample. Units
// are one sphere radius. No claim of multiple scattering or arbitrary shapes.
const embeddedScatter = `
  if(vyScatter>0.0){
    vec3 n=normalize(baseNormal);
    vec3 eye=normalize(eyeDirection);
    float chord=2.0*max(dot(eye,n),0.0);
    vec3 extinction=vec3(.66,1.7,4.1);
    vec3 integrated=vec3(0.);
    for(int i=0;i<8;i++){
      float travel=(float(i)+.5)*(chord/8.);
      vec3 p=n-eye*travel;
      float along=dot(p,vyLight);
      float entry=max(0.,sqrt(max(0.,1.-dot(p,p)+along*along))-along);
      integrated+=exp(-extinction*(travel+entry));
    }
    float phase=.48+.85*pow(max(0.,-dot(eye,vyLight)),3.);
    vec3 glow=integrated*(chord/8.)*vec3(2.75,1.46,.48)*phase;
    radiance+=vyRadiance*glow*vyScatter*(.12+1.6*albedo.r)*mix(vec3(1.),vec3(.69,1.16,.83),albedo.g);
  }
`

const mirrorSurface = `
  radiance=radiance/(1.+radiance*.86);
  if(vyReflection>0.0){
    vec4 projected=vyProject*vec4(worldPoint,1.);
    vec2 uv=projected.xy/projected.w*.5+.5;
    float facing=clamp(dot(normalView,eyeDirection),0.,1.);
    float fresnel=.24+.57*pow(1.-facing,3.);
    vec2 slope=(normalView.xz-baseNormal.xz)*.032;
    vec2 radius=1./vec2(textureSize(vyMirror,0));
    radius*=roughnessValue*5.;
    vec3 reflection=texture(vyMirror,uv+slope).rgb*.44;
    reflection+=texture(vyMirror,uv+slope+radius).rgb*.14;
    reflection+=texture(vyMirror,uv+slope-radius).rgb*.14;
    reflection+=texture(vyMirror,uv+slope+vec2(radius.x,-radius.y)).rgb*.14;
    reflection+=texture(vyMirror,uv+slope+vec2(-radius.x,radius.y)).rgb*.14;
    radiance=mix(radiance,reflection,vyReflection*fresnel);
  }
`

// Camera coordinates are right-handed. Reflection reverses handedness.
// Project the clipping plane through the mirrored camera basis and replace
// just the depth row, keeping the image rays identical to the true camera.
export function reflectedCamera(camera, mirror, level, matrix) {
  const c = camera.matrixWorld.elements
  mirror.position.set(c[12], 2 * level - c[13], c[14])
  mirror.up.set(c[4], -c[5], c[6])
  mirror.lookAt(c[12] - c[8], 2 * level - c[13] + c[9], c[14] - c[10])
  mirror.near = camera.near
  mirror.far = camera.far
  mirror.updateMatrixWorld(true)
  mirror.projectionMatrix.copy(camera.projectionMatrix)
  const m = mirror.matrixWorld.elements
  const p = mirror.projectionMatrix.elements
  const a = m[1],
    b = m[5],
    c0 = m[9],
    d = m[13] - level
  const dot =
    (a * (Math.sign(a) + p[8])) / p[0] +
    (b * (Math.sign(b) + p[9])) / p[5] -
    c0 +
    (d * (1 + p[10])) / p[14]
  if (Math.abs(dot) > 1e-5) {
    const scale = 2 / dot
    p[2] = a * scale
    p[6] = b * scale
    p[10] = c0 * scale + 1 - 0.0008
    p[14] = d * scale
  }
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()
  matrix.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
  return mirror
}
