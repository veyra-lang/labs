// Places in the game for the way the rover drives, falls and gets up: [name, before, after].
export const places = [
  [
    'the new simulation is there before a race starts',
    'T1(sn.name),await Af();',
    'T1(sn.name),await Promise.all([Af(),RP.fuel()]);',
  ],
  [
    'rovers with any number of wheels: copy',
    'for(let t=0;t<6;t++)Object.assign(n.wheels[t],e.wheels[t]);',
    'for(let t=0;t<e.wheels.length;t++)Object.assign(n.wheels[t]??={},e.wheels[t]);',
  ],
  [
    'rovers with any number of wheels: between two ticks',
    'for(let o=0;o<6;o++){let a=e.wheels[o],c=t.wheels[o],l=n.wheels[o];',
    'RP.between(n,e,t,i);for(let o=0;o<e.wheels.length;o++){let a=e.wheels[o],c=t.wheels[o],l=n.wheels[o];',
  ],
  [
    'wheels that steer: between two ticks',
    '"shed","contactY","bank","grade"]',
    '"shed","contactY","bank","grade","turn"]',
  ],
  [
    'wheels that steer',
    'Pa.rotation.set(-(l?.spin||0),0,-h*Pt)',
    'Pa.rotation.set(-(l?.spin||0),-(l?.turn||0)*.6,-h*Pt,"YXZ")',
  ],
  [
    'the assist helps with steering and does not brake',
    'w.throttle=r.throttle*(1-.98*L),w.brake=Math.max(',
    'w.throttle=r.throttle*(1-(e.hop===void 0?.98:.25)*L),w.brake=e.hop!==void 0?r.brake:Math.max(',
  ],
  [
    'when the button to get up shows',
    'x.recover.hidden=!!o||N<2||!C.tipped&&C.stuck<1.6&&!C.recovery',
    'x.recover.hidden=!!o||N<2||!RP.rescue(C)',
  ],
  [
    'what the button to get up says',
    'g(x.recover.firstElementChild,t?"Hold to recover":"Hold R to recover")',
    'g(x.recover.firstElementChild,RP.rescue(C,t))',
  ],
  [
    'the camera does not turn over with the rover',
    'ae=mh(b.yaw,J.yaw,b.tipped?.92:.15)',
    'ae=mh(b.heading??b.yaw,J.yaw,b.tipped?.92:.15)',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = ''
