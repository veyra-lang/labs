// Places in the game for sound: the motors, first of all: [name, before, after].
export const places = [
  [
    'everything meets at one desk',
    'e=dg(n,n.destination,void 0,h)',
    'e=dg(n,RP.sound.master(n),void 0,h)',
  ],
  [
    'a motor for a rover near the ear',
    'M=t.channel(u,135+r)',
    'M=t.channel(u,135+r),engine=RP.sound.motor(n,l,s,r)',
  ],
  [
    'the motor follows its rover; the recorded one steps back',
    'wt(f.gain,(.014+.019*Le+.007*+(ot>0))*je,Y),x.play("idle",.265*je',
    'engine.update(W,z),wt(f.gain,engine.bed<1?0:(.014+.019*Le+.007*+(ot>0))*je,Y),x.play("idle",engine.bed*.265*je',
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
