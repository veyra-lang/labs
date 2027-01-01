// What the material of the rover learns for the kit: things that turn, carbon,
// braided hoses, hot metal and the light of the fire. Text of a shader.

import { GUARD_UV } from './belt-shield.mjs'

// rig    turns of the turbines, the fans and the engine; how far the engine shakes
// glow   heat of the nozzles, the coils and the exhaust; seconds
// flare  colour and strength of the light of the fire
// nest   the middle of the nozzles: height, depth, half width
export const NORMAL = `
  #include <beginnormal_vertex>
  int turnAxis = -1;
  mat2 turnBy = mat2(1.0);
  if(finish.w<-0.5) {
    int k = int(-finish.w-0.5);
    turnAxis = k>8 ? 3 : k%3;
    if(k<9) {
      float a = k<3 ? rig.x : k<6 ? rig.y : rig.z;
      if(turnAxis==2 && uv.x<-0.001) a = -a;
      turnBy = mat2(cos(a),sin(a),-sin(a),cos(a));
      if(turnAxis==0) objectNormal.yz = turnBy*objectNormal.yz;
      else if(turnAxis==1) objectNormal.xz = turnBy*objectNormal.xz;
      else objectNormal.xy = turnBy*objectNormal.xy;
    }
  }
`

// Two spare nose components carry the guard lifts. The same small
// displacement runs in the colour and shadow passes.
export const SLIDE = `if (uv.x == ${GUARD_UV.toFixed(1)}) transformed.y += uv.y < 0.0 ? snout.z : snout.w;`
export const TURNED = `  vFinish = finish;
  if(finish.w<-0.5) {
    if(turnAxis==0) transformed.yz = uv+turnBy*(transformed.yz-uv);
    else if(turnAxis==1) transformed.xz = uv+turnBy*(transformed.xz-uv);
    else if(turnAxis==2) transformed.xy = uv+turnBy*(transformed.xy-uv);
    else transformed += vec3(rig.w*0.4,rig.w,0.0);
    vFinish.w = 8.0;
  } else ${SLIDE}
`

export const MADE = `  float squared(float a) { return a*a; }
  // Carbon cloth: threads of 3 mm over and under each other. Far away only its colour is left.
  void made3d(int kind,vec3 at,inout vec3 colour,inout float rough) {
    vec3 n = abs(normalize(cross(dFdx(at),dFdy(at))));
    vec2 q = n.y>max(n.x,n.z) ? at.xz : n.x>n.z ? at.zy : at.xy;
    if(kind==1) {
      q /= 0.0055;
      float near = clamp(1.4-1.6*length(fwidth(q)),0.0,1.0);
      vec2 cell = floor(q);
      float over = step(0.5,fract((cell.x+cell.y)*0.25));
      vec2 f = fract(q)-0.5;
      float thread = 1.0-1.7*squared(over>0.5 ? f.x : f.y);
      colour *= mix(1.0,(0.55+1.0*over)*thread,near);
      rough += near*0.10*(over-0.5);
    } else {
      q /= 0.0024;
      float near = clamp(1.3-1.5*length(fwidth(q)),0.0,1.0);
      float weave = 0.5+0.5*sin((q.x+q.y)*3.14159)*sin((q.x-q.y)*3.14159);
      colour *= mix(0.85,0.45+0.9*weave,near);
    }
  }
  vec3 hotMetal(float code) {
    float kind = floor(-code);
    float t = fract(-code)*(kind<6.5 ? glow.x : kind<7.5 ? glow.y : glow.z);
    return vec3(2.6*t,0.62*t*t,0.09*t*t*t)*t;
  }
  vec3 fireLight(vec3 at) {
    vec3 n = normalize(cross(dFdx(at),dFdy(at)));
    vec3 to = vec3(clamp(at.x,-nest.z,nest.z),nest.x,nest.y)-at;
    float d = dot(to,to);
    float face = max(0.0,0.1+0.9*dot(n,to)/sqrt(d+1e-5));
    // The flame begins behind the mouth: the turbine itself hides it from its own outside.
    return flare.rgb*flare.a*face*0.4/(0.4+d*30.0)*d/(d+0.016)*smoothstep(-0.05,0.25,at.z);
  }
`

// crust  the material of the body (0 stock .. 4), height of the bare edge, half width of
//        the lid where its bare edge begins, the front end
// snout  the material of the nose, and where the front ends
export const SKIN = `
  if(crust.x>0.5 && (region==1 || cover) && vFinish.z==0.0) {
    vec3 facet = abs(normalize(cross(dFdx(p),dFdy(p))));
    // Distance into the bare edge: below on the walls, outside on the lid.
    float into = cover ? abs(p.x)-crust.z : crust.y-p.y;
    float fine = clamp(1.3-max(fwidth(p.z),fwidth(into))*300.0,0.0,1.0);
    float edge = smoothstep(0.0,0.0012+fwidth(into),into);
    float along = facet.z>max(facet.x,facet.y) ? p.x : p.z;
    float line = exp(-abs(into)*900.0)*fine;
    if(crust.x<1.5) {
      layerRoughness = 0.13+tooth*0.03;
      diffuseColor.rgb = pow(diffuseColor.rgb,vec3(1.1))*1.04;
      float panel = min(abs(into),abs(abs(p.z+0.02)-0.13));
      float cut = exp(-panel*1100.0)*fine;
      diffuseColor.rgb *= 1.0-0.72*cut;
      relief -= cut*0.0006;
    } else if(crust.x<2.5) {
      float brush = texture2D(roadGrain,vec2(along*0.35,into*17.0)).a-0.5;
      vec3 bare = vec3(0.62,0.64,0.66)*(0.9+0.5*brush);
      diffuseColor.rgb = mix(diffuseColor.rgb*(1.12+0.35*brush),bare,edge);
      layerMetal = mix(0.55,0.9,edge);
      layerRoughness = 0.33+0.16*brush;
      vec2 rivet = vec2((fract(along/0.026)-0.5)*0.026,into-0.009);
      float head = smoothstep(0.0036,0.0022,length(rivet))*fine;
      diffuseColor.rgb = mix(diffuseColor.rgb*(1.0-0.45*smoothstep(0.0056,0.0036,length(rivet))*fine),vec3(0.75),head);
      relief += head*0.0012;
      diffuseColor.rgb *= 1.0-0.6*line;
    } else if(crust.x<3.5) {
      vec3 cloth = vec3(1.0);
      made3d(1,p,cloth,layerRoughness);
      layerRoughness = 0.17;
      diffuseColor.rgb *= mix(vec3(0.94),cloth,0.34);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.035,0.038,0.043)*cloth,edge);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.7,0.72,0.75),line*0.8);
    } else {
      float brush = texture2D(roadGrain,vec2(along*0.6,into*9.0)).a-0.5;
      // Heat colours run in from the edge: straw, purple, blue, grey.
      float heat = into*(cover ? 13.0 : 26.0)+brush*0.3;
      vec3 tint = mix(vec3(0.62,0.42,0.15),vec3(0.36,0.13,0.36),smoothstep(0.05,0.3,heat));
      tint = mix(tint,vec3(0.1,0.24,0.52),smoothstep(0.3,0.55,heat));
      tint = mix(tint,vec3(0.3,0.25,0.21),smoothstep(0.6,1.15,heat));
      diffuseColor.rgb = mix(diffuseColor.rgb*(1.05+0.2*brush),tint*(1.0+0.3*brush),edge);
      layerMetal = mix(0.42,0.95,edge);
      layerRoughness = mix(0.42,0.3,edge)+0.1*brush;
      vec2 cell = vec2(fract((along+0.02)/0.13)-0.5,0.0)*0.13;
      float seam = exp(-abs(cell.x)*1000.0)*fine;
      vec2 bolt = vec2(abs(cell.x)-0.009,into-0.012);
      float hex = smoothstep(0.0042,0.0032,max(abs(bolt.x)*0.87+abs(bolt.y)*0.5,abs(bolt.y)))*fine;
      diffuseColor.rgb = mix(diffuseColor.rgb*(1.0-0.65*max(seam,line)),vec3(0.13,0.13,0.14),hex);
      relief += hex*0.0012-seam*0.0006;
    }
  }
  if(snout.x>0.5 && region==0 && p.z<snout.y && vFinish.z==0.0 && max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b))<0.1 && vFinish.x>0.2) {
    if(snout.x<1.5) { diffuseColor.rgb = vec3(0.05,0.055,0.062); layerRoughness = 0.36; layerMetal = 0.1; }
    else if(snout.x<2.5) {
      float brush = texture2D(roadGrain,vec2(p.x*0.4,p.y*15.0)).a-0.5;
      diffuseColor.rgb = vec3(0.5,0.52,0.54)*(0.9+0.4*brush); layerRoughness = 0.34+0.12*brush; layerMetal = 0.85;
    } else {
      diffuseColor.rgb = vec3(0.035,0.038,0.043);
      made3d(1,p,diffuseColor.rgb,layerRoughness);
      layerRoughness = 0.2; layerMetal = 0.1;
      if(snout.x>3.5) {
        // Forged carbon: chips that lie in every direction.
        float chip = texture2D(roadGrain,(p.xy+p.z*0.37)*7.3).a;
        float chip2 = texture2D(roadGrain,(p.yx+p.z*0.53)*11.0+0.31).r;
        diffuseColor.rgb = vec3(0.026,0.029,0.034)*(0.85+0.8*smoothstep(0.42,0.6,chip)*(0.4+chip2)+0.5*smoothstep(0.5,0.62,chip2));
        layerRoughness = 0.17+0.2*chip2;
      }
    }
  }
`
