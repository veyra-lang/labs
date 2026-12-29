import * as R from '../../packages/engine/render/index.mjs'
const noise = `
float hash(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*.1031);
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float noise2(vec2 p){
 vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
}
`
export function sea(shore) {
  const uniforms = {
    uClock: { value: 0 },
    uDay: { value: 1 },
    uGold: { value: 0 },
    uSun: { value: new R.Vec3(-0.6, 0.6, 0.4) },
    uShore: { value: shore },
  }
  const geo = R.plane(250, 250, 146, 146)
  geo.rotateX(-Math.PI / 2)
  const material = new R.Program({
    uniforms,
    vertexShader: `
    varying vec3 vWorld;
    uniform float uClock;
    void main(){
       vec3 p=position;
       p.y=.035*sin(p.x*1.52+p.z*.97+uClock*1.74)+.029*cos(.8*p.z-.5*p.x+uClock*1.31)-.035;
       vWorld=p;
       gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader:
      `
   varying vec3 vWorld;
   uniform sampler2D uShore;
   uniform float uDay,uGold,uClock;
   uniform vec3 uSun;
   ` +
      noise +
      `
   void main(){
     vec2 p=vWorld.xz;
     float t=uClock;
     vec2 cell=p/.34+vec2(48.,40.);
     vec2 uv=(cell+.5)/vec2(97.,81.);
     float d=(texture2D(uShore,clamp(uv,vec2(.005),vec2(.995))).r*255.-128.)*.05;
     float edge=max(0.,max(abs(p.x)-16.3,abs(p.y)-13.6));
     d-=edge*.82;
     float swell=noise2(p*.72+vec2(t*.06,-t*.14))-.5;
     float ripple=noise2(p*vec2(1.3,3.8)+vec2(t*.47,t*.28)+swell);
     float tide=.09*sin(p.x*2.7+t*2.)+.07*sin(p.y*6.5-t*1.73)+.16*swell;
     float depth=smoothstep(-6.1,.4,d+tide+swell*.65);
     vec3 offshore=mix(vec3(.085,.46,.66),vec3(.11,.64,.74),1.-smoothstep(4.,25.,length(p))+.11*swell);
     vec3 lagoon=mix(offshore,vec3(.16,.78,.76),depth);
     lagoon=mix(lagoon,vec3(.55,.91,.79),smoothstep(-2.,.24,d+swell*.56));
     // Two receding tide lines and intermittent foam at rock faces.
     float foam=(1.-smoothstep(.035,.13,abs(d+.15+tide)))*(.67+.33*ripple);
     float second=(1.-smoothstep(.018,.073,abs(d+.43+tide+.105*sin(t*1.13))))*smoothstep(.3,.63,ripple);
     float shallow=smoothstep(-3.,.1,d);
     float caustic=1.-smoothstep(.006,.075,abs(ripple+.35*swell-.53));
     vec3 dir=normalize(cameraPosition-vWorld);
     float wave=sin(p.x*.87+p.y*2.+t*1.56)+.47*sin(p.x*3.1-p.y*1.3+t*2.4);
     vec3 normal=normalize(vec3(.063*wave+.11*swell,1.,.11*(ripple-.58)+.056*cos(p.y*3.+t*1.66)));
     float spec=pow(max(0.,dot(normal,normalize(uSun+dir))),88.);
     float glints=smoothstep(.88,.982,ripple+.078*wave)*smoothstep(.46,.79,noise2(p*vec2(1.36,8.7)-t*.41));
     float line=smoothstep(.49,.54,ripple)-smoothstep(.54,.56,ripple);
     vec3 water=lagoon+vec3(.045,.089,.078)*(swell+.23*line+.64*caustic*shallow);
     water=mix(water,vec3(.085,.225,.38)+water*vec3(.09,.17,.22),1.-uDay);
     water=mix(water,vec3(.94,.48,.39),uGold*.31);
     water=mix(water,mix(vec3(.4,.62,.72),vec3(.95,1.,.96),uDay),min(.96,foam*.93+second*.8));
     water+=vec3(.91,.97,.89)*(glints*.47+spec*.36)*(.28+.72*uDay);
     vec3 horizon=mix(vec3(.16,.25,.41),vec3(.72,.865,.91),uDay);
     horizon=mix(horizon,vec3(1.,.64,.42),uGold*.73);
     water=mix(water,horizon,smoothstep(37.,113.,length(p)));
     gl_FragColor=vec4(pow(max(water,vec3(0.)),vec3(2.2)),1.);
     #include <colorspace_fragment>
   }`,
  })
  const plane = new R.Mesh(geo, material)
  plane.name = 'Aegean'
  const skyMaterial = new R.Program({
    uniforms,
    side: 'back',
    depthWrite: false,
    vertexShader: `
   varying vec3 vDirection;
   void main(){
      vDirection=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
    fragmentShader:
      `
   varying vec3 vDirection;
   uniform vec3 uSun;
   uniform float uClock,uGold,uDay;
   ` +
      noise +
      `
   void main(){
      vec3 eye=normalize(vDirection);
      float y=max(.0,eye.y);
      vec3 horizon=mix(vec3(.16,.25,.41),vec3(.72,.865,.91),uDay);
      vec3 zenith=mix(vec3(.024,.043,.144),vec3(.206,.583,.855),uDay);
      vec3 c=mix(horizon,zenith,smoothstep(.0,.85,y));
      c=mix(c,vec3(1.,.64,.42),uGold*(1.-smoothstep(.0,.52,y))*.73);
      float sun=max(.0,dot(eye,normalize(uSun)));
      c+=vec3(1.,.82,.51)*(pow(sun,77.)*.56+smoothstep(.9982,.9988,sun))*(.36+uDay*.64);
      vec2 p=eye.xz/max(.014,y);
      float cloud=.74*noise2(p*.98+vec2(.015*uClock,0.))+.26*noise2(p*2.97+vec2(.045*uClock,0.));
      c=mix(c,vec3(1.,.971,.898),smoothstep(.59,.79,cloud)*uDay*smoothstep(.01,.29,y)*.62);
      float stars=step(.994,hash(floor(p*162.)))*(1.-uDay)*smoothstep(.07,.38,y);
      gl_FragColor=vec4(pow(c+stars,vec3(2.2)),1.);
      #include <colorspace_fragment>
   }`,
  })
  const sky = new R.Mesh(R.sphere(160, 36, 22), skyMaterial)
  sky.renderOrder = -15
  sky.frustumCulled = false
  return {
    plane,
    sky,
    uniforms,
    dispose() {
      material.dispose()
      geo.dispose()
      skyMaterial.dispose()
      sky.geometry.dispose()
    },
  }
}
// A small, depth-aware lens. Blur is limited near the focal plane and
// disabled when walking. The foreground stays sharp under the editing cursor.
export function lens(gl) {
  const depthTexture = new R.DepthTexture(2, 2, 'uint')
  const target = new R.Target(2, 2, { depthTexture, depthBuffer: true })
  // Keep the focus pass in linear space. Only the final screen pass encodes sRGB.
  target.texture.colorSpace = 'linear'
  const scene = new R.Scene(),
    camera = new R.Orthographic(-1, 1, 1, -1, 0, 1)
  const uniforms = {
    colorMap: { value: target.texture },
    depthMap: { value: depthTexture },
    near: { value: 0.1 },
    far: { value: 200 },
    focus: { value: 40 },
    strength: { value: 1 },
    pixel: { value: new R.Vec2(0.001, 0.001) },
    time: { value: 0 },
  }
  const shader = new R.Program({
    uniforms,
    depthWrite: false,
    depthTest: false,
    vertexShader: `varying vec2 vUV;
   void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
    varying vec2 vUV;
    uniform sampler2D colorMap,depthMap;
    uniform float near,far,focus,strength,time;
    uniform vec2 pixel;
    float zAt(vec2 uv){float d=texture2D(depthMap,uv).r;return near*far/(far-d*(far-near));}
    void main(){
      vec2 uv=vUV;
      vec3 col=texture2D(colorMap,uv).rgb;
      float z=zAt(uv);
      float amt=abs(z-focus)/focus;
      float radius=(.34+2.55*smoothstep(.086,.355,amt)*strength)*clamp(.0011/pixel.y,.81,1.58);
      vec3 sum=col*2.;
      float weight=2.;
      for(int i=0;i<8;i++){
        float f=float(i);
        vec2 shift=vec2(cos(f*2.4),sin(f*2.4))*sqrt((f+.5)/8.)*pixel*radius;
        vec3 sampleColor=texture2D(colorMap,uv+shift).rgb;
        float gain=1.+1.9*smoothstep(.76,1.,max(sampleColor.r,max(sampleColor.g,sampleColor.b)));
        sum+=sampleColor*gain;
        weight+=gain;
      }
      col=sum/weight;
      float lum=dot(col,vec3(.2126,.7152,.0722));
      col=mix(vec3(lum),col,1.052);
      col*=1.067-.17*dot(uv-.5,uv-.5);
      gl_FragColor=vec4(max(col,vec3(0.)),1.);
      #include <colorspace_fragment>
    }`,
  })
  const quad = new R.Mesh(R.plane(2, 2), shader)
  scene.add(quad)
  return {
    resize(w, h) {
      target.setSize(w, h)
      uniforms.pixel.value.set(1 / w, 1 / h)
    },
    render(world, cam, focus, amount) {
      if (amount <= 0.001) {
        gl.setRenderTarget(null)
        gl.render(world, cam)
        return
      }
      uniforms.near.value = cam.near
      uniforms.far.value = cam.far
      uniforms.focus.value = focus
      uniforms.strength.value = amount
      gl.setRenderTarget(target)
      gl.render(world, cam)
      gl.setRenderTarget(null)
      gl.render(scene, camera)
    },
    dispose() {
      target.dispose()
      quad.geometry.dispose()
      shader.dispose()
    },
  }
}
