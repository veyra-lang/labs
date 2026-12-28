// Stop descending before reaching the landing pad.
export function landing(speed: number, thrust: number): number {
  let altitude = 90
  for (let frame = 0; frame < 60; frame++) {
    altitude -= speed
    speed = Math.max(0, speed - thrust)
  }
  return altitude
}
export const clearance = landing(8, 0.5)
