// Places in the game for the parts one can see on the rover: turbines, kit, fire: [name, before, after].
import { MADE, NORMAL, SKIN, TURNED } from '../parts/shade.mjs'

export const places = [
  [
    'parts: put the kit on a rover',
    'm=um(o,r,c.material,p),y=new qt',
    'm=um(o,r,c.material,p),KT=RP.fit({root:o,lid:h,wheels:d,loadout:s,hero:t,quality:e,material:c.material,belts:()=>cm(o,r,c.material)}),y=new qt',
  ],
  [
    'parts: the kit moves with the rover',
    'c.update(T,R,E)}let w=!1;function A(){w||(w=!0,',
    'c.update(T,R,E),KT.update(T,R,E)}let w=!1;function A(){w||(w=!0,KT.dispose(),',
  ],
  ['parts: the kit of a rover', 'return v({}),{root:o,', 'return v({}),{root:o,kit:KT,'],
  [
    'parts: after the finish the camera stands where no rival is in the way',
    'let Y=b.d<-.25?1:-1;',
    'let Y=RP.side(b,C,b.d<-.25?1:-1);',
  ],
  [
    'parts: rubber belts',
    'p=s.tires===3?cm(o,r,c.material):null',
    'p=RP.belted(s)?cm(o,r,c.material):null',
  ],
  [
    'parts: tires and legs',
    'let s=new an(CM(t,e.tires),i,6),r=new an(IM(t,e),i,6);',
    'let s=new an(RP.tire(t,e)??CM(t,e.tires),i,6),r=new an(RP.leg(t,e)??IM(t,e),i,6);',
  ],
  [
    'parts: where a leg is held',
    'ah.elements[5]=Math.max(.32,1-f/.133),ah.setPosition(0,.238,u)',
    'RP.hold(ah,r,f,u)',
  ],
  [
    'parts: what the material knows about the kit',
    'tread:{value:s},arch:{value:r}})',
    'tread:{value:s},arch:{value:r},...(a.userData.rig??=RP.rig())})',
  ],
  [
    'parts: names in the shader',
    '  uniform vec4 arch[6];\n`,OM=',
    '  uniform vec4 arch[6];\n  uniform vec4 rig, glow, flare, nest, crust, snout;\n`,TN=`' +
      NORMAL +
      '`,OM=',
  ],
  [
    'parts: things that turn, their light',
    '+l.vertexShader.replace("#include <begin_vertex>",OM)',
    '+l.vertexShader.replace("#include <beginnormal_vertex>",TN).replace("#include <begin_vertex>",OM)',
  ],
  ['parts: things that turn', '  vFinish = finish;\n', TURNED],
  [
    'parts: mud on the arches only',
    'if(finish.w>=11.0) {',
    'if(finish.w>=11.0 && finish.w<18.0) {',
  ],
  [
    'parts: carbon and braid',
    '  int region = int(vFinish.w+0.5);\n  float layerRoughness = vFinish.x;\n  float layerMetal = vFinish.y;\n',
    '  int region = int(vFinish.w+0.5);\n  int made = region-20;\n  if(made>=0) region=8;\n  float layerRoughness = vFinish.x;\n  float layerMetal = vFinish.y;\n  if(made>=0) made3d(made,p,diffuseColor.rgb,layerRoughness);\n',
  ],
  ['parts: how carbon looks', '  float squared(float a) { return a*a; }\n', MADE],
  [
    'parts: what the body is made of',
    '  vec3 soil = vec3(0.0);\n  if (incident.z>0.0) {\n',
    SKIN + '  vec3 soil = vec3(0.0);\n  if (incident.z>0.0) {\n',
  ],
  [
    'parts: hot metal',
    '  if(vFinish.z < -0.5) {\n',
    '  if(vFinish.z < -5.5) totalEmissiveRadiance = hotMetal(vFinish.z);\n  else if(vFinish.z < -0.5) {\n',
  ],
  [
    'parts: light of the fire',
    '  totalEmissiveRadiance *= 1.0 - 0.86*max(snow,dirt);\n',
    '  totalEmissiveRadiance *= 1.0 - 0.86*max(snow,dirt);\n  if(flare.a>0.002) totalEmissiveRadiance += diffuseColor.rgb*fireLight(vShell);\n',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = 'parts3d:{Data:zn,leg:IM},'
