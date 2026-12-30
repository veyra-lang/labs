// A careful clerk tries every order of the four cards in hand. The clerk
// reads only what the table shows and never the next deal.
import { Timeline } from '../../src/index.mjs'

export function clerk({ exports: e, arrays: a }, history) {
  function hand(weight) {
    let best = -Infinity,
      chosen = [],
      path = []
    function worth() {
      const n = e.incoming(),
        hp = e.hp.value - (e.intent.value === 0 ? n : 0),
        foe = e.foe.value + (e.intent.value === 2 ? n : 0),
        shield = e.armour.value + (e.intent.value === 1 ? n : 0)
      if (e.foe.value === 0) return 10000 + e.hp.value
      if (hp <= 0) return -10000 - foe
      return hp * weight - foe - shield * 0.52 + (e.applies(3) ? 1 : 0)
    }
    function visit() {
      const value = worth()
      if (value > best || (value === best && chosen.length > path.length)) {
        best = value
        chosen = path.slice()
      }
      if (e.outcome.value) return
      const mask = a.legal[0]
      for (let i = 0; i < 4; i++) {
        if (!(mask & (1 << i))) continue
        const id = a.hand[i]
        for (let law = 0; law <= (id === 5 ? 3 : 0); law++) {
          if (id === 5 && !e.available(law)) continue
          history.save()
          e.enact(i, law)
          path.push([i, law])
          visit()
          path.pop()
          history.rewind()
        }
      }
    }
    visit()
    return chosen
  }
  // Plays one duel to its end. `end` closes a turn, `limit` counts turns.
  return function duel(weight, end = e.finish, limit = 40) {
    for (let n = 0; n < limit && !e.outcome.value; n++) {
      for (const [i, law] of hand(weight)) e.enact(i, law)
      if (!e.outcome.value) end()
    }
    return e.outcome.value
  }
}

// The fewest turns in which the clerk wins the daily court.
export function courtPar(vm, open) {
  const e = vm.exports,
    duel = clerk(vm, new Timeline(vm, { steps: 6 }))
  let best = 0
  for (const [weight, first, second, gift] of [
    [0.74, 3, 2, 1],
    [1, 2, 3, 1],
    [0.45, 3, 2, 1],
    [0.85, 3, 1, 1],
    [0.6, 2, 3, 0],
  ]) {
    open()
    while (duel(weight) === 1) e.seal(e.act.value === 0 ? first : second, gift)
    const turns = e.turns.value
    if (e.outcome.value === 2 && (!best || turns < best)) best = turns
  }
  return best
}
