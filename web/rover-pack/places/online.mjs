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
  ['the code of an invitation', '(ei("ticket")?.value||"")', '(ei("ticket")?.value||Ai.code||"")'],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = 'server:eS,offline:M1,copies:{ps,Fs,Xf},quit:()=>ec(),'
