// Places in the game for light and shadow: how things stand on the ground, reflections, edges, the final picture: [name, before, after].
import { GRAIN, TENT } from '../light/filter.mjs'

export const places = [
  ['shadows: a soft edge without grain', GRAIN, TENT],
  // The film curve turned everything below 2 % into black. Shade keeps its shapes now.
  [
    'picture: shade is dark, not black',
    'color *= toneMappingExposure / 0.6;',
    'color *= toneMappingExposure / 0.6;color *= 1.0 + 0.0183 / ( dot( max( color, vec3( 0.0 ) ), vec3( 0.2126, 0.7152, 0.0722 ) ) + 0.0075 );',
  ],
  // ---- how rovers stand ----
  ['stand: the ground under a rover', 'g=am(o,r),', 'g=RP.contact(o,r),'],
  [
    'stand: tires on the road that is drawn',
    'f=l?.travel??0;Pa.position.set(',
    'f=(l?.travel??0)+(l?.rest??-.003);Pa.position.set(',
  ],
  [
    'stand: rubber belts on the road that is drawn',
    'c[m]=.105+(h.wheels?.[u+2*m]?.travel||0)',
    'c[m]=.105+(h.wheels?.[u+2*m]?.travel||0)+(h.wheels?.[u+2*m]?.rest??0)',
  ],
  ['stand: a loaded tire is flat below', 'x?.load??1);let S=', 'x?.flat??x?.load??1);let S='],
  ['stand: how flat a tire gets', 'min(2.0,vTire.w)*0.0015', 'min(8.0,vTire.w)*0.0015'],
  [
    'stand: before the rovers are placed',
    'for(let Ce=0;Ce<d.length;Ce++)d[Ce].root.visible=',
    'RP.stand(Te,de,pe);for(let Ce=0;Ce<d.length;Ce++)d[Ce].root.visible=',
  ],
  [
    'light: the material of a rover',
    'return a.addEventListener("dispose",o.dispose),{material:a,update:c}',
    'return RP.skin(a),a.addEventListener("dispose",o.dispose),{material:a,update:c}',
  ],
  // ---- wet roads ----
  [
    'mirror: its picture',
    'a=e===1?384:544,c=e===1?216:306,l=new rn(a,c,{depthBuffer:!0}),',
    '{target:l,w:a,h:c}=RP.pool(e),',
  ],
  // An old picture every second frame made reflections tremble.
  ['mirror: a new picture in every frame', ',!A&&e===1&&r.theme!=="ice"&&', ',!1&&'],
  [
    'mirror: a wider view',
    'o.projectionMatrix.copy(t.projectionMatrix),s.projectionToPool',
    'RP.widen(o.projectionMatrix.copy(t.projectionMatrix),t),s.projectionToPool',
  ],
  [
    'mirror: feet on a road that goes down',
    '_.applyMatrix4(o.matrixWorldInverse),b.set(',
    '_.constant+=.06,_.applyMatrix4(o.matrixWorldInverse),b.set(',
  ],
  // A leaf was as wide as a tire and as bright as something to collect.
  [
    'leaves: smaller and duller',
    's=n.batch("scatter",e),r=[13187091,15890462,14895391,15048751,13532453,16627011,9847071]',
    's=n.batch("scatter",(t*=.42,e)),r=[9065766,10249776,7287321,11039802,6175520,8204060,5192482]',
  ],
  [
    'light: lamps for circuits with an evening',
    'A=["sails","park","glass","market","tunnel"].includes(a)?1:0,T=h',
    'A=["sails","park","glass","market","tunnel"].includes(a)?1:0,T=RP.late(s)||h',
  ],
  ['light: the scenery is complete', 'Xm(l);let h=!1,', 'Xm(l),RP.lit(l);let h=!1,'],
  [
    'light: the sun follows the rover in steps',
    'o.target.position.copy(ge),o.position.copy(ge).addScaledVector(u.sunDir,24),',
    'RP.sun(o,ge,u.sunDir),',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = 'light3d:{Data:zn,Room:Is,Depth:ns},'
