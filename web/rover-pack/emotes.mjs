// A wire id stays stable when the art or the wording changes. No HTML, links,
// image data or fonts are ever read from the sender.
export const EMOTES = Object.freeze({
  send: 'SEND IT!',
  bonk: 'BONK!',
  gg: 'GG',
  fire: 'THIS IS FINE',
  sus: 'SUS',
  win: 'EZ',
  lag: 'LAG!',
  love: 'LOVE IT',
  pit: 'BRB',
  tears: 'MY BAD',
  wait: 'HOLD UP',
  again: 'ONE MORE',
  close: '0.001s',
  lost: 'WHERE?',
  mud: 'CAR WASH?',
  cooked: 'COOKED',
  drift: 'NO BRAKES',
  nap: 'AFK',
})
export const emoteName = id =>
  typeof id === 'string' && Object.hasOwn(EMOTES, id) ? EMOTES[id] : ''
