type EventName = 'start' | 'stop'
type Listeners = {
  [K in EventName as `on${Capitalize<K>}`]: (time: number) => string
}
const game: Listeners = {
  onStart: t => `start at ${t}`,
  onStop: t => `stop at ${t}`,
}
export const replay = game.onStart(120)
