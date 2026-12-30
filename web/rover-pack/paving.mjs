// The shader of the road: hard paving, a soft layer of sand, mud or snow over it,
// ice, water, and the tracks of wheels in all of them.
import { LEVEL, UNIT } from './treads.mjs'

const PARS = `
  uniform sampler2D roadAtlas;
  uniform sampler2D prints;
  uniform sampler2D printsFar;
  uniform vec4 printWindow;
  uniform vec4 printSize;
  uniform vec3 soilTint;
  uniform float courseLength;
  uniform float rainTime;
  uniform float streetLights;
  uniform vec4 aspect;
  uniform vec4 beacons[6];
  uniform vec3 lightSky;
  uniform vec3 solar;
  uniform sampler2D reflection;
  uniform mat4 projectionToPool;
  uniform float mirror;
  float film;
  float liquid;
  float edge;
  float snow;
  float layer;
  vec3 weather;
  vec2 lean;

  // One tile of the game's atlas. Derivatives come from outside the branch.
  void tile(float kind,vec2 st,vec2 dx,vec2 dy){
    vec2 cell=vec2(mod(kind,4.),floor(kind*.25));
    vec2 tc=(cell+.015625+fract(st)*.96875)*.25;
    blockColor=textureGrad(rallyBase,tc,dx*.2421875,dy*.2421875).rgb;
    blockRelief=textureGrad(normalMap,tc,dx*.2421875,dy*.2421875).rgb;
    blockRelief.xy=blockRelief.xy*2.-1.;
  }
  // Metres above the road: the track itself and the gaps between its blocks.
  float pressed(vec4 t,float lugs){
    return (t.r-${(LEVEL / 255).toFixed(6)})*${(255 * UNIT).toFixed(6)}+t.g*(1.-t.b)*lugs;
  }
`

const MAP = `
  float s=vMeters.y;
  vec2 lane=vec2(vMatter*.5+.5,s/courseLength);
  vec2 ground=vSite.xz;
  vec2 gx=dFdx(ground),gy=dFdy(ground);
  vec2 mx=dFdx(vMeters),my=dFdy(vMeters);
  weather=texture2D(rallyNoise,ground*.1667).rgb;
  vec3 grain=texture2D(rallyNoise,ground*.54).rgb;
  float strata=dot(weather,vec3(.69,.24,.07));
  edge=mix(2.4,abs(vMeters.x)*(1./max(abs(vMatter),.05)-1.),smoothstep(.05,.4,abs(vMatter)));
  float rain=aspect.x;

  // The four cells of the surface map around this point.
  vec2 texels=vec2(textureSize(roadAtlas,0));
  vec2 grid=lane*vec2(texels.x-1.,texels.y);
  vec2 base=(floor(grid)+.5)/texels;
  vec2 cell=1./texels;
  vec4 ids=floor(255.*vec4(
    texture2D(roadAtlas,base).r,
    texture2D(roadAtlas,base+vec2(cell.x,0.)).r,
    texture2D(roadAtlas,base+vec2(0.,cell.y)).r,
    texture2D(roadAtlas,base+cell).r)+.5);
  vec4 softs=step(2.5,ids)*step(ids,vec4(5.5));
  float hardKind=softs.x>.5?0.:ids.x,softKind=softs.x>.5?ids.x:3.;
  float softness=softs.x;
  float seam=0.;
  if(any(notEqual(ids,ids.xxxx))){
    vec2 g=fract(grid);
    vec4 cover=vec4((1.-g.x)*(1.-g.y),g.x*(1.-g.y),(1.-g.x)*g.y,g.x*g.y);
    softness=dot(cover,softs);
    float mostHard=0.,mostSoft=0.;
    for(int i=0;i<4;i++){
      float votes=dot(cover,vec4(equal(ids,vec4(ids[i]))));
      if(softs[i]>.5){ if(votes>mostSoft){mostSoft=votes;softKind=ids[i];} }
      else if(votes>mostHard){mostHard=votes;hardKind=ids[i];}
    }
    seam=(1.-smoothstep(.5,.62,mostHard/max(.01,1.-softness)))*(1.-softness);
  }
  // Loose ground thins out over the paving instead of ending at a line.
  float ragged=(grain.g-.5)*.62+(weather.g-.5)*.5+(grain.b-.5)*.3;
  layer=clamp((softness-.5+ragged*4.*softness*(1.-softness))*5.+.5,0.,1.);
  float sand=layer*float(softKind==3.);
  float mud=layer*float(softKind==4.);
  snow=layer*float(softKind==5.);
  float hard=1.-layer;
  float ice=hard*float(hardKind==6.);
  float sealed=hard-ice;

  // Tracks. Near the camera from the fine map, far away from the coarse one.
  float pixel=length(vec2(mx.y,my.y));
  float q=mod(s*printSize.x-printWindow.x,printWindow.y);
  float fine=(1.-smoothstep(.05,.16,pixel))*smoothstep(0.,30.,q)*(1.-smoothstep(printWindow.w-60.,printWindow.w-4.,q));
  vec2 farTrack=texture2D(printsFar,vec2(vMeters.x*printSize.y+.5,lane.y)).rg;
  vec4 track=vec4(0.);
  float sunk=0.;
  float relief=0.;
  lean=vec2(0.);
  vec3 up=normalize(cross(dFdy(vSite),dFdx(vSite)));
  if(up.y<0.) up=-up;
  if(fine>0.){
    vec2 at=vec2(vMeters.x*printSize.y+.5,(printWindow.z+q)/printWindow.w);
    vec2 one=vec2(printSize.w*printSize.y,1./printWindow.w);
    vec2 metre=vec2(printSize.y,printSize.x/printWindow.w);
    float lugs=.0065*(1.-smoothstep(.012,.032,pixel));
    // Directions of the road in the world, to look and to light along it.
    float turn=1./(mx.x*my.y-my.x*mx.y);
    vec3 acrossRoad=(dFdx(vSite)*my.y-dFdy(vSite)*mx.y)*turn;
    vec3 alongRoad=(dFdy(vSite)*mx.x-dFdx(vSite)*my.x)*turn;
#if DETAIL > 0
    vec3 toEye=normalize(cameraPosition-vSite);
    vec2 slant=vec2(dot(toEye,acrossRoad),dot(toEye,alongRoad))/max(.12,dot(toEye,up));
    at+=slant*pressed(texture2D(prints,at),0.)*layer*metre;
#endif
    track=texture2D(prints,at);
    float h=pressed(track,lugs);
    vec2 rise=vec2(
      pressed(texture2D(prints,at+vec2(one.x,0.)),lugs)-h,
      pressed(texture2D(prints,at+vec2(0.,one.y)),lugs)-h);
    lean=-rise/vec2(printSize.w,1./printSize.x)*fine*layer;
    sunk=clamp(-h*42.,0.,1.)*fine*layer;
#if DETAIL > 0
    // The wall of a track keeps the low sun out.
    vec2 beam=vec2(dot(solar,acrossRoad),dot(solar,alongRoad))/max(.2,dot(solar,up));
    float wall=pressed(texture2D(prints,at+beam*.021*metre),0.)-h-.021;
    relief=smoothstep(0.,.012,wall+.006)*fine*layer;
#endif
    track*=fine;
  }
  track.g=max(track.g,farTrack.r*(1.-fine));
  float carried=max(track.b,farTrack.g*(1.-fine));
  float damp=max(track.a,farTrack.g*.5*(1.-fine));
  float worked=track.g;

  vec3 hardColor=vec3(1.),hardRelief=vec3(0.,0.,.7);
  float hardFilm=0.,hardLiquid=0.;
  float soak=strata*.77+.13*grain.r+.10*grain.b;
  float dirt=.68+.26*strata+.16*grain.r;
  if(layer<.999){
    float scale=hardKind==2.?.39:(hardKind==0.||hardKind==7.?.96:.59);
    bool world=hardKind==0.||hardKind>5.5&&hardKind<7.5;
    tile(hardKind,(world?ground:vMeters)*scale,(world?gx:mx)*scale,(world?gy:my)*scale);
    hardFilm=clamp(rain*1.4+soak*.7-.49,0.,1.);
    hardLiquid=smoothstep(.70,.81,soak+rain*.34+.13*(1.-smoothstep(.04,.74,edge)));
    if(hardKind==7.){ hardFilm=1.; hardLiquid=.40+.60*smoothstep(.26,.64,soak); }
    if(hardKind==0.||hardKind==7.) blockColor*=.64;
    if(hardKind==6.){
      hardFilm=.97; hardLiquid=.74+.25*soak;
      blockColor*=1.17;
      // Scratches are white and dull. Snow from the wheels lies on top.
      float scratch=worked*(.55+.6*grain.g);
      blockColor=mix(blockColor,vec3(.80,.89,.97),min(.85,scratch));
      hardLiquid*=1.-.8*min(1.,scratch);
      float powder=smoothstep(.18,.7,carried+(grain.r-.5)*.5);
      blockColor=mix(blockColor,vec3(.86,.91,.97),powder);
      hardLiquid*=1.-powder;
      hardFilm*=1.-powder;
      blockColor*=1.-seam*.2;
    } else {
      blockColor*=1.-seam*.55;
      // Rubber, water and dirt that wheels leave behind.
      blockColor*=1.-.62*worked;
      float smear=smoothstep(.12,.62,carried+(grain.r-.5)*.34);
      blockColor=mix(blockColor,soilTint*(.62+.6*grain.b),smear*.86);
      hardFilm=max(hardFilm,damp*(1.-.4*smear));
      hardLiquid=max(hardLiquid*(1.-.7*smear),smoothstep(.62,1.,damp)*.35);
      blockRelief.xy*=1.-.5*smear;
    }
    blockColor*=dirt*mix(.56,1.,smoothstep(.005,.28,edge));
    blockColor*=1.-.33*hardFilm-.17*hardLiquid;
    if(hardKind!=6.){
      float stripe=1.-smoothstep(.022,.037,abs(edge-.106));
      float wear=smoothstep(.06,.43,grain.b+.27*weather.b);
      blockColor=mix(blockColor,vec3(.74,.69,.59),stripe*wear*aspect.y*(1.-.6*worked));
    }
    blockRelief.xy*=mix(.69,.34,hardFilm)*(1.-hardLiquid*.94);
    blockRelief.xy+=hardLiquid*(grain.gb-.5)*.043;
    blockRelief.z=mix(blockRelief.z*(1.-hardFilm*.52),.085+.071*grain.r,hardLiquid);
    hardColor=blockColor; hardRelief=blockRelief;
  }
  film=hardFilm; liquid=hardLiquid;
  if(layer>.001){
    tile(softKind,ground*.59,gx*.59,gy*.59);
    float softFilm=0.,softLiquid=0.;
    if(softKind==3.){
      blockColor*=vec3(.85+.12*weather.b,.76,.63)*dirt;
      blockColor*=1.-.3*worked;
    } else if(softKind==4.){
      softFilm=.38;
      softLiquid=smoothstep(.47,.80,1.-blockRelief.z+.17*weather.g+.35*sunk);
      blockColor*=dirt*(1.-.45*worked);
      if(aspect.w>.5) blockColor*=vec3(.57,.74,.92);
      blockColor*=1.-.17*softLiquid;
    } else {
      blockColor*=dirt;
      blockColor*=mix(vec3(1.),vec3(.78,.88,1.),worked*.7);
    }
    blockColor*=1.-.34*relief;
    blockColor*=1.-.22*sunk;
    blockRelief.xy*=mix(.69,.34,softFilm)*(1.-softLiquid*.94);
    blockRelief.xy+=softLiquid*(grain.gb-.5)*.043;
    blockRelief.z=mix(blockRelief.z*(1.-softFilm*.52),.085+.071*grain.r,softLiquid);
    lean*=1.-.75*softLiquid;
    blockColor=mix(hardColor*mix(1.,.72,min(1.,softness*3.)),blockColor,layer);
    blockRelief=mix(hardRelief,blockRelief,layer);
    film=mix(hardFilm,softFilm,layer);
    liquid=mix(hardLiquid,softLiquid,layer);
  }
  blockKind=layer>.5?softKind:hardKind;
  float finish=min(s,courseLength-s);
  if(finish<.285){
    float sq=mod(floor(vMeters.x/.184)+floor((s>.5*courseLength?s-courseLength:s)/.184+.5),2.);
    vec3 paint=mix(vec3(.016),vec3(.88,.87,.82),sq);
    blockColor=mix(blockColor,paint,(.6+.36*grain.b)*(1.-.4*min(1.,worked+carried)));
    liquid*=.42;
  }
  diffuseColor.rgb*=blockColor;
  gloss=0.;
  if(rainTime>0.&&liquid>.2){
    vec2 cellPoint=ground*2.7;
    vec2 gridPoint=floor(cellPoint);
    vec3 drop=texture2D(rallyNoise,(gridPoint+.5)*.033).rgb;
    float age=fract(rainTime*1.6+drop.r*3.);
    vec2 delta=fract(cellPoint)-.5-(drop.gb-.5)*.44;
    float ring=abs(length(delta)-.29*age);
    float intensity=(1.-smoothstep(.0,.046,ring))*(1.-age)*.075*liquid;
    blockRelief.xy+=normalize(delta+vec2(.0001))*intensity;
  }
  blockRelief.z=clamp(blockRelief.z,.086,.98);
`

const NORMAL = `
  vec3 bump=normalize(vec3(blockRelief.xy+lean,sqrt(max(.002,1.-dot(blockRelief.xy,blockRelief.xy)))));
  normal=normalize(tbn*bump);
`

const LIGHT = `
  vec3 worldN=transformDirectionByInverseViewMatrix(normal,viewMatrix);
  vec3 eye=normalize(cameraPosition-vSite);
  vec3 reflected=reflect(-eye,worldN);
  float rim=1.-clamp(dot(eye,worldN),0.,1.);
  float fresnel=.032+.85*pow(rim,4.);
  float sheen=clamp(.24*film+.88*liquid,0.,1.);
  vec3 sky=lightSky*(.41+.38*max(0.,reflected.y));
  sky+=vec3(.68,.32,.13)*pow(max(0.,dot(reflected,solar)),24.);
  if(mirror>.5) {
    vec4 mirrorCoord=projectionToPool*vec4(vSite,1.);
    vec2 reflUV=mirrorCoord.xy/mirrorCoord.w*.5+.5;
    reflUV+=(blockRelief.xy+lean*.25)*.084+vec2(weather.b,weather.g)*.004-.002;
    float rimFade=smoothstep(.0,.08,min(min(reflUV.x,1.-reflUV.x),min(reflUV.y,1.-reflUV.y)));
    sky=mix(sky,texture2D(reflection,reflUV).rgb,rimFade);
  }
  outgoingLight=mix(outgoingLight,sky,min(.86,sheen*fresnel));
  float line=exp(-edge*8.)+.23*exp(-edge*3.);
  outgoingLight+=vec3(.36,.091,.022)*line*aspect.z*(.6+sheen);
  if(streetLights>.0) {
    float offset=vMeters.x>0.?4.76:2.2;
    float along=mod(vMeters.y-offset+2.91,5.82)-2.91;
    float reach=along*along+(edge+.36)*(edge+.36);
    float pool=1./(1.+reach*.49);
    outgoingLight+=streetLights*pool*pool*vec3(.53,.20,.045)*(.91+.15*weather.b);
  }
  if(sheen>.02 && eye.y>.025) {
    vec2 sight=normalize(eye.xz+vec2(.0001));
    float mist=weather.z-.5;
    float red=0.;
    for(int i=0;i<6;i++) {
      if(beacons[i].w>0.) {
        vec3 delta=beacons[i].xyz-vSite;
        vec2 focus=delta.xz+eye.xz*delta.y/max(.025,eye.y);
        float forward=dot(focus,sight)+mist*.23;
        float across=sight.y*focus.x-sight.x*focus.y+mist*.125;
        float shine=1./(1.+across*across*216.+forward*forward*3.1);
        red+=beacons[i].w*shine*shine;
      }
    }
    outgoingLight+=vec3(1.7,.026,.008)*red*sheen*(.46+.76*weather.g);
  }
`

/** Colour of what the wheels carry onto hard road, by island. */
export const SOILS = [
  [0.16, 0.1, 0.06],
  [0.52, 0.38, 0.22],
  [0.15, 0.085, 0.045],
  [0.86, 0.9, 0.96],
  [0.14, 0.1, 0.075],
]

/** The pieces of the road shader for one stage. */
export function paving(quality) {
  return { pars: `\n#define DETAIL ${quality}\n` + PARS, map: MAP, normal: NORMAL, light: LIGHT }
}
