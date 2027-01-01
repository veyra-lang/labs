// The game also uses Vh for the photo-finish cut. Leave that player intact.
export const places = [
  [
    'interactive race replay',
    'function Vh(n,e=!1){if(!ye||Mt!=="replay")return;let t=ye;',
    'function Vh(n,e=!1){if(!ye||Mt!=="replay")return;if(RP.studio?.frame(ye,n,e))return;let t=ye;',
  ],
  [
    'return to a public record or close a replay panel',
    'if(Mt==="replay"){Sd();return}',
    'if(Mt==="replay"){if(!RP.studio?.back())Sd();return}',
  ],
  [
    'redraw after changing playback by keyboard or visibility',
    'function Hh(){Tn.querySelector(',
    'function Hh(){if(RP.studio?.playing())return;Tn.querySelector(',
  ],
  [
    'render export at its own aspect and resolution',
    '(n.width!==$e||n.height!==at)&&t.setSize($e,at,!1),i.clearViewOffset(),i.aspect=E/L,i.updateProjectionMatrix(),q=B=!0}',
    'let OUTPUT=RP?.studio?.size;if(OUTPUT){$e=OUTPUT.width;at=OUTPUT.height}(n.width!==$e||n.height!==at)&&t.setSize($e,at,!1),i.clearViewOffset(),i.aspect=OUTPUT?$e/at:E/L,i.updateProjectionMatrix(),q=B=!0}',
  ],
]

// Direct public playback never enters the racing, award or submission flows.
export const host =
  'review:{pause:()=>At.pause(),audio:(cars,i,zone,dt)=>At.frame(cars,i,Zt.camera,zone,dt),' +
  'mount:async race=>{let gen=++Wi;At.pause();T1(race.track.name);await Promise.all([Af(),RP.fuel()]);' +
  'if(Wi!==gen)return;ye=race;RP.begin(race);await Zt.start(race.track,race.players,0);' +
  'if(Wi!==gen||ye!==race)return;At.setRace(race.players.map(p=>p.loadout),race.track);y1(!1);Sr=0}},'
