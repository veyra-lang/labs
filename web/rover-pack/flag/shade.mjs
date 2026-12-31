// What the material of a rover learns for its pennant: how it bends in the wind,
// how light runs through coloured plastic and cloth. Text of a shader.
// The pennant is a part of this one material: no program and no light more.
import { REGION } from './shapes.mjs'

// flagInk   colour of the plastic                  a: 1 = the lamp runs through all colours
// flagGlow  colour of the lamp                     a: how bright it is now, 0..1
// flagWind  bend by the wind (radians a metre), height of the waves, where they are, hue of the rainbow
// flagLamp  the lamp in the frame of the rover     a: its light on the lid and the body
export const NAMES = '  uniform vec4 flagInk, flagGlow, flagWind, flagLamp;\n'

const HERE = `finish.w>${REGION - 0.5}`
/** Normals first: the sheet turns away from the mast, and its waves run outwards. */
export const NORMAL = `
  vec2 flagTurn = vec2(1.0,0.0), flagMove = vec2(0.0);
  if(${HERE}) {
    float out2 = max(0.0,-position.x), soft = finish.y;
    float bend = flagWind.x*soft*out2;
    float rows = 25.0, beat = rows*out2-flagWind.z+uv.y*7.0;
    float grow = out2/(0.05+out2);
    float high = flagWind.y*soft*soft*(0.35+1.9*out2)*grow;
    flagMove = vec2(high*sin(beat),bend);
    float a = bend+atan(high*rows*cos(beat));
    flagTurn = vec2(cos(a),sin(a));
    objectNormal.xz = vec2(objectNormal.x*flagTurn.x+objectNormal.z*flagTurn.y,objectNormal.z*flagTurn.x-objectNormal.x*flagTurn.y);
  }
`
export const PLACE = `
  if(${HERE}) {
    float out2 = max(0.0,-position.x), half2 = 0.5*flagMove.y;
    vec2 along = vec2(-cos(half2),sin(half2)), beside = vec2(sin(half2),cos(half2));
    transformed.xz = vec2(max(0.0,position.x),0.0)+along*out2+beside*flagMove.x+vec2(flagTurn.y,flagTurn.x)*position.z;
    // Cloth hangs when nothing carries it.
    transformed.y -= finish.y*finish.y*out2*out2*0.55*(1.0-min(1.0,flagWind.x*0.6));
  }
`

/** Before the names of the main function. */
export const PARS = `
  vec3 flagRainbow(float h) {
    vec3 c = clamp(abs(fract(h+vec3(0.0,0.6667,0.3333))*6.0-3.0)-1.0,0.0,1.0);
    return c*c*(3.0-2.0*c)+0.012;
  }
  // The colour of the lamp at a place of the flag.
  vec3 flagLight(float far) {
    return flagInk.a>0.5 ? flagRainbow(far*0.55-flagWind.w) : flagGlow.rgb;
  }
  // A lamp that is too bright for an eye: red turns to orange and yellow, blue to pale blue.
  vec3 flagHot(vec3 c) {
    return c+vec3(0.1,0.36,0.07)*max(c.r,max(c.g,c.b));
  }
  vec3 flagCloth(vec2 at,int stuff) {
    if(stuff==1) {
      // Four rows and six columns. Too small for a pixel they melt into one tone.
      vec2 q = vec2(at.x,at.y-0.046)/0.034, w = fwidth(q)+0.0001;
      vec2 s = clamp((abs(fract(q*0.5)-0.5)-0.25)*2.0/w,-0.5,0.5);
      return mix(vec3(0.012),flagInk.rgb,0.5+2.0*s.x*s.y);
    }
    if(stuff==2) return mix(flagInk.rgb,vec3(0.86),0.78);
    if(stuff==3) return vec3(0.006);
    if(stuff==4) return vec3(1.0,0.2,0.01);
    if(stuff==5) return flagInk.rgb*0.55+0.1;
    return flagInk.rgb;
  }
`
export const COLOUR = `
  bool pennant = region==${REGION};
  int stuff = 0;
  if(pennant) {
    region = 6;
    stuff = int(vColor.b*8.0+0.5);
    diffuseColor.rgb = flagCloth(vPrint,stuff);
  }
`
/** After the numbers of the layer: softness is not metal. */
export const LAYER = '  if(pennant) layerMetal = 0.0;\n'

/**
 * The light. The lamp sits along the mast and shines into the sheet: hot beside it, the
 * pure colour further out, and a rim that glows, as in a pane that is lit from its
 * edge. Behind it the sun shines through.
 */
export const LIGHT = `
  if(pennant) {
    float on = flagGlow.a, far = vColor.r, deep = vColor.g;
    vec3 to = normalize(vViewPosition);
    float face = abs(dot(normal,to));
    vec3 lamp = flagLight(far), hot = flagHot(lamp), all = vec3(0.0);
    float near = exp(-1.9*far), rim = 1.0-deep;
    rim *= rim;
    if(vFinish.z>0.5) {
      // A body: light from its middle, less where one looks along its skin.
      float core = face*face;
      all = mix(lamp*0.75,hot*1.9,core*core*on);
      if(stuff>2) all = diffuseColor.rgb*0.35;
    } else if(stuff==5) {
      // Behind a clear cover stands one small lamp above the other.
      float gap = 0.0115, w = max(fwidth(vPrint.y),0.0001);
      float y = (fract(vPrint.y/gap)-0.5)*gap;
      float dots = exp(-squared(y/0.0021)-squared((vPrint.x-0.002)/0.0026));
      dots = mix(0.4,dots,clamp(1.6-w/0.0032,0.0,1.0));
      all = lamp*1.1+(hot+0.25)*dots*4.0;
    } else {
      float pane = 1.0-0.5*vFinish.y;
      // Coloured in the thin rim, hot in the middle beside the lamp.
      all = lamp*(0.3+0.85*near+0.75*rim*pane)+hot*(1.5*near*near*deep*pane*on);
      if(stuff==1) all *= 0.04+0.96*dot(diffuseColor.rgb,vec3(0.3333))/max(0.02,dot(flagInk.rgb,vec3(0.3333)));
      if(stuff==2) all *= 1.2;
    }
    totalEmissiveRadiance = all*on;
    #if NUM_DIR_LIGHTS > 0
      float back = max(0.0,-dot(normal,directionalLights[0].direction));
      totalEmissiveRadiance += diffuseColor.rgb*diffuseColor.rgb*directionalLights[0].color*back*0.24*(1.0-vFinish.z);
    #endif
    // A pane that takes light on its whole face gives it back at its rim.
    totalEmissiveRadiance += diffuseColor.rgb*(0.04+(vFinish.z>0.5 ? 0.05 : 0.2*rim*(1.0-vFinish.y)));
  } else if(flagLamp.a>0.002 && region!=6) {
    vec3 n = normalize(cross(dFdx(vShell),dFdy(vShell))), way = flagLamp.xyz-vShell;
    float d = dot(way,way);
    float facing = max(0.0,0.2+0.8*dot(n,way)/sqrt(d+0.00001));
    totalEmissiveRadiance += diffuseColor.rgb*flagLight(0.3)*(flagLamp.a*facing*0.19/(0.03+d));
  }
`

// ---- the glow in the air ----
export const HALO_V = `
  uniform vec4 box; // its middle away from the mast, half as long, half as high; how far the glow reaches
  uniform vec2 turn;
  uniform float wide;
  varying vec2 at;
  varying vec2 along;
  varying vec2 size;
  void main() {
    vec3 out2 = vec3(-turn.x,0.0,turn.y);
    vec4 middle = modelViewMatrix*vec4(out2*box.x+vec3(0.0,wide,0.0),1.0);
    vec2 a = (modelViewMatrix*vec4(out2,0.0)).xy*box.y;
    float reach = box.w+length(a)+box.z;
    along = a;
    size = vec2(box.z,box.w);
    at = position.xy*2.0*reach;
    // In front of the flag, so that the flag does not cut it.
    middle.xyz *= 1.0-min(0.4,0.07/max(0.1,-middle.z));
    middle.xy += at;
    gl_Position = projectionMatrix*middle;
  }
`
export const HALO_F = `
  uniform vec4 colour;
  varying vec2 at;
  varying vec2 along;
  varying vec2 size;
  void main() {
    // Distance to the lit flag as one sees it: a line with a height.
    float t = clamp(dot(at,along)/max(0.00001,dot(along,along)),-1.0,1.0);
    vec2 q = at-along*t;
    q.y = max(0.0,abs(q.y)-size.x*0.35);
    float d = sqrt(dot(q,q)+0.0004)/size.y;
    float rest = max(0.0,1.0-d);
    float a = (0.5*exp(-d*8.0)+0.3*exp(-d*3.2))*rest*rest;
    gl_FragColor = vec4(colour.rgb*a*colour.a,0.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`
