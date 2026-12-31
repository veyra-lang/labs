// Places in the game for the pennant: [name, before, after].
import { COLOUR, LAYER, LIGHT, NAMES, NORMAL, PARS, PLACE } from '../flag/shade.mjs'

export const places = [
  ['flag: the mast knows the rover', 'function nm(n,e,t){', 'function nm(n,e,t,KF){'],
  ['flag: which rover', 'x=nm(o,r,c.material)', 'x=nm(o,r,c.material,s)'],
  ['flag: the pennant itself', 'a=new lt(UM(e),t);', 'KH=RP.flag.hang(n,o,e,t,KF),a=KH.head;'],
  ['flag: its glow', 'let c=e?FM(a):null;', 'let c=KH.dispose;'],
  [
    'flag: where it is',
    'b.mastTwist&&a.rotateY(-b.mastTwist),l.needsUpdate=',
    'KH.pose(b),l.needsUpdate=',
  ],
  [
    'flag: the one of a ghost',
    'r=dh({loadout:RP.types.ghost(t),',
    'r=dh({loadout:RP.flag.ghost(RP.types.ghost(t)),',
  ],
  [
    'flag: colours for the road',
    'beacons:{value:Array.from({length:6},()=>new st(0,0,0,0))}',
    'beacons:{value:Array.from({length:6},()=>new st(0,0,0,0))},beaconInk:{value:Array.from({length:6},()=>new st(0,0,0,0))}',
  ],
  [
    'flag: light on the road',
    'n.recordTreads(e,t);let s=n.roadUniforms.beacons.value;',
    'n.recordTreads(e,t);if(RP.flag.road(n,e,i))return;let s=n.roadUniforms.beacons.value;',
  ],
  [
    'flag: the clock of a race',
    'RP.pit.race(Te,it,gt);',
    'RP.flag.frame(Te,at);RP.pit.race(Te,it,gt);',
  ],
  // ---- the material of a rover ----
  [
    'flag: numbers for the shader',
    '...(a.userData.rig??=RP.rig())',
    '...(a.userData.rig??=RP.rig()),...(a.userData.flag??=RP.flag.look())',
  ],
  [
    'flag: names in the shader',
    '  uniform vec4 rig, glow, flare, nest, crust, snout;\n',
    '  uniform vec4 rig, glow, flare, nest, crust, snout;\n' + NAMES,
  ],
  ['flag: wind on the normals', '`,OM=`', NORMAL + '`,OM=`'],
  ['flag: wind', '  vPrint = uv;\n', PLACE + '  vPrint = uv;\n'],
  [
    'flag: how it looks',
    '  float inkOf(float d,float w) {',
    PARS + '  float inkOf(float d,float w) {',
  ],
  ['flag: colour', '  bool face = region == 19;\n', COLOUR + '  bool face = region == 19;\n'],
  [
    'flag: soft is not metal',
    '  float layerMetal = vFinish.y;\n',
    '  float layerMetal = vFinish.y;\n' + LAYER,
  ],
  [
    'flag: no grain on it',
    '  float tooth = grain.r-0.5;\n',
    '  float tooth = pennant ? 0.0 : grain.r-0.5;\n',
  ],
  [
    'flag: rain runs off it without dark drops',
    'float drops = smoothstep(0.23,0.58,grain.g) * soil.b;',
    'float drops = pennant ? 0.0 : smoothstep(0.23,0.58,grain.g) * soil.b;',
  ],
  [
    'flag: light',
    '  if(face) totalEmissiveRadiance = faceLight;\n',
    '  if(face) totalEmissiveRadiance = faceLight;\n' + LIGHT,
  ],
  [
    'flag: no signal colours over it',
    'if (region==6 && abs(vFinish.z)>0.1) {',
    'if (region==6 && !pennant && abs(vFinish.z)>0.1) {',
  ],
]
