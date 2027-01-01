// Places in the game for sound: the motors, first of all: [name, before, after].
export const places = [
  [
    'everything meets at one desk',
    'e=dg(n,n.destination,void 0,h)',
    'e=dg(n,RP.sound.game(n),void 0,h)',
  ],
  [
    'one room for the race without music or menu buttons',
    'let i=n3(n,e),s=t.channel(e.air,21)',
    'let i=RP.sound.venue(n,e),s=t.channel(e.air,21)',
  ],
  [
    'air and distant rumble follow the same shelter as the vehicle',
    's.play("wind",(m?.029:.105)+g*.044,.81+g*.24,d,.24),r.play("tunnel",m?.151+x*.032:0,.95,d,.204),o.play("pier",y&&!m?.127:0,.91,d,.209)',
    's.play("wind",(.105+g*.044)*(1-.79*RP.sound.shelter()),.81+g*.24,d,.13),r.play("tunnel",(.048+x*.023)*RP.sound.shelter(),.95,d,.17),o.play("pier",y?.127*(1-RP.sound.shelter()):0,.91,d,.17)',
  ],
  [
    'camera-relative sound and head shadow',
    'let c=Fa(n,e,i.headphones),l=Kt(n,c.input,i.motors)',
    'let c=RP.sound.spatial(n,e,i.headphones),l=Kt(n,c.input,i.motors)',
  ],
  [
    'choose the nearest audible motors before allocating audio nodes',
    'o.update(y[_],f,b,v,c.world);for(let A=l.length',
    'o.update(y[_],f,b,v,c.world),RP.sound.audience(y,_,w,S);for(let A=l.length',
  ],
  ['a stable voice budget', 'L=R||E<(l[A]?27:23)', 'L=R||RP.sound.hear(A)&&E<(l[A]?27:23)'],
  [
    'the recorded tire loop is a fallback for the contact model',
    'h.play(k,Y,z,L,J>0?.042:.013)',
    'h.play(k,RP.sound.rolling(o)?0:Y,z,L,J>0?.042:.013)',
  ],
  ['tire slip', 'y.play("sand",fe*.203', 'y.play("sand",engine.roadBed*fe*.203'],
  ['water spray', '_.play("mud",U*Fe*', '_.play("mud",engine.roadBed*U*Fe*'],
  [
    'a motor for a rover near the ear',
    'M=t.channel(u,135+r)',
    'M=t.channel(u,135+r),engine=RP.sound.motor(n,l,s,r,h,o)',
  ],
  [
    'the motor follows its rover; the recorded one steps back',
    'wt(f.gain,(.014+.019*Le+.007*+(ot>0))*je,Y),x.play("idle",.265*je',
    'engine.update(W,z,de,De),wt(f.gain,engine.bed<1?0:(.014+.019*Le+.007*+(ot>0))*je,Y),x.play("idle",engine.bed*.265*je',
  ],
  ['the recorded motor at speed', 'g.play("run",.25*je', 'g.play("run",engine.bed*.25*je'],
  ['a relay clicks only in an electric rover', 'Y>B&&E<.075&&Le', '!engine.fuel&&Y>B&&E<.075&&Le'],
  ['an electric motor rolls out', 'N>.26&&Le<N*.44', '!engine.fuel&&N>.26&&Le<N*.44'],
  [
    'no whistle on a boost pad',
    '(t.shot(u,"switch",Y,.18,1.35*de),Mh(n,u,Y,324,823,.27,.043))',
    't.shot(u,"switch",Y,.18,1.35*de)',
  ],
  [
    'effects of real things, not of oscillators',
    'sg(n,s.ui,r,y,_)',
    'RP.sound.cue(n,s.ui,r,y,_)||sg(n,s.ui,r,y,_)',
  ],
  [
    'a motor stops',
    'function re(W){for(let z of[x,g,m,y,_,M])',
    'function re(W){engine.stop();for(let z of[x,g,m,y,_,M])',
  ],
  [
    'the numbers of all motors in one message',
    '}}return{configure:p',
    '}RP.sound.send()}return{configure:p',
  ],
  [
    'motors run before the green light',
    't.countdown<=0&&At.frame(a,t.me,Zt.camera,c,e)',
    'At.frame(a,t.me,Zt.camera,c,e)',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = ''
