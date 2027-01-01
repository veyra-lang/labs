// Places in the game for the way the rover drives, falls and gets up: [name, before, after].
export const places = [
  // The server that runs today has grooves in its snow and mud. A race there must
  // have the same ground, bit by bit; everywhere else only rovers make ruts.
  [
    'ruts come from rovers: does this circuit have grooves of its own?',
    'function T3(n,e){let t=b3(e,n.id),',
    'function T3(n,e){let RUTS=T3.old?.016:0,t=b3(e,n.id),',
  ],
  [
    'ruts come from rovers: the ground',
    '-.016*Math.cos(T*13.37)}return{y:S,surface:b}}',
    '-RUTS*Math.cos(T*13.37)}return{y:S,surface:b}}',
  ],
  [
    'a race on the server of today keeps its ground',
    'function W3(n,e){let t=So(e.track),',
    'function W3(n,e){T3.old=!0;let t=So(e.track);T3.old=!1;let ',
  ],
  [
    'the new simulation is there before a race starts',
    'T1(sn.name),await Af();',
    'T1(sn.name),await Promise.all([Af(),RP.fuel()]);',
  ],
  [
    'copy the visible pose directly from the simulation columns',
    'function Fs(n,e){for(let t in e)',
    'function Fs(n,e){if(e.readFrame)return e.readFrame(n);for(let t in e)',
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
    'the screen shows when the assist acts',
    'r=l=>vg(t.track,l,s,fi.assist);',
    'r=l=>RP.aid(s,vg(t.track,l,s,fi.assist));',
  ],
  [
    'when the button to get up shows',
    'x.recover.hidden=!!o||N<2||!C.tipped&&C.stuck<1.6&&!C.recovery',
    'x.recover.hidden=!!o||N<2||!RP.rescue(C)',
  ],
  // A tap can be shorter than one picture. A press of recover counts for three
  // readings, a press of the brake, which starts a slide, for one.
  [
    'a short press of the key',
    'if(x){p.preventDefault(),i.add(x),u();return}',
    'if(x){p.preventDefault(),i.add(x),x==="recover"?r.tap=3:x==="brake"&&(r.nip=1),u();return}',
  ],
  [
    'a short tap on the button',
    's.set(p.pointerId,x.dataset.hold),u())',
    's.set(p.pointerId,x.dataset.hold),x.dataset.hold==="recover"?r.tap=3:x.dataset.hold==="brake"&&(r.nip=1),u())',
  ],
  [
    'a short press of the brake is read',
    'r.brake=l("brake")?1:x?.brake||0,',
    'r.brake=l("brake")||r.nip?1:x?.brake||0,r.nip=0,',
  ],
  [
    'a short press is read',
    'r.recover=l("recover")||!!x?.recover,',
    'r.recover=l("recover")||!!x?.recover||r.tap>0,r.tap>0&&r.tap--,',
  ],
  [
    'what the button to get up says',
    'g(x.recover.firstElementChild,t?"Hold to recover":"Hold R to recover")',
    'g(x.recover.firstElementChild,RP.rescue(C,t))',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = ''
