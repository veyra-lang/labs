// Places in the game for home, Time attack, tables, achievements: [name, before, after].
export const places = [
  [
    'versioned circuit and workshop assets',
    'Hi=n=>globalThis.RoverFiles?.[n]||n,',
    'Hi=n=>globalThis.RoverFiles?.[n]||RoverPack.releasePath(n),',
  ],
  [
    'room invites wait for the first rover',
    '(Ai.code=e,Qa("code"))',
    '(Ai.code=e,RP.garage.first||Qa("code"))',
  ],
  [
    'price and balance use a gold coin',
    'Lh=n=>n.toLocaleString("en-US")+" CR"',
    'Lh=n=>RP.money(n)',
  ],
  [
    'gold coin in the livery editor',
    'd("credit").textContent=Number(n.credits||0).toLocaleString("en-US")+" CR"',
    'd("credit").innerHTML=RP.money(n.credits||0)',
  ],
  [
    'championship gain',
    '<p class="prize">+${Lh(r)}</p>',
    '<p class="prize">${RP.money(r,"gain")}</p>',
  ],
  ['home', 'Er(Gg(we),"home")', 'RP.mood(null),RP.home()'],
  ['online menu', 'Tr(i1(we,Mr,Ai,M1),n==="hub"?"online":"network-form",Co(40))', 'RP.lounge(Mr)'],
  ['waiting room', 'Tr(td(u),"lobby",Co(u.track??40))', 'RP.lobby(u)'],
  ['connecting', 'Tr(td(r.state),"lobby",Co(40))', 'RP.lobby(r.state)'],
  [
    'the ghost of Time attack',
    'if(e.mode==="trial"){let r=await Ha("ghost-"+t.id);',
    'if(e.plan?.marks){let r=await RP.ghost(e);',
  ],
  [
    'day challenge: use event tuning in the simulation and the garage model on camera',
    't.map(S=>S.loadout)',
    't.map((S,k)=>k===0&&PL?.dailyRide?PL.dailyRide:S.loadout)',
  ],
  ['the line of a timed lap', 'o==="trial"&&c.tick%4===0', 'PL?.marks&&c.tick%4===0'],
  [
    'the driven line at the end',
    'function P1({results:n,race:e,replay:t,me:i,line:s}){if(ye.results)return;',
    'function P1({results:n,race:e,replay:t,me:i,line:s}){if(ye.results)return;ye.line=s;',
  ],
  [
    'the inputs of a lap',
    'return{race:l,drive:M,finish:b,actual:c}',
    'return{race:l,drive:M,finish:b,actual:c,inputs:u}',
  ],
  [
    'large solo fields share a handful of map paths',
    'let u=n.querySelector(".chase-map svg"),{point:f}=Og(s),d=i.cars.map((v,w)=>{',
    'let u=n.querySelector(".chase-map svg"),{point:f}=Og(s),BATCH=RP.fieldMap(u,e),d=(BATCH?[]:i.cars).map((v,w)=>{',
  ],
  [
    'draw the field and the focused rover at their own cadence',
    '(N-S>.032||N<S)&&(S=N,R.cars.forEach((B,q)=>{',
    'BATCH?BATCH(R,E):(N-S>.032||N<S)&&(S=N,R.cars.forEach((B,q)=>{',
  ],
  [
    'position on the replay timeline',
    '<div class="replay-title">${e?"Photo finish":"Replay"}',
    '<div class="replay-title">${n.mode==="bots"&&n.players.length>10?`<span class="review-rank"><b id="review-place"></b> / ${n.players.length}</span>`:""}${e?"Photo finish":"Replay"}',
  ],
  [
    'replay position follows seeking',
    'let r=ei("stamp");r.textContent=li(t.at/120)',
    'let r=ei("stamp"),POS=ei("review-place");if(POS&&POS.textContent!==String(i.cars[t.me].place))POS.textContent=i.cars[t.me].place;r.textContent=li(t.at/120)',
  ],
  [
    'one page of results',
    'function Sd(){ye?.results&&(',
    'function Sd(){if(ye?.results)return I1();ye&&(',
  ],
  [
    'times without empty minutes',
    'return wn(Math.floor(e/6e4))+":"+wn(Math.floor(e/1e3)%60)+"."',
    'return(e<6e4?"":Math.floor(e/6e4)+":")+(e<6e4?Math.floor(e/1e3):wn(Math.floor(e/1e3)%60))+"."',
  ],
  [
    'arrow keys in menus',
    'fS(t.key==="ArrowDown"||t.key==="ArrowRight"?1:-1)',
    'RP.step(t.key.slice(5).toLowerCase())',
  ],
  [
    'the first button of a page',
    '(Tn.querySelector(".nav-choice.main")||',
    '(Tn.querySelector("[data-first]")||Tn.querySelector(".nav-choice.main")||',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host =
  'wordmark:Ph,surfaces:Gf,shot:Co,store:Ha,spot:n=>Og(n).point,spots:Og,net:()=>Nt,offline:()=>!!M1,custom:()=>!!qi,' +
  // Put a circuit up for the next race.
  'aim:n=>{Un=we.track=n;we.island=hi[n]?.region??0;sn=So(n);Xi()},' +
  // The same race again on the stage that stands: no loading.
  'again:(e,count)=>{let h=Lg(wd,e.track,{players:e.players,laps:e.laps,skill:e.skill,seed:e.seed,mode:e.mode,plan:e.plan});' +
  'Object.assign(e,{local:h,race:h.race,me:0,countdown:count,results:null,replay:null,reward:null,cam:fi.camera});' +
  'At.pause();RP.begin(e);Zt.reset();A1();Zt.frame(e.race.cars,0,e.cam,0,0,!0);gd=4;Sr=0},' +
  // Ask the server for a race: queue, host or code.
  'seek:(kind,o)=>{Mr=kind;Object.assign(Ai,{rule:void 0,wish:void 0,room:void 0,ranked:void 0,match:void 0},o);return bd(!!o?.watch)},leaveNet:()=>tc(),' +
  'keyboard:()=>{xd=!0},'
