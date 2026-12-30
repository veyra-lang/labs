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
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = ''
