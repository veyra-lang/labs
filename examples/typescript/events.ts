type Action =
  { kind: 'collect'; coins: number } | { kind: 'spend'; cost: number } | { kind: 'reset' }

function apply(wallet: number, action: Action): number {
  switch (action.kind) {
    case 'collect':
      return wallet + action.coins
    case 'spend':
      return Math.max(0, wallet - action.cost)
    case 'reset':
      return 0
  }
}
export const balance = apply(12, { kind: 'spend', cost: 5 })
