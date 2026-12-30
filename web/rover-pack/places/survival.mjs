// Places in the game for the survival rule: [name, before, after].
export const places = [
  [
    'survival: a race that ends by its rule',
    'c.tick>=y+Math.min(190,t.length===1?52:190))){m=!0;break}',
    'c.tick>=y+Math.min(190,t.length===1?52:190))||RP.over(c)){m=!0;break}',
  ],
  [
    'survival: nobody waits for who is out',
    '&&!c.cars.every(k=>k.finished);',
    '&&!c.cars.every(k=>k.finished||k.out);',
  ],
  ['survival: results', 'let v=N3(c.cars,t)', 'let v=RP.rank(c,N3(c.cars,t))'],
  [
    'survival: results at once',
    't.local.drive(Math.min(e,-t.countdown),r)',
    'RP.hurry(t,q=>t.local.drive(q,r),Math.min(e,-t.countdown))',
  ],
  ['survival: whose results', 'ye.me=Math.max(0,i)', 'ye.me=RP.self(ye,Math.max(0,i))'],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = ''
