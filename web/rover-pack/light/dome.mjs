// The sky of a circuit: blue air, clouds, sun, moon, stars, a dark ceiling, lightning.
// The mesh and its first uniforms belong to the game. Only the shader is new.
export const DOME = `
  varying vec3 vRay;
  uniform vec3 zenith;
  uniform vec3 horizon;
  uniform vec3 solar;
  uniform vec3 flare;
  uniform float seconds;
  uniform float cover;
  uniform float brightness;
  uniform sampler2D clouds;
  uniform vec4 night;   // stars, moon, dark ceiling, lightning
  uniform vec3 flashAt;
  uniform vec3 glowAt;  // the sun, also below the horizon
  void main(){
    vec3 ray=normalize(vRay);
    float h=max(.001,ray.y);
    float angle=clamp(dot(ray,glowAt),0.,1.);
    float sun=pow(angle,22.);
    vec3 sky=mix(horizon,zenith,smoothstep(.02,.74,pow(h,.61)));
    // A low sun colours the air above the horizon on its own side.
    float side=.5+.5*dot(normalize(ray.xz+vec2(1e-5)),normalize(glowAt.xz+vec2(1e-5)));
    float low=1.-smoothstep(.0,.34,h);
    float deep=1.-smoothstep(.12,.5,glowAt.y);
    sky+=flare*low*low*side*side*side*deep*.42;
    vec2 polar=ray.xz/(.035+h)*.075+vec2(seconds*.00027,0.);
    vec3 a=texture2D(clouds,polar).rgb;
    float base=texture2D(clouds,polar*.48+.7).r;
    float billow=dot(a,vec3(.53,.19,.09))+.19*base;
    float amount=smoothstep(.44,.67,billow+cover)*smoothstep(.0,.14,h);
    float bright=dot(horizon,vec3(.33));
    vec3 vapor=mix(horizon,vec3(min(1.,bright*1.9)),.48)*(.69+billow*.93)+flare*sun;
    // Clouds in a low sun glow from below.
    vapor+=flare*deep*side*side*(.22+.3*billow)*.6;
    // Under a closed ceiling one sees the bellies of the clouds, dark and torn.
    float belly=smoothstep(.22,.74,base*.62+a.g*.46);
    vapor=mix(vapor,horizon*mix(.42,1.12,belly),min(1.,night.z*1.6));
    vapor=mix(vapor,zenith*1.15,smoothstep(.1,.9,h)*night.z*.55);
    float veil=amount*mix(.79,1.,night.z);
    if(night.x>.01&&ray.y>.01){
      // Stars: one in a few cells of a grid around the eye, never smaller than a pixel.
      vec3 q=ray*140.;
      vec3 cell=floor(q);
      vec3 r=fract(sin(vec3(dot(cell,vec3(127.1,311.7,74.7)),dot(cell,vec3(269.5,183.3,246.1)),dot(cell,vec3(113.5,271.9,124.6))))*43758.5453);
      float size=max(.10,length(fwidth(ray))*98.);
      float star=(1.-smoothstep(size*.25,size,length(fract(q)-.5-(r.zxy-.5)*.55)))*step(.9,r.x);
      star*=min(1.,.02/(size*size))*(.25+2.6*r.y*r.y*r.y);
      sky+=mix(vec3(.72,.82,1.),vec3(1.,.86,.7),r.z*r.z)*star*night.x*smoothstep(.02,.3,h)*1.5;
    }
    if(night.y>.01){
      vec3 right=normalize(cross(solar,vec3(0.,1.,0.)));
      vec2 disc=vec2(dot(ray,right),dot(ray,cross(right,solar)))/.026;
      float r=length(disc);
      float soft=length(fwidth(ray))/.026;
      float face=(1.-smoothstep(1.-soft,1.+soft,r))*step(0.,dot(ray,solar));
      float seas=.72+.5*texture2D(clouds,disc*.16+.37).r-.22*r*r;
      sky=mix(sky,vec3(1.5,1.5,1.4)*seas,face*night.y);
      float near=clamp(dot(ray,solar),0.,1.);
      sky+=vec3(.34,.42,.62)*night.y*(.55*pow(near,900.)+.12*pow(near,60.));
    }
    sky=mix(sky,vapor,veil);
    if(night.w>.002){
      float near=max(0.,dot(ray,flashAt));
      sky+=night.w*vec3(.62,.74,1.)*(.10+1.7*pow(near,10.)*(.35+billow))*smoothstep(-.02,.2,ray.y);
    }
    float clear=1.-.92*veil*night.z;
    sky+=flare*(.59*sun+(1.5*pow(angle,420.)+10.*smoothstep(.99984,.99992,angle))*clear);
    gl_FragColor=vec4(sky*brightness,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`
