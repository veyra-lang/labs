// An independent test player. Enumerate legal orders for the four cards
// in the current hand. It sees only the hand and public damage forecasts,
// never the next draw. Replay each proposed win from a fresh campaign.
import { Timeline } from '../src/index.mjs'

function turn(vm, history, weight) {
  const { exports: e, arrays: a } = vm
  let best = -Infinity,
    chosen,
    path = []
  function evaluate() {
    const n = e.incoming()
    const hp = e.hp.value - (e.intent.value === 0 ? n : 0)
    const foe = e.foe.value + (e.intent.value === 2 ? n : 0)
    const shield = e.armour.value + (e.intent.value === 1 ? n : 0)
    if (foe === 0) return 10000 + hp
    if (hp === 0) return -10000 - foe
    // Armour slows later strikes. Retribution can speed up a short bout.
    return hp * weight - foe - shield * 0.52 + (e.applies(3) ? 1 : 0)
  }
  function visit() {
    const value = evaluate()
    if (value > best || (value === best && chosen.length > path.length)) {
      best = value
      chosen = path.slice()
    }
    const mask = a.legal[0]
    for (let i = 0; i < 4; i++) {
      if (!(mask & (1 << i))) continue
      const id = a.hand[i]
      for (let law = 0; law <= (id === 5 ? 3 : 0); law++) {
        if (id === 5 && !e.available(law)) continue
        history.save()
        if (!e.enact(i, law)) throw Error('The move mask and the court disagree.')
        path.push(id === 5 ? ['edict', i, law] : ['play', i, id])
        visit()
        path.pop()
        history.rewind()
      }
    }
  }
  visit()
  return chosen
}
export function solution(vm, number) {
  const e = vm.exports,
    history = new Timeline(vm, { steps: 5 })
  for (const [weight, first, second, gift] of [
    [0.74, 3, 2, 1],
    [1.0, 2, 3, 1],
    [0.45, 3, 2, 1],
    [0.85, 3, 1, 1],
    [0.6, 2, 3, 0],
    [1.25, 3, 2, 1],
  ]) {
    if (!e.challenge(number)) throw Error('Bad trial number')
    const tape = []
    while (e.turns.value < 32 && e.outcome.value !== -1) {
      if (e.outcome.value === 2) return tape
      if (e.outcome.value === 1) {
        const law = e.act.value === 0 ? first : second
        if (!e.seal(law, gift)) throw Error('Cannot seal law')
        tape.push(['seal', law, gift])
        continue
      }
      const choices = turn(vm, history, weight)
      for (const action of choices) {
        if (!e.enact(action[1], action[0] === 'edict' ? action[2] : 0))
          throw Error('Cannot replay this choice')
        tape.push(action)
      }
      if (!e.outcome.value) {
        e.finish()
        tape.push(['finish'])
      }
    }
  }
}
