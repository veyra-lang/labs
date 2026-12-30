// Places in the game for surfaces, tracks of wheels, spray, confetti: [name, before, after].
export const places = [
  ['tracks: the maps', 'n.maps.roadAtlas=h,vb(n),', 'n.maps.roadAtlas=h,RP.prints(n),'],
  [
    'road shader: its parts',
    't.onBeforeCompile=i=>{i.uniforms.rallyBase=',
    't.onBeforeCompile=i=>{let RD=e&&RP.paving(n);i.uniforms.rallyBase=',
  ],
  [
    'road shader: name',
    '()=>e?"rally-paving":"rally-built"',
    '()=>e?"rally-paving"+n.quality:"rally-built"',
  ],
  ['road shader: inputs', 'tb+(e?ib:"")', 'tb+(e?RD.pars:"")'],
  ['road shader: ground', 'e?sb:nb', 'e?RD.map:nb'],
  [
    'road shader: light',
    ',rb).replace("#include <opaque_fragment>",(e?ob:"")',
    ',e?RD.normal:rb).replace("#include <opaque_fragment>",(e?RD.light:"")',
  ],
  ['spray from the wheels', 'p=Ym(r,C,i),', 'p=RP.spray(r,C,i),'],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = 'Data:zn,Loader:oa,'
