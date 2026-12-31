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
    'c=RP.wrap(RP.sim(n,e,a),e,PL,!0,r,a.players,s,i),l=ps(c),h=ps(c),u=new Uint32Array($f)',
  ],
  [
    'the replayed race',
    'R=Ns(n,e,a),E=Array(t.length).fill(null)',
    'R=RP.wrap(RP.sim(n,e,a),e,PL,!1,r,a.players,s,i),E=Array(t.length).fill(null)',
  ],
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
    'async function ud(n=Ri,e){if(sc())return;let PL=RP.plan(n);PL&&PL.track!=null&&(Un=PL.track,sn=PL.road||So(Un)),sn||(sn=So(Un)),sn.sky=PL&&PL.sky||null;',
  ],
  [
    'field, laps and rivals',
    ',l=["Juno","Kit","Ollie","Sol","Max","Lia","Bex"];for(let u=1;u<i;u++)',
    ',l=["Juno","Kit","Ollie","Sol","Max","Lia","Bex"];PL&&PL.count&&(i=PL.count,s=PL.seed,r=PL.laps,o=PL.skill);for(let u=1;u<i;u++)',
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
    'RP.begin(e);if(await Af(),Wi===n&&(await Zt.start(t,i,s),',
  ],
  ['race display', 'fd=Bg(Tn,ye,fi.touch),', 'fd=RP.hud(ye,Bg(Tn,ye,fi.touch)),'],
  ['driver input', 's=i&&!t.watch?ic.read(e):', 's=i&&!t.watch?RP.input(t,ic.read(e)):'],
  [
    'music follows the race',
    'fd(t,t.countdown,Nt?.state)}function L1',
    'fd(t,t.countdown,Nt?.state),RP.mood(t)}function L1',
  ],
  // An online race does not wait: behind a menu it is driven, drawn and heard as before.
  [
    'the menu of an online race: who drives',
    'l=Nt?.advance(e,r(t.race.cars[t.me]))',
    'l=Nt?.advance(e,i||t.watch?r(t.race.cars[t.me]):null)',
  ],
  [
    'the menu of an online race: the picture goes on',
    'if(!i||Mt!=="race")return;let o=Math.ceil(t.countdown)',
    'const on=Mt==="race";if(!on&&!(t.net&&(Mt==="pause"||Mt==="settings")))return;let o=Math.ceil(t.countdown)',
  ],
  [
    'the menu of an online race: no display under it',
    'fd(t,t.countdown,Nt?.state),RP.mood(t)}function L1',
    'on&&fd(t,t.countdown,Nt?.state),RP.mood(t)}function L1',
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
  [
    'the line: the replay can go on',
    'let S=Math.min($f,c.tick+Zf*85);',
    'let EN=c.tick,S=Math.min($f,c.tick+Zf*85);',
  ],
  [
    'the line: from where it goes on',
    'let V={tick:w,photoStart:',
    'let V={tick:w,shown:EN,photoStart:',
  ],
  [
    'the line: beyond the last tick',
    'seek(k){let G=rt(k,0,w),B=Math.floor(G),q=Math.floor(B/Rh)*Rh;',
    'seek(k,on){let G=rt(k,0,on?1e7:w),B=Math.floor(G),q=Math.floor(Math.min(B,w)/Rh)*Rh;',
  ],
  [
    'the line: television shows the rover',
    'c=Zt.frame(a,t.me,t.cam,t.race.tick/120,e)',
    'c=Zt.frame(a,t.me,RP.lens(t),t.race.tick/120,e)',
  ],
  [
    'the line: the first picture of the results',
    'Zt.frame(ye.race.cars,ye.me,4,ye.race.tick/120,0,!0))}function Sd',
    'RP.still(ye))}function Sd',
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
    '["Slide","Steer, then tap the brake"],["Turbo","Shift \\xB7 RB"],["Look back","B \\xB7 R3"],["Horn","H \\xB7 D-pad up"],["Recover, restart in Time attack","R \\xB7 Y"]',
  ],
  [
    'music in the sound object',
    'e.configure(l),e.setRace(a,c)',
    'e.configure(l),e.setRace(a,c),RP.sound(n),RP.weather.sound(n,RP.sound.master(n))',
  ],
  ['after the first menu', 'vd.get("campaign")==="1"&&_d("championship"),', 'RP.boot(),'],
  [
    'leave the replay',
    'function Ci(n,e){let t=xd;',
    'function Ci(n,e){n!=="replay"&&RP.leaveReplay();let t=xd;',
  ],
  [
    'build the stage',
    'p=Ym(r,C,i),await at.ready',
    'p=Ym(r,C,i),RP.mount({scene:r,camera:i,track:g,quality:C,players:de,me:$e,models:d,sunDir:at.sunDir,hemi:a}),await at.ready',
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
    'the back wall',
    'n.at(0,.244,.385,Pt,0,0,()=>{n.box(0,0,0,.408,.023,.157,.04,kt,.009),n.box(0,.009,0,.392,.008,.141,.034,Yp,.003);for(let e of[-1,1])Ca(n,e*.145,.013,-.016,.024);n.box(0,.014,-.065,.147,.006,.013,.006,kt,.002)}),n.at(0,.505,.389,Pt,0,0,()=>{Ca(n,0,.001,0,.0132),n.box(0,5e-4,-.044,.351,.007,.016,.0079,nn,.002),n.box(0,.003,-.044,.345,.006,.013,.0062,xM,.002),n.box(0,.005,-.044,.332,.004,.007,.0034,gM,.001)})}',
    'RP.tail(n,Vp,{paper:or,black:nn,matt:et(329480,.2,.1),dark:kt,unlit:xM,lit:gM,lens:Ca})}',
  ],
  [
    'round corners at the back of the box 1',
    'loft([[.186,.34,-.154,.357,.007,.046,.54],[.207,.385,-.154,.373,.007,.047,.77],[.226,.424,-.154,.382,.005,.048,.9],[.244,.456,-.154,.388,.004,.049,.96],[.261,.468,-.154,.389,.004,.05],[.281,.47,-.154,.39,.004,.05],[.54,.47,-.154,.39,.004,.05],[.545,.47,-.154,.39,.004,.05],[.548,.466,-.154,.388,.003,.049,.95]]',
    'loft([[.186,.34,-.154,.357,.007,.060,.54],[.207,.385,-.154,.373,.007,.061,.77],[.226,.424,-.154,.382,.005,.062,.9],[.244,.456,-.154,.388,.004,.063,.96],[.261,.468,-.154,.389,.004,.064],[.281,.47,-.154,.39,.004,.064],[.54,.47,-.154,.39,.004,.064],[.545,.47,-.154,.39,.004,.064],[.548,.466,-.154,.388,.003,.063,.95]]',
  ],
  [
    'round corners at the back of the box 2',
    'loft([[.548,.466,-.154,.388,.003,.049],[.549,.454,-.153,.383,.008,.045],[.549,.435,-.14,.373,.035,.044],[.547,.425,-.137,.367,.034,.043]]',
    'loft([[.548,.466,-.154,.388,.003,.063],[.549,.454,-.153,.383,.008,.059],[.549,.435,-.14,.373,.035,.058],[.547,.425,-.137,.367,.034,.057]]',
  ],
  [
    'round corners at the back of the box 3',
    'loft([[.545,.428,-.138,.369,.034,.04],[.553,.424,-.137,.368,.034,.04],[.555,.418,-.134,.365,.032,.037],[.555,.398,-.126,.358,.03,.033],[.55,.391,-.122,.354,.028,.03],[.538,.39,-.121,.353,.028,.03]]',
    'loft([[.545,.428,-.138,.369,.034,.054],[.553,.424,-.137,.368,.034,.054],[.555,.418,-.134,.365,.032,.051],[.555,.398,-.126,.358,.03,.047],[.55,.391,-.122,.354,.028,.044],[.538,.39,-.121,.353,.028,.044]]',
  ],
  [
    'round corners at the back of the box 4',
    'loft([[.539,.39,-.121,.353,.028,.03,.8],[.527,.383,-.117,.35,.03,.031,.95],[.298,.361,-.105,.338,.034,.034,.33],[.278,.326,-.091,.325,.038,.038,.25]]',
    'loft([[.539,.39,-.121,.353,.028,.044,.8],[.527,.383,-.117,.35,.03,.045,.95],[.298,.361,-.105,.338,.034,.048,.33],[.278,.326,-.091,.325,.038,.052,.25]]',
  ],
  [
    'round corners at the back of the box 5',
    'loft([[.549,.454,-.149,.381,.009,.044],[.555,.454,-.149,.381,.009,.044],[.555,.43,-.14,.372,.035,.041],[.549,.43,-.14,.372,.035,.041]]',
    'loft([[.549,.454,-.149,.381,.009,.058],[.555,.454,-.149,.381,.009,.058],[.555,.43,-.14,.372,.035,.055],[.549,.43,-.14,.372,.035,.055]]',
  ],
  [
    'round corners at the back of the lid 1',
    'loft([[.556,.466,-.152,.389,.005,.048,.82],[.56,.47,-.152,.39,.006,.05],[.571,.469,-.152,.39,.006,.05],[.587,.462,-.152,.384,.009,.049],[.599,.445,-.152,.376,.013,.043],[.607,.419,-.15,.364,.018,.035],[.609,.397,-.143,.35,.019,.025]]',
    'loft([[.556,.466,-.152,.389,.005,.062,.82],[.56,.47,-.152,.39,.006,.064],[.571,.469,-.152,.39,.006,.064],[.587,.462,-.152,.384,.009,.063],[.599,.445,-.152,.376,.013,.057],[.607,.419,-.15,.364,.018,.049],[.609,.397,-.143,.35,.019,.039]]',
  ],
  [
    'round corners at the back of the lid 2',
    'loft([[.597,.346,-.1,.331,.02,.02],[.59,.372,-.112,.342,.023,.03],[.564,.385,-.12,.35,.029,.033],[.556,.395,-.124,.355,.027,.036],[.555,.444,-.142,.379,.017,.044],[.556,.466,-.152,.389,.005,.048]]',
    'loft([[.597,.346,-.1,.331,.02,.034],[.59,.372,-.112,.342,.023,.044],[.564,.385,-.12,.35,.029,.047],[.556,.395,-.124,.355,.027,.050],[.555,.444,-.142,.379,.017,.058],[.556,.466,-.152,.389,.005,.062]]',
  ],
  [
    'round corners at the back of the lid 3',
    'loft([[.559,.398,-.126,.356,.029,.038],[.553,.401,-.127,.357,.029,.038],[.552,.408,-.13,.36,.03,.038],[.552,.419,-.136,.365,.03,.041],[.554,.424,-.138,.367,.031,.043],[.559,.424,-.138,.367,.031,.043]]',
    'loft([[.559,.398,-.126,.356,.029,.052],[.553,.401,-.127,.357,.029,.052],[.552,.408,-.13,.36,.03,.052],[.552,.419,-.136,.365,.03,.055],[.554,.424,-.138,.367,.031,.057],[.559,.424,-.138,.367,.031,.057]]',
  ],
  [
    'the skin of the box',
    '[.0097,.022]],Ls)}),t.geometry()}function Kp(n){',
    '[.0097,.022]],Ls)}),RP.vinyl(t).geometry()}function Kp(n){',
  ],
  [
    'the skin of the parcel',
    'return e.geometry()}function jp(n,e){',
    'return RP.vinyl(e).geometry()}function jp(n,e){',
  ],
  [
    'the skin of the lid',
    'let r=t.geometry();return r.userData.badgeStart=s,r}',
    'let r=RP.vinyl(t).geometry();return r.userData.badgeStart=s,r}',
  ],
  [
    'the light around the brake strip',
    'float d = length(vec2(max(0.0,abs(p.x)-0.166),p.y-0.549));',
    // White paint under a red lamp looks red, so the paint takes the colour as well.
    'float d = max(0.0,length(vec2(max(0.0,abs(p.x)-0.166),p.y-0.549))-max(0.004,kindLight.w)); float lit = smoothstep(0.04,0.4,diffuseColor.r); diffuseColor.rgb *= mix(vec3(1.0),vec3(1.0,0.05,0.03),min(1.0,controls.x*1.5*exp(-d*42.0)));',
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
  ['look back: the right stick', 'camera:e(2)>.5}', 'camera:e(2)>.5,look:e(11)>.5}'],
  [
    'look back: hold the camera button',
    'let x=p.target.closest("[data-hold]");',
    'let x=p.target.closest("[data-hold]")||RP.press(p,s,e);',
  ],
  [
    'look back: let go',
    'function h(){i.clear(),s.clear(),',
    'function h(){RP.behind=false,RP.cancelLook(),i.clear(),s.clear(),',
  ],
  [
    'look back: the view',
    'function M(b,S,v,w,A,T,R){let E=',
    'function M(b,S,v,w,A,T,R){v=RP.view(v);let E=',
  ],
  [
    'look back: the camera in front of the rover',
    'else if(v===4){',
    'else if(v===5){let Y=(L?2.9:2.24)+q*.24;n.position.copy(s).addScaledVector(t,Y);let De=SR.keep(n.position,S,b.s,.227,N);n.position.y=SR.floor(De.y+.3,o+(L?1.055:.928)+SR.grade*Y*.8,N);e.copy(s).addScaledVector(t,-3.4);e.y=o+(L?.34:.27)-SR.grade*3.4*.8}else if(v===4){',
  ],
  ['steady camera: its state', 'function jm(n){let e=new F,', 'function jm(n){let SR,e=new F,'],
  [
    'steady camera: everything that follows the rover',
    'let N=rt(A,0,.09),V=N*(T.reduced?24:12.6)',
    'SR=RP.steady(C&&!RP.turned(v),b,S,rt(A,0,.09),v,T);w=SR.speed;let N=rt(A,0,.09),V=N*(T.reduced?24:12.6)',
  ],
  [
    'steady camera: direction and height',
    'ae=mh(b.yaw,J.yaw,b.tipped?.92:.15);r=C?ae:mh(r,f,k)+mh(0,ae-f,G),o=C?b.y:ci(o,d,-Math.expm1(-N*21))+(b.y-d)*Jm(N*21),f=ae,d=b.y;',
    'ae=SR.yaw;r=ae,o=SR.y,f=ae,d=b.y;',
  ],
  ['steady camera: speed', 'let ge=rt(Math.abs(b.speed)/12)', 'let ge=rt(SR.speed/12)'],
  [
    'steady camera: no rattle',
    'W=T.shake&&!T.reduced&&A>0?Math.sin(w*46)*.009*ge+Math.sin(w*31)*.026*(b.bump||0):0;if(s.set(b.x,o,b.z)',
    'W=SR.kick;if(v===1?s.set(b.x,o,b.z):s.set(SR.x,o,SR.z)',
  ],
  [
    'steady camera: distance from the ground',
    'n.position.y=Math.max(le.y+.475,o+(L?1.055:.928)+q*.383-J.grade*Y*.8+W)',
    'n.position.y=SR.floor(le.y+.3,o+(L?1.055:.928)+q*.383-SR.grade*Y*.8,N)',
  ],
  [
    'steady camera: the walls do not throw it',
    'addScaledVector(i,De);let le=Km(n.position,S,b.s,.227);',
    'addScaledVector(i,De);let le=SR.keep(n.position,S,b.s,.227,N);',
  ],
  [
    'steady camera: a look into the bend',
    'Math.abs(b.yawRate)>.1){let Ne=rt(Math.abs(b.yawRate)*.13,0,.29)',
    'SR.turn>0){let Ne=rt(SR.turn*.13,0,.29)',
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
