// Places in the game for the garage: upgrades, looks, the pennant: [name, before, after].
export const places = [
  [
    'garage: parked neighbours have their own detail and private paint sheets',
    'function dh({loadout:n,quality:e=1,hero:t=!1,decal:i=null}={}){let s={...JM,...n},r=t?e+1:0,',
    'function dh({loadout:n,quality:e=1,hero:t=!1,decal:i=null,parked:PB=!1}={}){let s={...JM,...n},r=t?e+1:PB?1:0,',
  ],
  [
    'garage: release moving display before restoring track lights',
    'function ce(){RP.unmount(),ae=null,',
    'function ce(){_==="pit"&&RP.pit.detach(),RP.unmount(),ae=null,',
  ],
  [
    'garage: keep dirt on both four- and six-wheel rovers',
    'e.wear.wheels.length===6',
    '[4,6].includes(e.wear.wheels.length)',
  ],
  ['garage: money at the start', 'n={credits:360,name:"Racer"', 'n={credits:60,name:"Racer"'],
  ['garage: the first page', 'Er(Yg(we,br),"garage")', 'RP.garage.hub(br)'],
  [
    'garage: what the rivals wear',
    'let h=Lg(wd,sn,{players:c,',
    'RP.grid(c,sn,o,s,PL);let h=Lg(wd,sn,{players:c,',
  ],
  [
    'garage: turn by hand',
    'changeYaw(Te,de){b+=Te,S=de,B=!0}',
    'changeYaw(Te,de){RP.pit.grab(),b+=Te,S=de,B=!0}',
  ],
  // An actual garage page owns the backplate. A stage.pit() call alone
  // can be an off-screen roster thumbnail or a driver profile.
  [
    'garage: pass the page view separately from the renderer',
    'At.pause(),Td(),Ci(e,n),Zt.pit(i,s,t,we.wear)',
    'At.pause(),Td(),Ci(e,n,t),Zt.pit(i,s,t,we.wear)',
  ],
  [
    'garage: retire asynchronous pictures whenever a new screen opens',
    'function Ci(n,e){n!=="replay"&&RP.leaveReplay();',
    'function Ci(n,e,BY){n!=="replay"&&RP.leaveReplay();RP.workshop.open(n,BY,b1.matches);',
  ],
  [
    'garage: rotate only the photograph belonging to this page',
    'Zt?.current==="pit"&&!Tn.querySelector(".track-info,.island-map,.room-panel")&&!["events","online","network-form","options"].includes(Mt)&&Td()',
    'RP?.workshop.rotate(b1.matches)&&Td()',
  ],
  ['garage: a screen opens', '$e!==M&&(b=0)', '$e!==M&&(b=RP.pit.enter($e,M,b))'],
  [
    'garage: camera',
    '$e&&(Ce*=.96),i.clearViewOffset(),i.fov=Ce,',
    '$e&&(Ce*=.96),[at,it,gt,j,pe,U,Ce]=RP.pit.shot(M,de,Te,[at,it,gt,j,pe,U,Ce]),i.clearViewOffset(),i.fov=Ce,',
  ],
  [
    'garage: the rover and its pennant',
    '(q&&Y(),x.yaw=M.startsWith("edit-")?0:b,x.steer=0,x.mastX=0,x.mastZ=0,',
    '((q||RP.pit.gliding)&&Y(),x.yaw=M.startsWith("edit-")?0:b,RP.pit.pose(x),',
  ],
  [
    'garage: reflection follows the dolly',
    'floorUV = (modelMatrix*vec4(position,1.0)).xz;',
    'floorUV = (mat3(modelMatrix)*position).xz;',
  ],
  [
    'garage: light on the floor',
    'f.update(x,Te,de),t.render(r,i),B=!1)}',
    'f.update(x,Te,de),RP.pit.draw(r,o),t.render(r,i),B=!1)}',
  ],
  [
    'garage: draw while something moves',
    'B=!0),(B||q)&&De(Te,de))}async function Le(',
    'B=!0),b=RP.pit.turn(b,de),(RP.pit.step(b,de,x)|B|q)&&De(Te,de))}async function Le(',
  ],
  [
    'pennants in a race',
    'if(!u||!k||!Te[de])return"open";J&&',
    'if(!u||!k||!Te[de])return"open";RP.pit.race(Te,it,gt);J&&',
  ],
  [
    'pennant: the flag turns on its mast',
    'a.position.copy(p),a.quaternion.setFromUnitVectors(LM,d),l.needsUpdate=',
    'a.position.copy(p),a.quaternion.setFromUnitVectors(LM,d),b.mastTwist&&a.rotateY(-b.mastTwist),l.needsUpdate=',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host =
  'rackModel:dh,art:()=>qi,test:()=>ud("test"),jingle:n=>At.cue(n),view:()=>br,clean:()=>{we.wear=null;Xi()},'
