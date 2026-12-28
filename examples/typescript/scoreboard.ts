// A stable rank counts the players already ahead of a new score.
export function rank(players: number[], score: number): number {
  let position = 1
  for (let i = 0; i < players.length; i++) {
    if (players[i] >= score) {
      position += 1
    }
  }
  return position
}
export const place = rank([100, 91, 82, 61], 82)
