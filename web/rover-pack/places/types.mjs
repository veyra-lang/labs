// Places in the game for kinds of rovers: [name, before, after].
import { FACES } from '../kinds/faces.mjs'

export const places = [
  // ---- the model ----
  [
    'types: the body',
    'l(Jp(r,s),"Chassis, optics and cargo tub")',
    'l(RP.types.tub(r,s)??Jp(r,s),"Chassis, optics and cargo tub")',
  ],
  [
    'types: the lid',
    'h=l(jp(r,s),"Hinged cover and number plate")',
    'h=l(RP.types.lid(r)??jp(r,s),"Hinged cover and number plate")',
  ],
  [
    'types: the struts of the lid',
    'u=r?fm(o,h,r,c.material):null',
    'u=r&&!RP.types.now?fm(o,h,r,c.material):null',
  ],
  ['types: the parcel', 'f=l(Kp(r),', 'f=l(RP.types.parcel(r)??Kp(r),'],
  [
    'types: wheels and legs',
    'function tm(n,e,t,i){',
    'function tm(n,e,t,i){let KW=RP.types.wheels(n,e,t,i);if(KW)return KW;',
  ],
  [
    'types: belts',
    'function cm(n,e,t){',
    'function cm(n,e,t){let KB=RP.types.belts(n,e,t,cm);if(KB)return KB;',
  ],
  [
    'types: the places of a kind',
    'b(i);function v(T,R=0,E=0){',
    'b(i);let KD=RP.types.dress({root:o,material:c.material});function v(T,R=0,E=0){T=KD.pose(T,R);',
  ],
  [
    'types: where the lid turns',
    'h.position.copy(dm).sub(M.copy(dm)',
    'h.position.copy(KD.hinge).sub(M.copy(KD.hinge)',
  ],
  ['types: the middle of a loose lid', 'M.copy(ZM)', 'M.copy(KD.middle)'],
  [
    'types: the rover of a ghost',
    'r=dh({loadout:t,quality:0,hero:!1});r.root.name="Best lap"',
    'r=dh({loadout:RP.types.ghost(t),quality:0,hero:!1});r.root.name="Best lap"',
  ],
  [
    'types: the camera on the roof',
    'n.position.copy(s).addScaledVector(t,-.36),n.position.y+=(L?.828:.795)+W',
    'n.position.copy(s).addScaledVector(t,-RP.types.seat(R)[0]),n.position.y+=(L?.033:0)+RP.types.seat(R)[1]+W',
  ],
  [
    'types: light of the pennant on the road',
    'let a=-.25+(o.mastX||0)*.8564516129032259,c=-.076+(o.mastZ||0)*(.531/.62),l=.595+',
    'let KP=RP.types.foot(r),a=KP[0]+(o.mastX||0)*.8564516129032259,c=KP[2]+(o.mastZ||0)*(.531/.62),l=KP[1]+',
  ],
  // ---- dirt ----
  [
    'types: dirt on other wheels',
    'let s=[8,17,29,39][e],',
    'let KC=n.userData.mud=RP.types.dirt(),s=KC.arches?[8,17,29,39][e]:0,',
  ],
  [
    'types: axles of the wheels in the dirt',
    'C=E%2,N=C?1:-1,V=os[E>>1],k=',
    'C=E%2,N=C?1:-1,V=KC.axles[E>>1],k=',
  ],
  ['types: dirt under a raised body', 'Ue=.224+.026*Le', 'Ue=KC.up+.224+.026*Le'],
  [
    'types: what falls off a wheel',
    'V.origin.set(L*(.245+x()*.021),q?.105+(A.travel||0)+B:.235,os[v>>1]+G)',
    'V.origin.set(L*(KC.x+.041+x()*.021),q?KC.y+(A.travel||0)+B:.235+KC.up,KC.axles[v>>1]+G)',
  ],
  ['types: no arches to freeze', 'f=e?new lt(YM(e),t):null', 'f=e&&KC.arches?new lt(YM(e),t):null'],
  [
    'types: lumps around other wheels',
    'De=.105+(L.travel||0)+.102*Math.cos(Y),le=V+.102*Math.sin(Y)',
    'De=KC.y+(L.travel||0)+KC.r*Math.cos(Y),le=V+KC.r*Math.sin(Y)',
  ],
  ['types: lumps on other tires', 'M(N*(.204+ce.lateral*.064)', 'M(N*(KC.x+ce.lateral*.064)'],
  // ---- the material ----
  [
    'types: names in the shader',
    'uniform vec4 incident;\n',
    'uniform vec4 incident;\n  uniform vec4 kindAxles, kindLight, kindBody, kindLook;\n',
  ],
  [
    'types: what the material knows about the kind',
    'incident:{value:i},',
    'incident:{value:i},...(a.userData.kind??=RP.types.look()),',
  ],
  [
    'types: a head turns on its neck',
    '  vTire = vec4(0.0);\n',
    '  vTire = vec4(0.0);\n  if(finish.w > 17.5 && finish.w < 19.5) {\n    if(kindBody.w != 0.0) {\n      float turned = kindLook.x*0.42;\n      vec2 arm = transformed.xz-vec2(0.0,kindBody.w);\n      transformed.xz = vec2(0.0,kindBody.w)+vec2(arm.x*cos(turned)-arm.y*sin(turned),arm.x*sin(turned)+arm.y*cos(turned));\n    }\n    if(finish.w < 18.5) vFinish.w = 8.0;\n  }\n',
  ],
  [
    'types: a tire is flat where it stands',
    '-dot(transformed,up)-0.105+',
    '-dot(transformed,up)-kindBody.y+',
  ],
  [
    'types: dirt behind each axle',
    'float wheelZ = float(axle-1)*0.286;',
    'float wheelZ = kindAxles[axle];',
  ],
  ['types: dirt on the back', 'float(axle == 2)', 'float(axle == int(kindAxles.w))'],
  [
    'types: seams of the usual body',
    'diffuseColor.rgb *= 1.0-shade;',
    'diffuseColor.rgb *= 1.0-shade*kindBody.x;',
  ],
  [
    'types: shade in the arches',
    'smoothstep(0.15,0.212,vShell.y)',
    'kindBody.z*smoothstep(0.15,0.212,vShell.y)',
  ],
  [
    'types: light around the usual headlights',
    'if(body && p.z < -0.384) {',
    'if(kindBody.x > 0.5 && body && p.z < -0.384) {',
  ],
  [
    'types: light around the brake light',
    'if(body && p.z > 0.361) {',
    // Everything in there is written for the usual body: move the point to it.
    'if(body && p.z > kindLight.y) { vec3 own = p; vec3 p = vec3(abs(own.x)-kindLight.z+0.166,own.y-kindLight.x+0.549,own.z);',
  ],
  [
    'types: how a face is drawn',
    '  vec3 reliefNormal(vec3 pos,vec3 n,float h) {\n',
    FACES + '  vec3 reliefNormal(vec3 pos,vec3 n,float h) {\n',
  ],
  [
    'types: a face',
    '  int region = int(vFinish.w+0.5);\n',
    '  int region = int(vFinish.w+0.5);\n  bool face = region == 19;\n  vec2 faceEdge = fwidth(vPrint);\n  vec3 faceLight = vec3(0.0);\n  if(face) { region = 8; faceLight = drawFace(vPrint,faceEdge,int(vFinish.z+0.5),diffuseColor.rgb); }\n',
  ],
  [
    'types: a face shines',
    '  totalEmissiveRadiance *= 1.0 - 0.86*max(snow,dirt);\n',
    '  if(face) totalEmissiveRadiance = faceLight;\n  totalEmissiveRadiance *= 1.0 - 0.86*max(snow,dirt);\n',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = 'types3d:{Build:fn,ink:et,lens:Ca,bolt:go,tire:CM},'
