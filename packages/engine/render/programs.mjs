// Shader sources and material specialisation for WebGL 2. A material hook
// receives complete versioned sources and can append its own uniforms.
const header = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
precision highp sampler2DArray;
`
const transform = `
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
`
const vertexInputs = `
in vec3 position;
in vec3 normal;
in vec2 uv;
in vec3 color;
uniform mat4 modelMatrix;
uniform mat4 modelViewMatrix;
uniform mat3 normalMatrix;
`
const conversion = `
vec3 displayRGB(vec3 x) {
  x=max(x,vec3(0.));
  return mix(x*12.92,1.055*pow(x,vec3(1./2.4))-.055,greaterThan(x,vec3(.0031308)));
}
`

// A shader may either declare all its own inputs with raw:true, or use
// scene inputs and the current matrices from the automatic bindings.
function custom(source, vertex, material, targetLinear) {
  const out = vertex ? 'out' : 'in'
  let body = source.replace(/^\s*#version[^\n]*\n/, '')
  if (material.raw) return header + body
  body = body
    .replace(/\battribute\b/g, 'in')
    .replace(/\bvarying\b/g, out)
    .replace(/\btexture2D\b/g, 'texture')
    .replace(/#include\s*<tonemapping_fragment>/g, '')
    .replace(
      /#include\s*<colorspace_fragment>/g,
      targetLinear ? '' : 'gl_FragColor.rgb = displayRGB(gl_FragColor.rgb);',
    )
  const declarations = Object.entries(material.defines ?? {})
    .map(([name, value]) => '#define ' + name + ' ' + value + '\n')
    .join('')
  let prefix = header + declarations + transform
  if (vertex) prefix += vertexInputs
  else {
    prefix += conversion
    if (/\bgl_FragColor\b/.test(body)) {
      prefix += 'out vec4 fragmentColour;\n'
      body = body.replace(/\bgl_FragColor\b/g, 'fragmentColour')
    }
  }
  return prefix + body
}
export function generate(material, instances, coloured, receivesShadow, linear, depth = false) {
  const kind = material.kind
  if (kind === 'program' && !depth)
    return {
      vertex: custom(material.vertexShader, true, material, linear),
      fragment: custom(material.fragmentShader, false, material, linear),
      uniforms: material.uniforms,
    }
  const lit = !depth && (kind === 'diffuse' || kind === 'standard')
  const pbr = lit && kind === 'standard',
    shadow = receivesShadow && lit
  const feature = {
    INSTANCES: instances,
    INSTANCE_COLOUR: coloured,
    ALBEDO_MAP: !!material.map,
    SIGNED_NORMAL: !!material.normalMap && lit,
    ROUGHNESS_MAP: pbr && material.roughnessMap,
    METAL_MAP: pbr && material.metalnessMap,
    AMBIENT_MAP: lit && material.aoMap,
    EMISSION_MAP: lit && material.emissiveMap,
    ALPHA_MAP: !!material.alphaMap,
    VERTEX_COLOUR: material.vertexColors,
    GEOMETRIC: material.flatShading,
    SHADE: lit,
    STANDARD: pbr,
    LIGHT_DEPTH: shadow,
    STORING_DEPTH: depth,
    BILLBOARD: kind === 'sprite',
    DOTS: kind === 'point',
    LINEAR_TARGET: linear,
    STATIONARY_SIZE: material.sizeAttenuation === false,
    OFFSET_SHADOW: depth && material.shadowOffset,
  }
  const slots = {
    map: 'base',
    alphaMap: 'alpha',
    roughnessMap: 'rough',
    metalnessMap: 'metal',
    emissiveMap: 'glow',
    aoMap: 'ambient',
    normalMap: 'bump',
  }
  let coords = ''
  for (const [name, label] of Object.entries(slots)) {
    const tex = material[name]
    if (!tex) continue
    const attr = tex.channel === 1 ? 'rawSecondary' : 'rawPrimary'
    coords +=
      'uniform mat3 ' +
      label +
      'UV;\n#define ' +
      label +
      'Coord (' +
      label +
      'UV*vec3(' +
      attr +
      ',1.)).xy\n'
  }
  const flags = Object.entries(feature)
    .filter(([, enabled]) => enabled)
    .map(([name]) => '#define ' + name + '\n')
    .join('')
  const result = {
    vertex:
      header +
      flags +
      transform +
      vertexInputs.replace('in vec3 color;', 'in vec4 color;') +
      surfaceVertex,
    fragment: header + flags + coords + transform + conversion + surfaceFragment,
    uniforms: { ...material.uniforms },
  }
  if (!depth && material.patch) return material.patch(result) ?? result
  return result
}
const surfaceVertex = `
#ifdef INSTANCES
in mat4 instanceMatrix;
  #ifdef INSTANCE_COLOUR
  in vec3 instanceColor;
  #endif
#endif
#ifdef BILLBOARD
uniform vec2 anchor;
uniform float angle;
#endif
uniform mat3 uvTransform;
uniform float pointSize;
uniform float heightScale;
out vec3 worldPoint;
out vec3 surfaceNormal;
out vec2 texcoord;
in vec2 uv1;
out vec2 rawPrimary;
out vec2 rawSecondary;
out vec4 vertexTint;
out float cameraDepth;

void main(){
 vec3 localPosition=position;
 // local-position
 mat4 worldMatrix=modelMatrix;
 vertexTint=vec4(1.);
 rawPrimary=uv;rawSecondary=uv1;
 #ifdef VERTEX_COLOUR
 vertexTint*=color;
 #endif
 #ifdef INSTANCES
 worldMatrix=worldMatrix*instanceMatrix;
  #ifdef INSTANCE_COLOUR
  vertexTint.rgb*=instanceColor;
  #endif
 #endif
 texcoord=(uvTransform*vec3(uv,1.)).xy;
 vec4 worldPosition=worldMatrix*vec4(localPosition,1.);
 // world-position
 #ifdef SHADE
   mat3 basis=mat3(worldMatrix);
   vec3 nx=cross(basis[1],basis[2]),ny=cross(basis[2],basis[0]),nz=cross(basis[0],basis[1]);
   vec3 n=mat3(nx,ny,nz)*normal;
   surfaceNormal=(dot(nx,basis[0])<0.?-1.:1.)*n*inversesqrt(max(dot(n,n),1.e-28));
 #else
   surfaceNormal=vec3(0.,0.,1.);
 #endif
 worldPoint=worldPosition.xyz;
 vec4 eye=viewMatrix*worldPosition;
 #ifdef BILLBOARD
   eye=modelViewMatrix[3];
   vec2 sizes=vec2(length(worldMatrix[0].xyz),length(worldMatrix[1].xyz));
   vec2 coord=(position.xy+vec2(.5)-anchor)*sizes;
   #ifdef STATIONARY_SIZE
   if(projectionMatrix[3].w<.5)coord*=-eye.z;
   #endif
   eye.xy+=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*coord;
 #endif
 cameraDepth=-eye.z;
 gl_Position=projectionMatrix*eye;
 #ifdef DOTS
 gl_PointSize=pointSize;
 #ifndef STATIONARY_SIZE
 if(projectionMatrix[3].w<.5)gl_PointSize*=heightScale/max(cameraDepth,.001);
 #endif
 #endif
}
`

const surfaceFragment = `
in vec3 worldPoint;
in vec3 surfaceNormal;
in vec2 texcoord;
in vec2 rawPrimary;
in vec2 rawSecondary;
in vec4 vertexTint;
in float cameraDepth;
out vec4 fragmentColour;
uniform vec3 tint;
uniform float coverage;
uniform float cutoff;
uniform vec3 mist;
uniform vec3 mistShape;
uniform vec3 emitted;
uniform float roughness;
uniform float metalness;
#ifdef ALBEDO_MAP
uniform sampler2D baseImage;
#endif
#ifdef ALPHA_MAP
uniform sampler2D alphaImage;
#endif
#ifdef SIGNED_NORMAL
uniform sampler2D bumpImage;
uniform vec2 relief;
#endif
#ifdef ROUGHNESS_MAP
uniform sampler2D roughImage;
#endif
#ifdef METAL_MAP
uniform sampler2D metalImage;
#endif
#ifdef AMBIENT_MAP
uniform sampler2D ambientImage;
uniform float ambientStrength;
#endif
#ifdef EMISSION_MAP
uniform sampler2D glowImage;
#endif
#ifdef SHADE
uniform vec3 skyFill;
uniform vec3 groundFill;
uniform int sunCount;
uniform int lampCount;
uniform vec3 sunlight[4];
uniform vec3 sunDirection[4];
uniform vec3 lampColour[8];
uniform vec4 lampPoint[8];
uniform float lampFalloff[8];
#endif

#ifdef LIGHT_DEPTH
uniform sampler2DShadow shadeMap;
uniform mat4 shadeMatrix;
uniform vec4 shadeSettings;
float litAt(vec3 n){
 vec4 q=shadeMatrix*vec4(worldPoint+n*shadeSettings.z,1.);
 vec3 uvw=q.xyz/q.w;
 if(any(lessThan(uvw,vec3(0.)))||any(greaterThan(uvw,vec3(1.))))return 1.;
 uvw.z+=shadeSettings.w;
 vec2 delta=shadeSettings.xy;
 // shadow filter
 float v=texture(shadeMap,uvw);
 if(delta.x<=0.)return v;
 // Rotated taps avoid aligning every sample to the projection grid.
 v+=texture(shadeMap,uvw+vec3(delta*vec2(.84,.34),0.));
 v+=texture(shadeMap,uvw+vec3(delta*vec2(-.34,.84),0.));
 v+=texture(shadeMap,uvw+vec3(delta*vec2(-.84,-.34),0.));
 v+=texture(shadeMap,uvw+vec3(delta*vec2(.34,-.84),0.));
 return v*.2;
 // shadow end
}
#endif

#ifdef SHADE
const float invPi=.31830988618;
vec3 reflectance(vec3 base, vec3 n,vec3 light,vec3 eye,float r,float metal){
 float nl=max(dot(n,light),0.);
 #ifdef STANDARD
 float nv=max(dot(n,eye),.0001);
 vec3 h=normalize(eye+light);
 float nh=max(dot(h,n),0.);
 float lv=max(dot(light,h),0.);
 // GGX distribution and height-correlated Smith visibility.
 float a=max(.0025,r*r);
 float aa=a*a;
 float den=nh*nh*(aa-1.)+1.;
 float D=aa/max(1.e-11,den*den);
 float v=nl*sqrt(aa+(1.-aa)*nv*nv)+nv*sqrt(aa+(1.-aa)*nl*nl);
 float visibility=.5/max(1.e-6,v);
 vec3 f0=mix(vec3(.04),base,metal);
 vec3 F=mix(f0,vec3(1.),pow(clamp(1.-lv,0.,1.),5.));
 return nl*invPi*((1.-F)*(1.-metal)*base+D*F*visibility);
 #else
 return base*(nl*invPi);
 #endif
}
#endif
void main(){
 vec2 sampleUV=texcoord;
 #ifdef DOTS
 sampleUV=vec2(gl_PointCoord.x,1.-gl_PointCoord.y);
 #endif
 vec4 rgba=vec4(tint,coverage)*vertexTint;
 #ifdef ALBEDO_MAP
 #ifdef DOTS
 rgba*=texture(baseImage,sampleUV);
 #else
 rgba*=texture(baseImage,baseCoord);
 #endif
 #endif
 #ifdef ALPHA_MAP
 rgba.a*=texture(alphaImage,alphaCoord).g;
 #endif
 if(rgba.a<cutoff)discard;
 #ifdef STORING_DEPTH
 fragmentColour=vec4(1.);
 #else
 vec3 albedo=rgba.rgb;
 vec3 emission=emitted;
 vec3 baseNormal=normalize(surfaceNormal)*(gl_FrontFacing?1.:-1.);
 #ifdef GEOMETRIC
 baseNormal=normalize(cross(dFdx(worldPoint),dFdy(worldPoint)));
 #endif
 vec3 normalView=baseNormal;
 float roughnessValue=roughness;
 float metalnessValue=metalness;
 float indirect=1.;
 vec3 eyeDirection=normalize(cameraPosition-worldPoint);
 #ifdef SIGNED_NORMAL
 vec3 px=dFdx(worldPoint),py=dFdy(worldPoint);
 vec2 du=dFdx(bumpCoord),dv=dFdy(bumpCoord);
 vec3 coX=cross(py,baseNormal),coY=cross(baseNormal,px);
 vec3 tangent=coX*du.x+coY*dv.x;
 vec3 bitangent=coX*du.y+coY*dv.y;
 float scale=inversesqrt(max(max(dot(tangent,tangent),dot(bitangent,bitangent)),1.e-22));
 vec3 bump=texture(bumpImage,bumpCoord).xyz*2.-1.;
 normalView=normalize(baseNormal*bump.z+(bump.x*relief.x*tangent+bump.y*relief.y*bitangent)*scale);
 #endif
 #ifdef ROUGHNESS_MAP
 roughnessValue*=texture(roughImage,roughCoord).g;
 #endif
 #ifdef METAL_MAP
 metalnessValue*=texture(metalImage,metalCoord).b;
 #endif
 #ifdef AMBIENT_MAP
 indirect=mix(1.,texture(ambientImage,ambientCoord).r,ambientStrength);
 #endif
 #ifdef EMISSION_MAP
 emission*=texture(glowImage,glowCoord).rgb;
 #endif
 // surface
 vec3 directLight=vec3(0.);
 vec3 radiance=albedo+emission;
 #ifdef SHADE
 for(int i=0;i<4;i++){
   if(i>=sunCount)break;
   vec3 incoming=sunlight[i];
   #ifdef LIGHT_DEPTH
   if(i==0)incoming*=litAt(baseNormal);
   #endif
   directLight+=incoming*reflectance(albedo,normalView,sunDirection[i],eyeDirection,roughnessValue,metalnessValue);
 }
 for(int i=0;i<8;i++){
   if(i>=lampCount)break;
   vec3 v=lampPoint[i].xyz-worldPoint;
   float len=max(length(v),.0001);
   float cutoffDistance=lampPoint[i].w;
   float fade=cutoffDistance<=0.?1.:max(0.,1.-pow(len/cutoffDistance,4.));
   float power=fade*fade/max(.01,pow(len,lampFalloff[i]));
   directLight+=lampColour[i]*power*reflectance(albedo,normalView,v/len,eyeDirection,roughnessValue,metalnessValue);
 }
 vec3 ambientIrradiance=mix(groundFill,skyFill,.5+.5*normalView.y);
 radiance=emission+directLight+indirect*ambientIrradiance*invPi*albedo*(1.-metalnessValue);
 #endif
 // lighting
 if(mistShape.z>0.)radiance=mix(radiance,mist,1.-exp(-mistShape.z*mistShape.z*cameraDepth*cameraDepth));
 else if(mistShape.y>mistShape.x)radiance=mix(radiance,mist,smoothstep(mistShape.x,mistShape.y,cameraDepth));
 #ifndef LINEAR_TARGET
 radiance=displayRGB(radiance);
 #endif
 fragmentColour=vec4(radiance,rgba.a);
 #endif
}
`
