// The places in the game that the pack touches: [name, before, after].
export const places = [
  ['snapshot access for the wrapper', 'M={cars:d,inputs:_,', 'M={cars:d,data:c,inputs:_,'],
  [
    'turbo in the packed input',
    '|Ag(n.brake)<<21|',
    '|(n.turbo&&!(n.brake>.03)?1:Ag(n.brake)===1?0:Ag(n.brake))<<21|',
  ],
  [
    'turbo in the unpacked input',
    'e.brake=(n>>>21&1023)/1023,',
    'e.turbo=(n>>>21&1023)===1,e.brake=e.turbo?0:(n>>>21&1023)/1023,',
  ],
  [
    'race options',
    'function Lg(n,e,{players:t,laps:i,seed:s,skill:r,mode:o}){',
    'function Lg(n,e,{players:t,laps:i,seed:s,skill:r,mode:o,plan:PL}){',
  ],
  [
    'the live race',
    'c=Ns(n,e,a),l=ps(c),h=ps(c),u=new Uint32Array($f)',
    'c=RP.wrap(Ns(n,e,a),e,PL,!0,r,s,i),l=ps(c),h=ps(c),u=new Uint32Array($f)',
  ],
  [
    'the replayed race',
    'R=Ns(n,e,a),E=Array(t.length).fill(null)',
    'R=RP.wrap(Ns(n,e,a),e,PL,!1,r,s,i),E=Array(t.length).fill(null)',
  ],
  [
    'a race that ends by its rules',
    'c.tick>=y+Math.min(190,t.length===1?52:190))){m=!0;break}',
    'c.tick>=y+Math.min(190,t.length===1?52:190))||RP.over(c)){m=!0;break}',
  ],
  ['results', 'let v=N3(c.cars,t)', 'let v=RP.rank(c,N3(c.cars,t))'],
  [
    'turbo key',
    '["KeyR","recover"]]',
    '["KeyR","recover"],["ShiftLeft","turbo"],["ShiftRight","turbo"],["KeyE","turbo"],["KeyB","look"],["KeyQ","look"]]',
  ],
  ['turbo on a controller', 'recover:e(3)>.5,', 'recover:e(3)>.5,turbo:e(5)>.5||e(4)>.5,'],
  [
    'turbo in the driver input',
    'r.recover=l("recover")||!!x?.recover,',
    'r.recover=l("recover")||!!x?.recover,r.turbo=l("turbo")||!!x?.turbo,RP.behind=l("look")||!!x?.look,',
  ],
  [
    'skip the opening flight',
    'if(!e()||p.metaKey',
    'if(e()&&!p.repeat&&(p.code==="Enter"||p.code==="Space")&&t("skip"),!e()||p.metaKey',
  ],
  [
    'weather',
    'T=h==="dusk"||h==="blue"',
    'T=h==="dusk"||h==="blue"||h==="night"||h==="aurora"||h==="fair"',
  ],
  ['the pack', 'ic,Mt="",', 'ic,RP,Mt="",'],
  [
    'the plan of a race',
    'async function ud(n=Ri,e){if(sc())return;sn||(sn=So(Un));',
    'async function ud(n=Ri,e){if(sc())return;let PL=RP.plan(n);PL&&PL.track!=null&&(Un=PL.track,sn=So(Un)),sn||(sn=So(Un)),sn.sky=PL&&PL.sky||null;',
  ],
  [
    'field, laps and rivals',
    ',l=["Juno","Kit","Ollie","Sol","Max","Lia","Bex"];for(let u=1;u<i;u++)',
    ',l=["Juno","Kit","Ollie","Sol","Max","Lia","Bex"];PL&&PL.count&&(i=PL.count,s=PL.seed,r=PL.laps,o=PL.skill);for(let u=1;u<i;u++)',
  ],
  [
    'names of the rivals',
    'name:l[(sn.id+u-1)%l.length]',
    'name:PL&&PL.names?PL.names[u-1]:l[(sn.id+u-1)%l.length]',
  ],
  [
    'hand over the plan',
    'laps:r,skill:o,seed:s,mode:n});ye={local:h,',
    'laps:r,skill:o,seed:s,mode:n,plan:PL});ye={plan:PL,local:h,',
  ],
  ['length of the start', 'countdown:n==="test"?.82:3}', 'countdown:RP.count(n)}'],
  [
    'before the stage is built',
    'if(await Af(),Wi===n&&(await Zt.start(t,i,s),',
    'let GL=RP.begin(e);if(await Af(),Wi===n&&(await Zt.start(t,i,s),',
  ],
  ['ghosts', 'r&&Wi===n&&Zt.setGhost(r)}', 'r&&Wi===n&&Zt.setGhost(r)}else GL&&Zt.setGhost(GL);'],
  ['race display', 'fd=Bg(Tn,ye,fi.touch),', 'fd=RP.hud(ye,Bg(Tn,ye,fi.touch)),'],
  ['driver input', 's=i&&!t.watch?ic.read(e):', 's=i&&!t.watch?RP.input(t,ic.read(e)):'],
  [
    'music follows the race',
    'fd(t,t.countdown,Nt?.state)}function L1',
    'fd(t,t.countdown,Nt?.state),RP.mood(t)}function L1',
  ],
  ['rewards', 'ye.reward=Tg(we,ye,r),', 'ye.reward=RP.reward(ye,r,()=>Tg(we,ye,r)),RP.mood(null),'],
  ['result screen', 'Ci("award",e1(we,ye))', 'Ci("award",RP.award(ye,e1(we,ye)))'],
  [
    'leave a race',
    'if(ye=null,At.pause(),ic.clear(),n==="test"){Md();return}',
    'if(ye=null,At.pause(),ic.clear(),RP.mood(null),RP.leave(n))return;if(n==="test"){Md();return}',
  ],
  [
    'living results',
    'else if(Mt==="replay")Vh(e);else if(!ye){',
    'else if(Mt==="replay")Vh(e);else if(ye)RP.idle(ye,e);else{',
  ],
  ['replay cameras', 'ye&&(ye.cam=(ye.cam+1)%3)', 'ye&&(ye.cam=RP.nextCam(ye.cam,Mt))'],
  ['the first replay camera', 'e.cam=e.photo?3:0,', 'e.cam=e.photo?3:5,'],
  ['photo button', 'Ci("replay",n1(e,e.photo))', 'Ci("replay",RP.reel(n1(e,e.photo)))'],
  [
    'commands',
    'let[e,t]=n.split(":"),i=Number(t);if(!sc()){',
    'let[e,t]=n.split(":"),i=Number(t);if(!sc()){if(RP.act(e,t,n))return;',
  ],
  [
    'settings of the pack',
    'let e=n.target,t=e.dataset.option;',
    'let e=n.target,t=e.dataset.option;if(RP.option(e,t))return;',
  ],
  [
    'sound settings',
    'Gi("headphones","Headphones",i.headphones)',
    'Gi("headphones","Headphones",i.headphones)+RP.rows("audio")',
  ],
  [
    'picture settings',
    'Gi("reduced","Reduced motion",i.reduced)',
    'Gi("reduced","Reduced motion",i.reduced)+RP.rows("graphics")',
  ],
  [
    'controls',
    '["Recover","R \\xB7 Y"]',
    '["Turbo","Shift \\xB7 RB"],["Look back","B \\xB7 R3"],["Recover","R \\xB7 Y"]',
  ],
  ['home', 'Er(Gg(we),"home")', 'RP.mood(null),Er(RP.home(Gg(we)),"home")'],
  ['race menu', 'Tr(Wg(we),"events",Co(we.track))', 'RP.open("events")'],
  [
    'garage menu',
    'Yt("tune","Tuning","tune"),',
    'Yt("tune","Tuning","tune"),Yt("style","Style","star"),',
  ],
  [
    'music in the sound object',
    'e.configure(l),e.setRace(a,c)',
    'e.configure(l),e.setRace(a,c),RP.sound(n),RP.weather.sound(n)',
  ],
  [
    'after the first menu',
    'vd.get("campaign")==="1"&&_d("championship"),',
    'vd.get("campaign")==="1"&&_d("championship"),RP.boot(),',
  ],
  [
    'leave the replay',
    'function Ci(n,e){let t=xd;',
    'function Ci(n,e){n!=="replay"&&RP.leaveReplay();let t=xd;',
  ],
  [
    'build the stage',
    'p=Ym(r,C,i),await at.ready',
    'p=Ym(r,C,i),RP.mount({scene:r,camera:i,track:g,quality:C,players:de,me:$e,sunDir:at.sunDir,hemi:a}),await at.ready',
  ],
  ['clear the stage', 'function ce(){ae=null,', 'function ce(){RP.unmount(),ae=null,'],
  [
    'cameras',
    'let pe=s.aim(j,g,$e,at,it,e,de),',
    'let pe=s.aim(j,g,$e,at,it,e,de);RP.eye(i,Te,de,$e,at,it,gt);let ',
  ],
  [
    'effects and the finishing pass',
    't.render(r,i),m&&pe<3&&m.draw(at,j),',
    'RP.effects(Te,de,at,it),RP.paint(t,r,i,()=>m&&pe<3&&m.draw(at,j),{cars:Te,me:de,cam:$e,time:at,quality:C,sunDir:u.sunDir}),',
  ],
  [
    'clean trails after a cut',
    'gt&&(s.reset(),p.reset())',
    'gt&&(s.reset(),p.reset(),RP.resetStage())',
  ],
  [
    'reset the stage',
    'u?.resetTreads(),p?.reset(),s.reset()',
    'u?.resetTreads(),p?.reset(),s.reset(),RP.resetStage()',
  ],
  ['name of a rover with a lost lid', '"Lid lost \\xB7 parcel secure"', '"Lid lost"'],
  [
    'a lower back: the box',
    '[.0097,.022]],Ls)}),t.geometry()}function Kp(n){',
    '[.0097,.022]],Ls)}),RP.lower(t).geometry()}function Kp(n){',
  ],
  [
    'a lower back: the parcel',
    'return e.geometry()}function jp(n,e){',
    'return RP.lower(e).geometry()}function jp(n,e){',
  ],
  [
    'a lower back: the lid',
    'let r=t.geometry();return r.userData.badgeStart=s,r}',
    'let r=RP.lower(t).geometry();return r.userData.badgeStart=s,r}',
  ],
  [
    'a lower back: the light around the brake strip',
    'float d = length(vec2(max(0.0,abs(p.x)-0.166),p.y-0.549));',
    // White paint under a red lamp looks red, so the paint takes the colour as well.
    'float d = length(vec2(max(0.0,abs(p.x)-0.166),max(0.0,abs(p.y-0.484)-0.004))); float lit = smoothstep(0.04,0.4,diffuseColor.r); diffuseColor.rgb *= mix(vec3(1.0),vec3(1.0,0.05,0.03),min(1.0,controls.x*1.5*exp(-d*42.0)));',
  ],
  [
    'a brake light that one can see',
    'vec3(0.53,0.003,0.001)*controls.x*exp(-d*90.0)',
    'vec3(1.35,0.012,0.004)*lit*controls.x*exp(-d*52.0)',
  ],
  [
    'a bright strip while braking',
    'vec3(1.0,0.006,0.001) * (0.047+controls.x*3.1)',
    'vec3(1.0,0.006,0.001) * (0.07+controls.x*4.2) + vec3(0.9,0.1,0.05)*controls.x',
  ],
  [
    'the pennant blinks',
    't.set(Lt(l.brake||0),l.charge??1,l.boost>0?1:0,l.drive||0)',
    't.set(Lt(l.brake||0),l.charge??1,l.boost>0?1:0,RP.blink(l))',
  ],
  [
    'the pennant blinks: its light',
    'gl_FragColor.rgb = vec3(1.0,0.051,0.013)+vec3(0.0,0.245,0.108)*hot;',
    'gl_FragColor.rgb = mix(vec3(0.16,0.012,0.006),vec3(1.0,0.051,0.013)+vec3(0.0,0.245,0.108)*hot,controls.w);',
  ],
  [
    'the pennant blinks: its reflection on the road',
    '.78+.22*(o.brake||0))}else s[r].w=0',
    '(.78+.22*(o.brake||0))*RP.blink(o))}else s[r].w=0',
  ],
  ['look back: the right stick', 'camera:e(2)>.5}', 'camera:e(2)>.5,look:e(11)>.5}'],
  [
    'look back: hold the camera button',
    'let x=p.target.closest("[data-hold]");',
    'let x=p.target.closest("[data-hold]")||RP.press(p,s,e);',
  ],
  [
    'look back: let go',
    'function h(){i.clear(),s.clear(),',
    'function h(){RP.behind=false,i.clear(),s.clear(),',
  ],
  [
    'look back: the view',
    'function M(b,S,v,w,A,T,R){let E=',
    'function M(b,S,v,w,A,T,R){v=RP.view(v);let E=',
  ],
  [
    'look back: the camera in front of the rover',
    'else if(v===4){',
    'else if(v===5){let Y=(L?2.9:2.24)+q*.24;n.position.copy(s).addScaledVector(t,Y);let De=Km(n.position,S,b.s,.227);n.position.y=Math.max(De.y+.3,o+(L?1.055:.928)+SR.grade*Y*.8+W);e.copy(s).addScaledVector(t,-3.4);e.y=o+(L?.34:.27)-SR.grade*3.4*.8}else if(v===4){',
  ],
  ['steady camera: its state', 'function jm(n){let e=new F,', 'function jm(n){let SR,e=new F,'],
  [
    'steady camera: height',
    'o=C?b.y:ci(o,d,-Math.expm1(-N*21))+(b.y-d)*Jm(N*21)',
    'SR=RP.steady(C&&!RP.turned(v),b,S,N,v,T),o=SR.y',
  ],
  [
    'steady camera: one soft dip after a hard hit',
    'W=T.shake&&!T.reduced&&A>0?Math.sin(w*46)*.009*ge+Math.sin(w*31)*.026*(b.bump||0):0',
    'W=SR.kick',
  ],
  [
    'steady camera: distance from the ground',
    'n.position.y=Math.max(le.y+.475,o+(L?1.055:.928)+q*.383-J.grade*Y*.8+W)',
    'n.position.y=Math.max(le.y+.3,o+(L?1.055:.928)+q*.383-SR.grade*Y*.8+W)',
  ],
  ['steady camera: road ahead', 'rt(Le.y-J.y,-.68,.7)*.74', 'rt(SR.ahead,-.68,.7)*.74'],
  ['steady camera: narrow screens', 'v===0&&E<1.47&&_(b)', '(v===0||v===5)&&E<1.47&&_(SR.body)'],
  ['steady camera: the roof view', 'e.y+=.35+J.grade*3.1', 'e.y+=.35+SR.grade*3.1'],
  ['steady camera: roll', 'rt(b.roll*.085,-.021,.021)', 'rt(SR.roll*.085,-.021,.021)'],
]

// The sky table and the choice of a sky sit in one minified statement.
export const skies = [
  [
    /\[u,f,d,p,x,g,m,y,_\]=(\w+)\[h\]/,
    '[u,f,d,p,x,g,m,y,_]=(h=RP.sky(s,h),$1[h]||RP.palettes[h])',
    'palettes',
  ],
  [/time:h,forest:c/, 'time:RP.kin(h),forest:c', 'kin'],
]
