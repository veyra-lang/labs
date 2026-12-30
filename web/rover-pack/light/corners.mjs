// Less light in corners: under stones, at the foot of posts and walls, between
// leaves, where a rover stands close to a barrier. It is worked out from the
// depth of the finished picture, at half its size, so it costs the same on every
// circuit. Only for levels 1 and 2.
const TAPS = 9
const REACH = 0.42 // metres

/** Metres in front of the camera, from a value of the depth picture. */
const DEEP = `
uniform vec4 lens; // width and height of the view at one metre, near, far
float deep(float d){ return lens.z*lens.w/(lens.w-d*(lens.w-lens.z)); }`

export const LOOK = `
varying vec2 at; uniform sampler2D depth; uniform vec2 texel;${DEEP}
vec3 place(vec2 p){ float z=deep(texture2D(depth,p).r); return vec3((p*2.-1.)*lens.xy*z,-z); }
void main(){
  vec3 me=place(at);
  if(-me.z>34.){ gl_FragColor=vec4(1.,min(1.,-me.z/64.),0.,1.); return; }
  // The slope of the surface, from the neighbours that belong to it.
  vec3 r=place(at+vec2(texel.x,0.))-me,l=me-place(at-vec2(texel.x,0.));
  vec3 u=place(at+vec2(0.,texel.y))-me,d=me-place(at-vec2(0.,texel.y));
  vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(d.z)?u:d));
  // Sixteen turns of the pattern, side by side. The next pass takes their mean.
  vec2 cell=mod(gl_FragCoord.xy,4.);
  float turn=(cell.x*4.+mod(cell.y*2.+cell.x,4.)+.5)*.3927;
  float wide=min(.09,${REACH}/(-me.z*2.*lens.y));
  float dark=0.;
  for(int i=0;i<${TAPS};i++){
    float k=(float(i)+.6)/${TAPS}.,a=turn+float(i)*2.4;
    vec2 p=at+vec2(cos(a)*lens.y/lens.x,sin(a))*wide*k;
    vec3 v=place(p)-me;
    float far=dot(v,v);
    float near=max(0.,1.-far/${(REACH * REACH).toFixed(4)});
    dark+=near*near*max(0.,dot(v,n)*inversesqrt(far+1e-5)-.06-.004*-me.z);
  }
  float open=max(0.,1.-dark*${(2.6 / TAPS).toFixed(4)});
  gl_FragColor=vec4(mix(open,1.,smoothstep(20.,34.,-me.z)),min(1.,-me.z/64.),0.,1.);
}`

/** The mean of 4 x 4 pixels that lie at the same distance. */
export const CALM = `
varying vec2 at; uniform sampler2D map; uniform vec2 texel;
void main(){
  vec2 me=texture2D(map,at).rg;
  float sum=0.,w=0.;
  for(int y=0;y<4;y++) for(int x=0;x<4;x++){
    vec2 t=texture2D(map,at+(vec2(float(x),float(y))-1.5)*texel).rg;
    float k=exp(-abs(t.g-me.g)*64./(.06+me.g*2.2));
    sum+=t.r*k; w+=k;
  }
  gl_FragColor=vec4(sum/max(w,1e-3),me.g,0.,1.);
}`

/** In the last pass: `cornered(colour, place)`. What shines or lies in the sun keeps its light. */
export const APPLY = `
uniform sampler2D corner; uniform float corners;
vec3 cornered(vec3 c,vec2 at){
  if(corners<.01) return c;
  float open=texture2D(corner,at).r;
  float bright=dot(c,vec3(.2126,.7152,.0722));
  return c*mix(1.,open,corners*(1.-.75*smoothstep(.45,1.6,bright)));
}`

export function lensOf(camera, out) {
  const p = camera.projectionMatrix.elements
  return out.set(1 / p[0], 1 / p[5], camera.near, camera.far)
}
