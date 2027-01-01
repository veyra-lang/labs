import { SERVER } from '../address.mjs'

// Places in the game for the connection, rooms, records: [name, before, after].
export const places = [
  [
    'the address in the security policy',
    'data: wss://mp.leonida-drive.io/rally/ws"',
    `data: ${SERVER}"`,
  ],
  ['the address of the server', 'eS="wss://mp.leonida-drive.io/rally/ws"', `eS="${SERVER}"`],
  ['the connection', 'r=o1({url:eS,', 'r=RP.client({url:eS,'],
  [
    'the saved name when the page has no field for it',
    'ei("call-sign")?.value?.trim()||"Racer"',
    'ei("call-sign")?.value?.trim()||we.name||"Racer"',
  ],
  ['the code of an invitation', '(ei("ticket")?.value||"")', '(Ai.code||ei("ticket")?.value||"")'],
  [
    'the circuit of a quick race',
    'r.quick({track:o,skill:c})',
    'r.quick({track:o,skill:c,wish:Ai.wish,rival:!0})',
  ],
  [
    'the rule of a new room',
    'r.create({track:o,laps:a,skill:c,fill:l,equal:h})',
    'r.create({track:o,laps:a,skill:c,fill:l,equal:h,rule:Ai.rule,...Ai.room})',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
// classic(id) is a circuit as today's server drives it, with grooves in its snow.
export const host =
  'server:eS,copies:{ps,Fs,Xf},quit:()=>ec(),' +
  'classic:id=>{T3.old=!0;try{return So(id)}finally{T3.old=!1}},'
