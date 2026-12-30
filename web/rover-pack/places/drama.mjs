// Places in the game for the close moments: a pass on the last metres, a photo finish: [name, before, after].
export const places = [
  [
    'the last metres in slow motion',
    '{credits:0,stars:0},At.cue("finish"),I1()',
    '{credits:0,stars:0},RP.finale(ye,I1)',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = 'finale:{show:Ci,step:Vh,reset:()=>Zt.reset(),cue:n=>At.cue(n)},'
