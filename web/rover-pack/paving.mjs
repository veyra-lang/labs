// The shader of the road: hard paving, a soft layer of sand, mud or snow over it,
// ice, water, and the tracks of wheels in all of them. The pictures of the soft
// ground come from tools/rover-soil.py.
import { PIPE_LIGHT } from './pipe.mjs'
import { POST, SNOW_COMMON } from './snow.mjs'
import { BANDS } from './snow-bands.mjs'
import { DEEP, HALF, snowy } from './snowfield.mjs'
import { LEVEL, UNIT } from './treads.mjs'

const PARS = `
  uniform sampler2D roadAtlas;
  uniform sampler2D prints;
  uniform sampler2D printsFar;
  uniform vec4 printWindow;
  uniform vec4 printSize;
  uniform vec3 soilTint;
  uniform vec3 mudDry;
  uniform vec3 mudWet;
  uniform sampler2D soilA; // mud or snow
  uniform sampler2D soilB; // sand or ice
  uniform float courseLength;
  uniform float rainTime;
  uniform float streetLights;
  uniform vec4 aspect;
  uniform vec4 beacons[6];
  uniform vec4 beaconInk[6];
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
  float glint;
  float snowSink;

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

/** Snow with thickness: a height above the hard road, and a look along the eye ray into it. */
const SNOW_PARS =
  `
  uniform sampler2D snowDepth;
  uniform bool packedSnow;
  uniform sampler2D snowSheet;
  uniform float snowThaw;
  uniform float snowTown;
  uniform float snowBed;
  uniform float snowFresh;
  varying vec3 vLift;
  vec2 snowRise;
  float snowDeep;
  float snowBand;   // packed from both sides
  uniform vec2 printSpan[${BANDS}];
  bool marked=true;
  float snowTop(vec2 m,vec2 at,vec2 metre,out vec4 t){
    if(!marked){
      t=vec4(${LEVEL.toFixed(1)}/255.,0.,0.,0.);
      return max(0.,snowDeep+dot(snowRise,m));
    }
    t=textureLod(prints,at+m*metre,0.);
    float v=t.r*255.-${LEVEL.toFixed(1)};
    float f=max(0.,snowDeep+dot(snowRise,m));
    // A wheel presses the snow to a floor. What it moves aside stands on top.
    float gone=clamp(-v/84.,0.,1.);
    // Thin snow sticks to the tire: only the gaps of the tread leave some.
    float thin=smoothstep(.036,.016,f);
    float floorAt=min(f,mix(.0075,-.001,thin)+t.g*(1.-t.b)*mix(.005,.0045,thin));
    gone=mix(gone,min(1.,gone*1.5),thin);
    // Many wheels crush the rims to a packed line.
    return mix(f,floorAt,gone)+max(0.,v)*${UNIT}*clamp(f*22.,.25,1.6)*step(.001,f)*(1.-.6*t.a);
  }
` +
  SNOW_COMMON +
  `
  // People walked here before the race: rows of soles, left and right in turn.
  float shoes(vec2 p){
    float most=0.;
    for(int k=0;k<2;k++){
      float a=.5+float(k)*2.1;
      vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*p+float(k)*3.7;
      vec2 size=vec2(.36,.62),id=floor(q/size);
      vec3 walk=snowHash(vec2(id.x,floor(id.y/7.))+float(k)*17.);
      if(walk.z>.34) continue;
      vec3 r=snowHash(id+float(k)*31.);
      vec2 l=(fract(q/size)-.5)*size;
      l+=vec2((mod(id.y,2.)-.5)*.13+(r.x-.5)*.05,(r.y-.5)*.12);
      l.x+=l.y*((r.z-.5)*.3+(mod(id.y,2.)-.5)*.25);
      float wide=.034+.013*smoothstep(-.03,.07,l.y);
      vec2 e=abs(vec2(l.x/wide,l.y/.130));
      float sole=1.-smoothstep(.35,1.35,dot(e*e*e,vec2(1.)));
      most=max(most,sole*smoothstep(.002,.012,abs(l.y+.042)));
    }
    return most;
  }
`

const MAP = `
  vec2 here=vMeters;
  vec2 ground=vSite.xz;
  vec2 gx=dFdx(ground),gy=dFdy(ground);
  vec2 mx=dFdx(vMeters),my=dFdy(vMeters);
  // Directions of the road in the world, to look and to light along it.
  vec3 up=normalize(cross(dFdy(vSite),dFdx(vSite)));
#ifdef SNOWY
  up=normalize(transformDirectionByInverseViewMatrix(normalize(vNormal),viewMatrix));
#endif
  if(up.y<0.) up=-up;
  float turn=1./(mx.x*my.y-my.x*mx.y);
  vec3 acrossRoad=(dFdx(vSite)*my.y-dFdy(vSite)*mx.y)*turn;
  vec3 alongRoad=(dFdy(vSite)*mx.x-dFdx(vSite)*my.x)*turn;
#ifdef SNOWY
  acrossRoad-=up*dot(acrossRoad,up);
  alongRoad-=up*dot(alongRoad,up);
#endif
  mat2 turned=mat2(acrossRoad.x,alongRoad.x,acrossRoad.z,alongRoad.z);
  // Tracks. Near the camera from the fine map, far away from the coarse one.
  float pixel=length(vec2(mx.y,my.y));
  float q=mod(vMeters.y*printSize.x-printWindow.x,printWindow.y);
  float fine=(1.-smoothstep(.05,.16,pixel))*smoothstep(0.,30.,q)*(1.-smoothstep(printWindow.w-60.,printWindow.w-4.,q));
  vec2 at=vec2(vMeters.x*printSize.y+.5,(printWindow.z+q)/printWindow.w);
  vec2 one=vec2(printSize.w*printSize.y,1./printWindow.w);
  vec2 metre=vec2(printSize.y,printSize.x/printWindow.w);
  vec3 toEye=normalize(cameraPosition-vSite);
  vec4 track=vec4(0.);
  float sunk=0.;
  float relief=0.;
  lean=vec2(0.);
#ifdef SNOWY
  float thick=0.;   // metres of snow that are left here
  float beside=0.;  // bare road close to snow
  float pressed0=0.;
  snowSink=0.;
  snowPart=0.;
  snowState=vec4(0.);
  {
    vec4 field=texture2D(snowDepth,vec2(vMeters.x*FIELD+.5,vMeters.y/courseLength));
    snowDeep=field.r*DEEPEST+snowFresh*step(.99,field.a);
    snowRise=(field.gb*255.-128.)/127.;
    // A ridge between two ruts crumbles: wheels on both sides have packed it.
    vec2 past=vec2(vMeters.x*printSize.y+.5,vMeters.y/courseLength);
    float both=min(texture2D(printsFar,past-vec2(.085*printSize.y,0.)).r,texture2D(printsFar,past+vec2(.085*printSize.y,0.)).r);
    snowBand=smoothstep(.25,.75,both);
    snowDeep*=1.-.5*snowBand;
    beside=field.a;
    thick=snowDeep;
    lean=-snowRise;
    if(packedSnow){
      // The compressed layer changes colour under tires but has no height.
      // Avoid ray marching or writing a second depth above the road.
      lean=vec2(0.);
      if(fine>0.){
        track=texture2D(prints,at);
        pressed0=clamp((${LEVEL.toFixed(1)}-track.r*255.)/84.,0.,1.)*fine;
        thick*=1.-.68*pressed0;
        track*=fine;
      }
    }else if(snowDeep>.0015||vLift.x>.0015){
      vec2 slant=vec2(dot(toEye,acrossRoad),dot(toEye,alongRoad))/max(.13,dot(toEye,up));
      vec2 m=vec2(0.);
      float h=snowDeep;
      if(fine>0.){
#if DETAIL > 0
        // Walk down the eye ray until it enters the snow.
        float high=max(vLift.x,snowDeep)+.022;
        float stride=(high-.002)/float(STEPS);
        float above=0.;
        // Include both slope probes, the full light ray and every eye
        // sample. Beyond an adjacent strip we always take the exact path.
        vec2 beam=vec2(dot(solar,acrossRoad),dot(solar,alongRoad))/max(.2,dot(solar,up));
        vec2 span=printSpan[int(fract(at.y)*${BANDS}.)];
        vec2 reach=abs(slant)*max(abs(vLift.x),high+stride-vLift.x)
          +max(vec2(max(one.x/metre.x,pixel*.7)),abs(beam)*.034);
        marked=reach.y*metre.y>=1./${BANDS}. ||
          (vMeters.x+reach.x>=span.x && vMeters.x-reach.x<=span.y);
        h=high;
        if(!marked){
          // No marks. The local snow height is affine along this ray.
          // Match the limits of the full march, including its top step.
          float slope=dot(slant,snowRise);
          float y=snowDeep-slope*vLift.x;
          float gap=(1.-slope)*high-y;
          h=gap<=0. ? high+stride*(-gap)/max(1e-5,-gap) : (slope<1. ? max(.002,y/(1.-slope)) : .002);
        }else for(int i=0;i<STEPS;i++){
          m=slant*(h-vLift.x);
          float gap=h-snowTop(m,at,metre,track);
          if(gap<=0.){ h+=stride*(-gap)/max(1e-5,above-gap); break; }
          above=gap;
          h-=stride;
        }
        m=slant*(max(h,0.)-vLift.x);
        h=snowTop(m,at,metre,track);
#else
        h=snowTop(m,at,metre,track);
        m=slant*(h-vLift.x);
        track=texture2D(prints,at+m*metre);
#endif
        m*=fine;
        thick=mix(snowDeep,h,fine);
        vec4 spare;
        float e=max(one.x/metre.x,pixel*.7);
        vec2 rise=vec2(snowTop(m+vec2(e,0.),at,metre,spare)-h,snowTop(m+vec2(0.,e),at,metre,spare)-h)/e;
        lean=-mix(snowRise,clamp(rise,-2.2,2.2),fine);
        pressed0=clamp((${LEVEL.toFixed(1)}-track.r*255.)/84.,0.,1.)*fine;
        float edge0=clamp((track.r*255.-${LEVEL.toFixed(1)})/34.,0.,1.)*fine;
#if DETAIL > 0
        // The wall of a rut keeps the low sun out.
        float wall=max(snowTop(m+beam*.014,at,metre,spare)-h-.014,snowTop(m+beam*.034,at,metre,spare)-h-.034);
        relief=smoothstep(-.004,.010,wall)*fine;
#endif
        sunk=clamp((snowDeep-h)*24.,0.,1.)*fine;
        snowState.w=edge0;
        track*=fine;
        here+=m;
        ground+=m.x*acrossRoad.xz+m.y*alongRoad.xz;
      }
      float lift=dot(toEye,up);
      snowSink=(h-vLift.x)*fine/max(.13,lift);
      // The edge of the snow is thin and lets light through.
      float slope=length(snowRise);
      snowState.w=max(snowState.w,smoothstep(.12,.6,slope)*.8);
    }
  }
#endif
  float s=here.y;
  vec2 lane=vec2(vMatter*.5+.5+(here.x-vMeters.x)*.14,s/courseLength);
  weather=texture2D(rallyNoise,ground*.1667).rgb;
  vec3 grain=texture2D(rallyNoise,ground*.54).rgb;
  float strata=dot(weather,vec3(.69,.24,.07));
  edge=mix(2.4,abs(vMeters.x)*(1./max(abs(vMatter),.05)-1.),smoothstep(.05,.4,abs(vMatter)));
  float rain=aspect.x;
#ifdef PIPES
  // Inside a tunnel: metres behind its entrance, and how far one is under its roof.
  float pipeQ=0.,pipeIn=0.;
  vec4 pipeAt=vec4(0.);
  for(int i=0;i<PIPES;i++){
    float q=mod(s-pipeSpan[i].x+.5*courseLength,courseLength)-.5*courseLength;
    if(q>-6.&&q<pipeSpan[i].y+6.){
      pipeAt=pipeSpan[i]; pipeQ=q;
      pipeIn=smoothstep(-.6,.9,q)*smoothstep(-.6,.9,pipeAt.y-q);
    }
  }
#endif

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
  float hardKind=softs.x>.5?BED:ids.x,softKind=softs.x>.5?ids.x:3.;
  float softness=softs.x;
  float joint=1.; // metres to the line where two pavings meet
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
    bool frozen=any(equal(ids,vec4(6.)));
    if(!frozen&&softness<.6) joint=(mostHard/(1.-softness)-.5)*.2;
  }
  // Loose ground thins out over the paving instead of ending at a line.
  float ragged=(grain.g-.5)*.62+(weather.g-.5)*.5+(grain.b-.5)*.3;
  layer=clamp((softness-.5+ragged*4.*softness*(1.-softness))*5.+.5,0.,1.);
#ifdef SNOWY
  // Where many wheels passed, the hard road shows through.
  float worn=smoothstep(.50,.86,track.a+(grain.r-.5)*.42+snowThaw*.16)*pressed0;
  // In towns the snow is thin: steps and wheels have opened it in many places.
  float town=smoothstep(.030,.014,snowDeep)*(.4+.6*snowTown);
  vec3 steps=texture2D(rallyNoise,ground*1.37).rgb;
  if(hardKind!=6.&&snowTown*town>.01&&pixel<.03) thick-=town*.015*shoes(ground)*(1.-smoothstep(.012,.03,pixel));
  thick-=town*(.0125*(weather.g-.36)+.017*(steps.r-.42)+.011*(grain.b-.45));
  layer=smoothstep(.0012,mix(.0062,.0085,town),thick+(grain.g-.5)*.006)*(1.-worn);
  beside=max(beside,town);
  if(layer>.001) softKind=5.;
#endif
  snow=layer*float(softKind==5.);
  float hard=1.-layer;
  float ice=hard*float(hardKind==6.);
  float sealed=hard-ice;

  vec2 farTrack=texture2D(printsFar,vec2(here.x*printSize.y+.5,lane.y)).rg;
#ifndef SNOWY
  if(fine>0.){
    float lugs=.0065*(1.-smoothstep(.012,.032,pixel));
#if DETAIL > 0
    vec2 slant=vec2(dot(toEye,acrossRoad),dot(toEye,alongRoad))/max(.12,dot(toEye,up));
    at+=slant*pressed(texture2D(prints,at),0.)*layer*metre;
#endif
    track=texture2D(prints,at);
    float h=pressed(track,lugs);
    vec2 rise=vec2(
      pressed(texture2D(prints,at+vec2(one.x,0.)),lugs)-h,
      pressed(texture2D(prints,at+vec2(0.,one.y)),lugs)-h);
    lean=-rise/vec2(printSize.w,1./printSize.x)*fine*layer;
    sunk=-h*fine*layer;
#if DETAIL > 0
    // The wall of a track keeps the low sun out.
    vec2 beam=vec2(dot(solar,acrossRoad),dot(solar,alongRoad))/max(.2,dot(solar,up));
    float wall=pressed(texture2D(prints,at+beam*.021*metre),0.)-h-.021;
    relief=smoothstep(0.,.012,wall+.006)*fine*layer;
#endif
    track*=fine;
  }
#endif
  track.g=max(track.g,farTrack.r*(1.-fine));
  float carried=max(track.b,farTrack.g*(1.-fine));
  float damp=max(track.a,farTrack.g*.5*(1.-fine));
  float worked=track.g;

  vec3 hardColor=vec3(1.),hardRelief=vec3(0.,0.,.7);
  float joints=0.;
  float hardFilm=0.,hardLiquid=0.;
  float soak=strata*.77+.13*grain.r+.10*grain.b;
  float dirt=.68+.26*strata+.16*grain.r;
  if(layer<.999){
    float scale=hardKind==2.?.39:(hardKind==0.||hardKind==7.?.96:.59);
    bool world=hardKind==0.||hardKind>5.5&&hardKind<7.5;
    tile(hardKind,(world?ground:here)*scale,(world?gx:mx)*scale,(world?gy:my)*scale);
    // Loose ground fills the dark joints first and leaves the tops of the stones free.
    joints=clamp((.30-dot(blockColor,vec3(.333)))*3.,-.5,.5);
    hardFilm=clamp(rain*1.4+soak*.7-.49,0.,1.);
    hardLiquid=smoothstep(.70,.81,soak+rain*.34+.13*(1.-smoothstep(.04,.74,edge)));
    if(hardKind==7.){ hardFilm=1.; hardLiquid=.40+.60*smoothstep(.26,.64,soak); }
    if(world&&hardKind!=6.) blockRelief.xy=turned*blockRelief.xy;
    // Dry asphalt is grey, wet asphalt nearly black.
    if(hardKind==0.||hardKind==7.) blockColor*=mix(.90,.66,min(1.,hardFilm*1.6));
#ifdef PIPES
    if(pipeAt.y>0.&&pipeLamp[int(pipeAt.w+.5)].w>.5&&hardKind!=6.&&pipeQ>-.46&&pipeQ<pipeAt.y+.46){
      // The lower half of the pipe: the same rings of concrete, silt and water in the middle.
      tile(9.,here*.40,mx*.40,my*.40);
      float turn=mod(pipeQ+1.,2.)-1.,by=abs(turn),off=abs(here.x);
      float gap=1.-smoothstep(.013,.013+max(.01,pixel),by);
      float mould=fract(sin(floor((pipeQ+80.)*.5)*12.9898)*43758.5453);
      vec2 run=texture2D(rallyNoise,vec2(pipeQ*.43,off*.05)).gr;
      float streak=smoothstep(.45,.75,run.x*.8+run.y*.2+.12*exp(-by*5.));
      float silt=1.-smoothstep(.35,1.7,off+(weather.g-.5)*1.5);
      float water=1.-smoothstep(.20,.36,off+(weather.r-.5)*.55+(grain.r-.5)*.12);
      blockColor*=vec3(.80,.77,.70)*(.84+.3*mould)*(.80+.4*weather.g);
      blockColor*=(1.-.45*streak)*mix(vec3(1.),vec3(.40,.36,.29),silt)*(1.-.7*gap);
      float moss=smoothstep(.46,.78,smoothstep(1.5,.1,edge)*.62+(grain.g-.5)*.8+(weather.b-.5)*.7);
      blockColor=mix(blockColor,vec3(.085,.115,.030)*(.6+.8*grain.r),moss*.9);
      blockRelief.x*=.8;
      blockRelief.y+=clamp(turn*24.,-1.,1.)*(1.-smoothstep(.0,.05,by))*.7;
      hardFilm=clamp(.30+.5*streak+.5*silt-.6*moss,0.,1.);
      hardLiquid=water;
    }
#endif
    if(hardKind==6.){
      // Clear ice over dark water: cracks lie deep, frost and scratches on top.
      vec3 look=normalize(vSite-cameraPosition);
      vec2 st=ground*.31;
      vec2 sink=look.xz/max(.35,-look.y)*.31;
      vec3 top=textureGrad(soilB,st,gx*.31,gy*.31).rgb;
      float deep=textureGrad(soilB,st+sink*.05,gx*.31,gy*.31).r;
      float face=textureGrad(soilB,st+sink*.004,gx*.31,gy*.31).r;
      float frost=smoothstep(.34,.86,top.g+(weather.g-.5)*.9-.1);
      blockColor=mix(vec3(.020,.075,.105),vec3(.075,.20,.255),weather.r*.8+top.g*.35);
      blockColor+=vec3(.30,.46,.52)*deep*deep*.75;
      blockColor=mix(blockColor,vec3(.80,.89,.95),smoothstep(.35,1.,face)*.75);
      blockColor=mix(blockColor,vec3(.58,.70,.77),frost*.52);
      blockColor+=vec3(.32,.38,.40)*top.b*.55;
      // Wheels scratch it white and dull. Snow from the wheels lies on top.
      float scratch=min(1.,worked*(.62+.7*grain.g));
      blockColor=mix(blockColor,vec3(.82,.90,.96),scratch*.9);
      float powder=smoothstep(.18,.7,carried+(grain.r-.5)*.5);
      blockColor=mix(blockColor,vec3(.88,.92,.98),powder*.9);
      float dull=max(max(frost*.62,scratch*.85),max(powder,face*.7));
      hardFilm=1.-.8*dull;
      hardLiquid=(.93+.07*soak)*(1.-dull);
      blockRelief=vec3((top.bg-.5)*.03*(1.-dull)+(grain.gb-.5)*.22*max(scratch,powder),mix(.07,.62,dull));
      blockColor*=1./max(.5,dirt);
    } else {
      if(joint<.06){
        // A row of border stones lies between two pavings.
        float strip=1.-smoothstep(.032,.032+max(.003,pixel),joint);
        float gap=1.-smoothstep(.0,.004+pixel*.6,abs(joint-.034));
        float across=abs(here.x*3.1-floor(here.x*3.1)-.5)*.32;
        gap=max(gap,strip*smoothstep(.157-pixel*.6,.1595,across));
        blockColor=mix(blockColor,vec3(.21,.20,.185)*(.7+.6*grain.g),strip);
        blockRelief=mix(blockRelief,vec3((grain.gb-.5)*.3,.82),strip);
        blockColor*=1.-.7*gap;
      }
      // Rubber, water and dirt that wheels leave behind. Rubber sits on the tops of the stones.
      // On a wet road the wheels push the water aside: their line does not shine.
      float rubber=(1.-(1.-worked)*(1.-worked))*(.90+.4*(grain.g-.5));
      rubber=clamp(rubber+.35*rubber*(1.-rubber)*(1.-smoothstep(-.1,.25,joints)),0.,1.);
      blockColor=mix(blockColor,vec3(.012,.0115,.012),rubber*.94);
      hardFilm*=1.-.8*rubber;
      hardLiquid*=1.-.6*rubber;
      blockRelief.xy*=1.-.35*rubber;
      float smear=smoothstep(.12,.62,carried+(grain.r-.5)*.34);
      blockColor=mix(blockColor,soilTint*(.62+.6*grain.b),smear*.86);
      hardFilm=max(hardFilm,damp*(1.-.4*smear));
      hardLiquid=max(hardLiquid*(1.-.7*smear),smoothstep(.62,1.,damp)*.35);
      blockRelief.xy*=1.-.5*smear;
    }
#ifdef SNOWY
    if(hardKind!=6.){
      // Close to the snow the stones are wet, and the wind leaves some powder on them.
      float close=max(beside,worn);
      hardFilm=max(hardFilm,smoothstep(.25,.8,close+(grain.r-.5)*.5)*.85);
      hardLiquid=max(hardLiquid,smoothstep(.55,1.1,close+(weather.r-.5)*.7)*snowThaw);
      float dust=smoothstep(.62,1.05,close*.85+(grain.g-.5)*1.1+(weather.g-.5)*.5)*(1.-worn*.6);
      blockColor=mix(blockColor,vec3(.80,.82,.84)*(1./max(.5,dirt)),dust*.8*(1.-.5*snowThaw));
      hardFilm*=1.-dust*.7;
    }
#endif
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
  glint=0.;
  layer=clamp(layer+3.6*layer*(1.-layer)*joints,0.,1.);
  if(layer>.001){
    float softFilm=0.,softLiquid=0.;
    float pack=min(1.,worked*1.15);
    vec3 soil;
    if(softKind==3.){
      soil=textureGrad(soilB,ground*.4545,gx*.4545,gy*.4545).rgb;
      float high=soil.b*.6+strata*.55-.1;
      blockColor=mix(vec3(.46,.315,.175),vec3(.80,.61,.385),clamp(high,0.,1.));
      blockColor*=.90+.2*grain.r;
      // Wheels turn the damp sand up.
      blockColor*=mix(vec3(1.),vec3(.70,.66,.62),pack*.8);
      blockRelief.z=.93;
      sunk=clamp(sunk*46.,0.,1.);
    } else if(softKind==4.){
      soil=textureGrad(soilA,ground*.4545,gx*.4545,gy*.4545).rgb;
      // Height above the water in millimetres. Tracks fill up where the ground is low.
      float high=(soil.b-.5)*30.+(weather.r*.62+weather.g*.38-.5)*74.+15.
        -(sunk*1000.+farTrack.r*(1.-fine)*9.)-10.*rain;
      softLiquid=1.-smoothstep(-1.6,1.1,high);
      float wet=1.-smoothstep(-2.,34.,high);
      wet=max(wet,pack*.72);
      blockColor=mix(mudDry*(.72+.62*soil.b),mudWet*(.75+.6*soil.b),wet)*(.86+.3*grain.b);
      blockColor=mix(blockColor,mudWet*.62,(1.-exp(min(0.,high)*.09))*softLiquid);
      blockRelief.z=mix(.86,.30,wet*wet);
      softFilm=.95*smoothstep(.35,1.,wet);
      sunk=clamp(sunk*38.,0.,1.)*(1.-softLiquid);
    } else {
      soil=textureGrad(soilA,ground*.4167,gx*.4167,gy*.4167).rgb;
#ifdef SNOWY
      vec3 small=textureGrad(soilA,ground.yx*1.31,gx.yx*1.31,gy.yx*1.31).rgb;
      float nearBy=1.-smoothstep(.006,.03,length(gx)+length(gy));
      pack=max(smoothstep(.04,.62,worked)*pressed0,farTrack.r*(1.-fine)*.9);
      float crumbs=snowState.w*fine;
      soil.b=mix(soil.b,small.b,.4*nearBy+.35*crumbs);
      // In the thaw the ruts fill with grey slush and water.
      float slush=clamp(snowThaw*(.30+1.15*pack)+(weather.r-.5)*.5*snowThaw-.12,0.,1.)*(1.-.5*crumbs);
      softLiquid=smoothstep(.42,.72,snowThaw*pack+(weather.g-.5)*.4+(.5-soil.b)*.3-.05)*pack;
      blockColor=snowTone(soil.b,pack*(1.-.8*crumbs),slush)*(1.+.07*crumbs);
      blockColor=mix(blockColor,vec3(.075,.085,.09),softLiquid*.75);
      // Dirt of the tires in old ruts.
      blockColor*=1.-.16*pack*smoothstep(.3,.8,track.a+(grain.b-.5)*.4);
      blockRelief.z=mix(.88,.50,pack*(1.-.7*crumbs));
      softFilm=max(.45*pack*smoothstep(.35,.8,strata+.3*pack),slush*.9);
      snowState.x=pack;
      snowState.y=relief;
      snowState.z=max(sunk*.75,smoothstep(.45,.1,soil.b)*.4);
      glint=0.;
      vec2 fineSlope=(soil.xy*2.-1.)*.75*(1.-.62*pack)+(small.yx*2.-1.)*(.30+.35*crumbs)*nearBy*(1.-.5*pack);
      // The grain goes into the light of the snow, the base only carries the large shape.
      vec2 fall=lean+turned*fineSlope;
      snowBase=normalize(up+clamp(lean.x*.55,-.8,.8)*acrossRoad+clamp(lean.y*.55,-.8,.8)*alongRoad);
      snowNormal=normalize(up+fall.x*acrossRoad+fall.y*alongRoad);
      snowPart=layer*(1.-softLiquid);
      soil.xy=vec2(.5);
      lean*=.55*(1.-snowPart)+.45;
      relief=0.;
      sunk=0.;
#else
      blockColor=mix(vec3(.60,.70,.86),vec3(.93,.955,1.),clamp(soil.b*.55+strata*.62,0.,1.));
      blockColor*=mix(vec3(1.),vec3(.77,.85,.955),pack*.75);
      blockRelief.z=mix(.82,.62,pack);
      glint=1.-pack*.6;
      sunk=clamp(sunk*34.,0.,1.);
#endif
    }
    blockRelief.xy=turned*(soil.xy*2.-1.)*(1.-.72*pack)*(1.-softLiquid);
    blockColor*=mix(vec3(1.),softKind==5.?vec3(.66,.77,.95):vec3(.60),relief);
    blockColor*=mix(vec3(1.),softKind==5.?vec3(.80,.87,.97):vec3(.72),sunk);
#ifndef SNOWY
    blockColor*=mix(.72,1.,smoothstep(.0,.35,edge));
#endif
    blockRelief.xy+=softLiquid*(grain.gb-.5)*.03;
    blockRelief.z=mix(blockRelief.z,.09+.05*grain.r,softLiquid);
    lean*=1.-softLiquid;
#ifdef SNOWY
    blockColor=mix(hardColor,blockColor,layer);
#else
    blockColor=mix(hardColor*mix(1.,.72,min(1.,softness*3.)),blockColor,layer);
#endif
    blockRelief=mix(hardRelief,blockRelief,layer);
    film=mix(hardFilm,softFilm,layer);
    liquid=mix(hardLiquid,softLiquid,layer);
  }
  blockKind=layer>.5?softKind:hardKind;
#if DETAIL > 2
  // Resolve surface grain only where the camera can see individual chips.
  // World-anchored gradients keep it from sparkling through long bends.
  float closeGrain=1.-smoothstep(.005,.031,max(length(gx),length(gy)));
  if(closeGrain>.001) {
    vec3 chip=textureGrad(rallyNoise,ground*2.31,gx*2.31,gy*2.31).rgb;
    vec2 pore=chip.gb-.5;
    float crest=smoothstep(.58,.76,chip.r*.64+chip.g*.36);
    float cut=smoothstep(.48,.7,chip.b-.22*chip.g+.16*grain.g);
    float dry=(1.-liquid)*(1.-.75*film);
    float hardDetail=closeGrain*(1.-layer);
    if(hardKind==2.) {
      // Timber: fibres follow the grain of the boards. Wet fibres darken first.
      vec2 warp=vec2(here.x*.21,here.y*3.64+.028*grain.r);
      float strand=textureGrad(rallyNoise,warp,mx*vec2(.21,3.64),my*vec2(.21,3.64)).g-.5;
      blockColor*=1.+strand*hardDetail*(.33+.12*film);
      blockRelief.y+=strand*hardDetail*dry*.12;
    } else if(hardKind==6.) {
      // Short white score lines in the wheel path over the deeper blue ice.
      float line=textureGrad(rallyNoise,here*vec2(4.12,.17),mx*vec2(4.12,.17),my*vec2(4.12,.17)).r;
      float nick=smoothstep(.58,.73,line+.16*chip.g)*worked*hardDetail;
      blockColor=mix(blockColor,vec3(.71,.88,.96),nick*.52);
      blockRelief.z+=.16*nick;
    } else {
      // Stone and brick collect road grit in the joints. Asphalt shows
      // lighter chips in the aggregate and dark pits where rubber sticks.
      float mineral=(hardKind==1.||hardKind==8.)?1.:.72;
      float pitting=(crest-.7*cut-.12)*mineral*hardDetail;
      blockColor*=1.+.26*pitting*(1.-.5*worked);
      blockRelief.xy+=pore*dry*.12*mineral*hardDetail;
      blockRelief.z+=.085*pitting*dry;
    }
    if(layer>.002) {
      float softDetail=closeGrain*layer*dry;
      if(softKind==3.) {
        // Wind combs low ridges in loose sand. Tread flattens them.
        float drift=sin(dot(ground,vec2(14.,31.))+weather.b*5.1+grain.r*.52);
        blockColor*=1.+(.053*drift*(1.-worked)+.14*(chip.r-.5))*softDetail;
        blockRelief.y+=.054*drift*softDetail*(1.-worked);
      } else if(softKind==4.) {
        blockRelief.xy+=pore*.23*softDetail;
        blockColor*=1.+.19*(crest-cut)*softDetail;
      } else {
        // Packed snow: shaded crumbs on the sides of the rut.
        blockColor*=1.+.095*(chip.b-.5)*softDetail;
        glint+=softDetail*.35*(1.-worked);
      }
    }
  }
#endif
  float finish=min(s,courseLength-s);
  if(finish<.285){
    float sq=mod(floor(here.x/.184)+floor((s>.5*courseLength?s-courseLength:s)/.184+.5),2.);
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
#if DETAIL > 2
    // Secondary wave from a different drop. Overlapping troughs interrupt
    // the reflection naturally instead of making a fixed grain on puddles.
    vec2 smallCell=ground*4.1+vec2(.371,.529);
    vec3 jitter=texture2D(rallyNoise,(floor(smallCell)+.5)*.047).rgb;
    float life=fract(rainTime*1.97+4.2*jitter.g);
    vec2 pos=fract(smallCell)-.5-(jitter.rb-.5)*.32;
    float ring2=length(pos)-life*.31;
    float wave=(1.-smoothstep(.008,.051,abs(ring2)))*sin(ring2*82.);
    blockRelief.xy+=normalize(pos+vec2(.0001))*wave*.088*(1.-life)*liquid*closeGrain;
#endif
  }
  blockRelief.z=clamp(blockRelief.z,.086,.98);
`

const NORMAL = `
  vec3 bump=normalize(vec3(blockRelief.xy+lean,sqrt(max(.002,1.-dot(blockRelief.xy,blockRelief.xy)))));
  normal=normalize(tbn*bump);
#ifdef SNOWY
  if(snowPart>.004) normal=normalize(mix(normal,normalize((viewMatrix*vec4(snowBase,0.)).xyz),snowPart));
#if DETAIL > 0
  // Write the depth of the snow that is seen, so that wheels stand inside their ruts.
  gl_FragDepth=gl_FragCoord.z;
  if(snowSink!=0.){
    float z=min(-.05,snowSink*normalize(vViewPosition).z-vViewPosition.z);
    gl_FragDepth=clamp((vLift.y*z+vLift.z)/-z*.5+.5,0.,1.);
  }
#endif
#endif
`

const LIGHT = `
#ifdef SNOWY
  if(snowPart>.004) snowLight(outgoingLight,reflectedLight.directDiffuse,reflectedLight.indirectDiffuse,
    diffuseColor.rgb,solar,normalize(cameraPosition-vSite),length(fwidth(vSite)));
#endif
  vec3 worldN=transformDirectionByInverseViewMatrix(normal,viewMatrix);
  vec3 eye=normalize(cameraPosition-vSite);
  vec3 reflected=reflect(-eye,worldN);
  float rim=1.-clamp(dot(eye,worldN),0.,1.);
  float fresnel=.032+.85*pow(rim,4.);
  float sheen=clamp(.24*film+.88*liquid,0.,1.);
#ifdef PIPES
  // Under the roof little of the sky is left. The lamps of the tunnel take its place.
  vec3 pipeShine=vec3(0.),pipeGlow=vec3(0.);
  if(pipeAt.y>0.){
    float open=mix(1.,.12+.88*pipeSky(pipeQ,pipeAt.y),pipeIn);
    outgoingLight*=open;
    pipeGlow=pipeLamps(vSite,worldN,eye,pipeQ,pipeAt,mix(14.,240.,liquid),pipeShine)+pipeTone*.045*pipeIn;
    outgoingLight+=diffuseColor.rgb*pipeGlow;
  }
#endif
  vec3 sky=lightSky*(.41+.38*max(0.,reflected.y));
  sky+=vec3(.68,.32,.13)*pow(max(0.,dot(reflected,solar)),24.);
#ifdef PIPES
  sky=mix(sky,pipeTone*.055+lightSky*.2*pipeSky(pipeQ,max(1.,pipeAt.y)),pipeIn);
#endif
  if(mirror>.5) {
    vec4 mirrorCoord=projectionToPool*vec4(vSite,1.);
    vec2 reflUV=mirrorCoord.xy/mirrorCoord.w*.5+.5;
    reflUV+=(blockRelief.xy+lean*.25)*.084+vec2(weather.b,weather.g)*.004-.002;
    float rimFade=smoothstep(.0,.08,min(min(reflUV.x,1.-reflUV.x),min(reflUV.y,1.-reflUV.y)));
    sky=mix(sky,texture2D(reflection,reflUV).rgb,rimFade);
  }
  outgoingLight=mix(outgoingLight,sky,min(.86,sheen*fresnel));
#ifdef PIPES
  outgoingLight+=pipeShine*sheen*(.05+.6*fresnel);
#endif
#if DETAIL > 0
  if(glint*layer>.05&&length(fwidth(vSite))<.03){
    // Single flakes catch the sun.
    vec2 flake=floor(vSite.xz*170.);
    vec3 r3=fract(sin(vec3(dot(flake,vec2(12.99,78.23)),dot(flake,vec2(39.35,11.14)),dot(flake,vec2(73.16,52.24))))*43758.55);
    float hit=pow(max(0.,dot(normalize(worldN+(r3-.5)*1.5),normalize(eye+solar))),90.);
    outgoingLight+=vec3(1.,.97,.9)*hit*step(.82,r3.x)*glint*layer*1.6;
  }
#endif
  float line=exp(-edge*8.)+.23*exp(-edge*3.);
#ifdef SNOWY
  line*=1.-snowPart;
#endif
  outgoingLight+=vec3(.36,.091,.022)*line*aspect.z*(.6+sheen);
  if(streetLights>.0) {
    float offset=vMeters.x>0.?4.76:2.2;
    float along=mod(vMeters.y-offset+2.91,5.82)-2.91;
    float reach=along*along+(edge+.36)*(edge+.36);
    float pool=1./(1.+reach*.49);
    vec3 warm=pool*pool*vec3(.53,.20,.045)*(.91+.15*weather.b);
#ifdef SNOWY
    if(snowPart>.004){
      // The lamps of this side and of the other one. Ruts turn their walls to them.
      float side=sign(here.x+.0001),along2=mod(vMeters.y-(here.x>0.?2.2:4.76)+2.91,5.82)-2.91;
      float across=edge+${POST},across2=2.*abs(here.x)+across;
      vec3 one=lampOn(across,along)*lampSide(acrossRoad*side*across-alongRoad*along);
      vec3 two=lampOn(across2,along2)*lampSide(-acrossRoad*side*across2-alongRoad*along2);
      warm=mix(warm,(one+two*smoothstep(0.,1.,edge))*diffuseColor.rgb*(1.-.4*snowState.z),snowPart);
    }
#endif
    outgoingLight+=streetLights*warm;
  }
  // The lamps in the pennants: a streak in the wet, and in the dark a soft pool around the rover.
  {
    bool wet=sheen>.02 && eye.y>.025;
    vec2 sight=normalize(eye.xz+vec2(.0001));
    float mist=weather.z-.5;
    vec3 streaks=vec3(0.),pools=vec3(0.);
    for(int i=0;i<6;i++) {
      float on=beacons[i].w;
      if(on<.01||!(wet||beaconInk[i].a>.01)) continue;
      vec3 delta=beacons[i].xyz-vSite;
      float d=dot(delta,delta),rim=max(0.,1.-d/20.);
      pools+=beaconInk[i].rgb*(on*beaconInk[i].a*rim*rim/(.6+d));
      if(!wet) continue;
      vec2 focus=delta.xz+eye.xz*delta.y/max(.025,eye.y);
      float forward=dot(focus,sight)+mist*.23;
      float across=sight.y*focus.x-sight.x*focus.y+mist*.125;
      float shine=1./(1.+across*across*216.+forward*forward*3.1);
      streaks+=beaconInk[i].rgb*(on*shine*shine);
    }
    outgoingLight+=pools*(.02+diffuseColor.rgb);
    if(wet) outgoingLight+=streaks*1.7*sheen*(.46+.76*weather.g);
  }
`

/** Colour of what the wheels carry onto hard road, by island. */
const SOILS = [
  [0.16, 0.1, 0.06],
  [0.52, 0.38, 0.22],
  [0.15, 0.085, 0.045],
  [0.86, 0.9, 0.96],
  [0.14, 0.1, 0.075],
]

/** Mud of an island, dry and wet. */
const MUDS = [
  [0.175, 0.116, 0.07, 0.068, 0.041, 0.024],
  [0.28, 0.16, 0.085, 0.11, 0.056, 0.029],
  [0.16, 0.109, 0.068, 0.063, 0.039, 0.024],
  [0.2, 0.15, 0.11, 0.08, 0.058, 0.042],
  [0.19, 0.135, 0.092, 0.075, 0.05, 0.034],
]
/** Places with a ground of their own. Wet lime is pale. */
const OWN = {
  'Lime Quarry': { soil: [0.5, 0.45, 0.36], mud: [0.42, 0.365, 0.28, 0.215, 0.18, 0.13] },
}

/** Colours of the loose ground of a circuit. */
export function earth(track) {
  const k = SOILS[track.region] ? track.region : snowy(track) ? 3 : 0
  return OWN[track.name] ?? { soil: SOILS[k], mud: MUDS[k] }
}

/** The pieces of the road shader for one stage. */
export function paving(quality, winter = false, pipes = null) {
  const pars = winter
    ? `\n#define SNOWY\n#define STEPS ${quality > 2 ? 21 : quality > 1 ? 15 : 10}
#define FIELD ${(1 / (2 * HALF)).toFixed(6)}\n#define DEEPEST ${DEEP.toFixed(3)}\n#define BED snowBed\n`
    : '\n#define BED 0.\n'
  return {
    pars:
      `\n#define DETAIL ${quality}\n` +
      pars +
      PARS +
      (pipes ? PIPE_LIGHT(...pipes) : '') +
      (winter ? SNOW_PARS : ''),
    map: MAP,
    normal: NORMAL,
    light: LIGHT,
  }
}
