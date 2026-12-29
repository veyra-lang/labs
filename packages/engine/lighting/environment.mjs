// Veyra's panorama is linear HDR. A separate GPU pass integrates reflection
// lobes at six roughness levels. The vertical atlas has no cube seams and
// sampling clamps each band independently at its poles.
import * as R from '../render/index.mjs'
import { skyPixels } from './fields.mjs'

const directions = `
  vec2 vyLongitude(vec3 d){
    return vec2(atan(d.z,d.x)*.159154943091895+.5,asin(clamp(d.y,-1.,1.))*.318309886183791+.5);
  }
  vec3 vyDirection(vec2 uv){
    vec2 angle=(uv-.5)*vec2(6.28318530718,3.14159265359);
    return vec3(cos(angle.x)*cos(angle.y),sin(angle.y),sin(angle.x)*cos(angle.y));
  }
`

// Sample the GGX normal distribution with a low-discrepancy spiral. The
// outgoing direction is the lobe axis and each incoming ray is weighted
// by the projected area of the hemisphere. The last band supplies diffuse
// irradiance divided by pi. This is a split-sum approximation.
export const filterShader =
  directions +
  `
  varying vec2 uv0;
  uniform sampler2D vySource;
  uniform int tapCount;
  void main(){
    float band=floor(uv0.y*6.);
    float rough=(band+1.)/6.;
    vec3 n=vyDirection(vec2(uv0.x,fract(uv0.y*6.)));
    vec3 east=normalize(cross(abs(n.y)>.999?vec3(1.,0.,0.):vec3(0.,1.,0.),n));
    vec3 north=cross(n,east);
    float alpha2=rough*rough*rough*rough;
    float total=0.;
    vec3 sum=vec3(0.);
    for(int i=0;i<96;i++){
      if(i>=tapCount)break;
      float u=(float(i)+.5)/float(tapCount);
      float azimuth=2.39996323*float(i);
      float cosH=sqrt((1.-u)/(1.+(alpha2-1.)*u));
      float sinH=sqrt(max(0.,1.-cosH*cosH));
      vec3 h=n*cosH+sinH*(east*cos(azimuth)+north*sin(azimuth));
      vec3 l=2.*cosH*h-n;
      float w=max(0.,dot(n,l));
      if(w>0.){
        float lod=clamp(rough*rough*4.+u*rough,0.,5.);
        sum+=textureLod(vySource,vyLongitude(l),lod).rgb*w;
        total+=w;
      }
    }
    gl_FragColor=vec4(sum/max(total,.0001),1.);
  }
`

export const skyFunctions =
  directions +
  `
  uniform sampler2D vyFiltered;
  uniform sampler2D vySource;
  uniform float vyEnvironment;
  vec3 vyBand(vec2 uv,float band){
    if(band<.5)return textureLod(vySource,uv,0.).rgb;
    float border=3./float(textureSize(vyFiltered,0).y);
    float latitude=clamp(uv.y,border,1.-border);
    return texture(vyFiltered,vec2(uv.x,(band-1.+latitude)/6.)).rgb;
  }
  vec3 vyReflectionLight(vec3 direction,float roughness){
    float point=clamp(roughness,0.,1.)*6.;
    float level=floor(point);
    vec2 uv=vyLongitude(direction);
    return mix(vyBand(uv,level),vyBand(uv,min(6.,level+1.)),point-level);
  }
`
export const skyLighting = `
  if(vyEnvironment>0.){
    vec3 normal=normalize(normalView);
    vec3 view=normalize(eyeDirection);
    float nv=clamp(dot(view,normal),.001,1.);
    float r=clamp(roughnessValue,.045,1.);
    vec3 specularColour=mix(vec3(.04),albedo,metalnessValue);
    vec3 highAngle=max(vec3(1.-r),specularColour);
    vec3 fresnel=mix(specularColour,highAngle,pow(1.-nv,5.));
    vec3 reflection=normalize(mix(reflect(-view,normal),normal,r*r*r));
    vec3 specular=vyReflectionLight(reflection,r)*fresnel*(1.-.41*r);
    vec3 ambient=vyBand(vyLongitude(normal),6.);
    vec3 diffuse=ambient*albedo*(1.-metalnessValue)*(vec3(1.)-fresnel);
    radiance+=vyEnvironment*(specular*.94+diffuse*.72);
  }
`

// Draw the sky in clip space through the active projection. Reconstruct the
// ray from camera basis vectors. An oblique mirror clip changes the depth
// row but does not change ray directions.
export function makeSky() {
  const uniforms = { vySource: { value: null }, vyBrightness: { value: 1 } }
  const shader = new R.Program({
    uniforms,
    depthWrite: false,
    depthTest: true,
    vertexShader: `
      varying vec3 skyRay;
      void main(){
        vec3 viewRay=vec3((position.xy+vec2(projectionMatrix[2].x,projectionMatrix[2].y))/
          vec2(projectionMatrix[0].x,projectionMatrix[1].y),-1.);
        skyRay=transpose(mat3(viewMatrix))*viewRay;
        gl_Position=vec4(position.xy,.999999,1.);
      }
    `,
    fragmentShader:
      directions +
      `
      varying vec3 skyRay;
      uniform sampler2D vySource;
      uniform float vyBrightness;
      void main(){
        vec3 sky=texture2D(vySource,vyLongitude(normalize(skyRay))).rgb;
        gl_FragColor=vec4(sky*vyBrightness,1.);
      }
    `,
  })
  const object = new R.Mesh(R.plane(2, 2), shader)
  object.frustumCulled = false
  object.castShadow = false
  object.renderOrder = -1000
  object.name = 'Procedural panorama'
  return {
    object,
    update(texture, amount) {
      object.visible = Boolean(texture) && amount > 0
      uniforms.vySource.value = texture
      uniforms.vyBrightness.value = 0.14 + 1.19 * amount
    },
    dispose() {
      shader.dispose()
      object.geometry.dispose()
    },
  }
}

export function prefilter(renderer, look, quality, filter) {
  const high = quality === 'cinema',
    low = quality === 'economy'
  const source = skyPixels(look, low ? 512 : 1024)
  source.generateMipmaps = true
  source.minFilter = 'linear-mip-linear'
  const w = high ? 512 : low ? 192 : 320
  const buffer = new R.Target(w, w * 3, { type: 'half', depthBuffer: false })
  buffer.texture.wrapS = 'repeat'
  buffer.texture.wrapT = 'clamp'
  buffer.texture.minFilter = buffer.texture.magFilter = 'linear'
  const target = renderer.getRenderTarget()
  try {
    filter.draw(renderer, buffer, { vySource: source, tapCount: high ? 96 : low ? 32 : 64 })
  } catch (error) {
    source.dispose()
    buffer.dispose()
    throw error
  } finally {
    renderer.setRenderTarget(target)
  }
  return {
    source,
    buffer,
    sourceBytes: source.image?.data?.byteLength ?? source.data?.byteLength ?? 0,
    atlasBytes: w * w * 3 * 8,
    dispose() {
      source.dispose()
      buffer.dispose()
    },
  }
}
