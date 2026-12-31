// The touch pad is read before start timing, assist, replay and networking.
// Hook the page at the same boundaries as its keyboard and gamepad.
export const places = [
  ['read the thumb controls', 'RP.input(t,ic.read(e))', 'RP.input(t,RP.touch.read(ic.read(e),e))'],
  [
    'clear all pending taps and locks on a screen change',
    'RP.cancelLook(),i.clear()',
    'RP.cancelLook(),RP.touch.clear(),r.tap=r.nip=0,i.clear()',
  ],
  [
    'show the local circuit while loading its scenery',
    'T1(sn.name),await Promise.all([Af(),RP.fuel()])',
    'T1(sn.name),await Promise.all([Af(),RP.fuel(),RP.touch.loading(sn)])',
  ],
  [
    'show the room circuit while loading its scenery',
    'T1(u.track.name);',
    'T1(u.track.name);RP.touch.loading(u.track);',
  ],
  ['keep the chosen view on resume', 'ye.cam=fi.camera,A1(),Sr=0', 'A1(),Sr=0'],
  [
    'changing the view in settings also changes the paused race',
    'fi[t]=i,At.configure(fi)',
    'fi[t]=i,t==="camera"&&ye&&(ye.cam=i),At.configure(fi)',
  ],
  [
    'thumb controls and a practice pad',
    'Gi("touch","Touch pedals",i.touch)',
    'Gi("touch","Touch controls",i.touch)+RP.touch.options()',
  ],
  [
    'on-device settings',
    'let i=n.settings,s=e==="audio"?',
    'let i=n.settings,s=e==="device"?RP.touch.device():e==="audio"?',
  ],
  [
    'device tab on touch screens',
    '["controls","audio","graphics"].map(r=>Dn("settings:"+r',
    '["controls","audio","graphics",...RP.touch.handheld?["device"]:[]].map(r=>Dn("settings:"+r',
  ],
  [
    'touch controls follow the current screen',
    'Tn.innerHTML=e,t&&n!=="race"',
    'Tn.innerHTML=e,RP.touch.screen(n),t&&n!=="race"',
  ],
]

export const host = 'pause:()=>nc(),clearInputs:()=>ic?.clear(),freeze:()=>{ye.playing=!1,Hh()},'
