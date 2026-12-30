// Places in the game for the circuits: their shape, their ideas, what moves on them: [name, before, after].
export const places = [
  [
    'the road of a circuit',
    '"Choose a circuit from 0 to 49.");return T3(',
    '"Choose a circuit from 0 to 49.");if(!T3.old&&RoverPack.known(n))return RoverPack.circuit(n);return T3(',
  ],
  [
    'the circuit in the lists',
    'let[t,i]=n,s=n[9];return{id:e,region:Math.floor(e/10),name:t,theme:i,laps:s,par:S3[e]}',
    'let[t,i]=n,s=n[9];return RoverPack.entry(e,{id:e,region:Math.floor(e/10),name:t,theme:i,laps:s,par:S3[e]})',
  ],
  [
    'the help with steering knows lanes and holes',
    'h=n.sample(e.s),u=n.sample(e.s+l),f=e.vx',
    'h=n.sample(e.s),u=n.sample(e.s+l,RP.lead(n,e.s+l,e.d)),f=e.vx',
  ],
  // The scenery: a road that crosses itself, land beside water and holes.
  [
    'the elements of the road: before the layout',
    'Tm(l),bm(l)',
    'RP.tracks.begin(l),Tm(l),bm(l),RP.tracks.laid(l)',
  ],
  [
    'the land under a bridge belongs to the lower road',
    'let T=i[A],R=M(T.x,T.z);',
    'let T=i[A];if(T.deck)continue;let R=M(T.x,T.z);',
  ],
  [
    'the land under a bridge: far away',
    'let G=i[k],B=(G.x-E)**2+(G.z-L)**2;B<N&&(N=B)',
    'let G=i[k],B=(G.x-E)**2+(G.z-L)**2;!G.deck&&B<N&&(N=B)',
  ],
  [
    'the land under a bridge: the list',
    'let G=i[k];(G.x-E)**2+(G.z-L)**2<=V&&C.push(G)',
    'let G=i[k];!G.deck&&(G.x-E)**2+(G.z-L)**2<=V&&C.push(G)',
  ],
  [
    'parts of the road that move are drawn on their own',
    'm=RP.lay(e,x,g);r.vertex(m,',
    'm=RP.lay(e,x,g),SK=RP.tracks.sunk(e,x);SK&&(m.y-=SK);r.vertex(m,',
  ],
  ['steep land: the picture is not pulled down', 'l,C*.22,N*.22)', 'l,(C+V*.7)*.22,(N+V*.7)*.22)'],
  [
    'the elements of the road',
    'l.finishLights(),l.commit()',
    'RP.tracks.build(),l.finishLights(),l.commit()',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = ''
