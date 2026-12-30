// Places in the game for light and shadow: how things stand on the ground, reflections, edges, the final picture: [name, before, after].
export const places = [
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
  ['light: the scenery is complete', 'Xm(l);let h=!1,', 'Xm(l),RP.lit(l);let h=!1,'],
  [
    'light: the sun follows the rover in steps',
    'o.target.position.copy(ge),o.position.copy(ge).addScaledVector(u.sunDir,24),',
    'RP.sun(o,ge,u.sunDir),',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = 'light3d:{Data:zn},'
