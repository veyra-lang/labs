export const places = [
  [
    'translate changed HUD words without observing race telemetry',
    'function g(v,w){let A=String(w);v.textContent!==A&&(v.textContent=A)}let m=0,y=0,',
    'function g(v,w){let A=String(w);if(A&&A.charCodeAt(0)>=65)A=RP.language.hud(v,A);v.textContent!==A&&(v.textContent=A)}let m=0,y=0,',
  ],
  [
    'language picker in the settings header',
    '<h1 class="title">Settings</h1><div class="tabs">',
    '<h1 class="title rr-settings-title"><span>Settings</span>${RP.language.picker()}</h1><div class="tabs">',
  ],
  [
    'localize a screen once before layout',
    'Tn.innerHTML=e,RP.touch.screen(n),t&&n!=="race"',
    'Tn.innerHTML=e,RP.touch.screen(n),RP.language.screen(n),t&&n!=="race"',
  ],
]
