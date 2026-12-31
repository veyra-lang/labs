// What a rover climbs from standing: for whoever builds a road (course/check.mjs).
//
// Measured on sim/rover.mjs with every kind of rover, tires of the first
// shelf, the throttle fully open. The numbers are those of the weakest kind,
// a little rounded down, and tests/rover-physics.test.mjs drives them. With a
// run-up a rover gets up more than that, but nobody gets a run-up after a fall.

// Rise for each metre of way, in the order of the grounds of the game:
// asphalt, brick, timber, sand, mud, snow, ice, wet pavement, stone.
export const SLOPE = {
  dry: [0.4, 0.4, 0.37, 0.32, 0.32, 0.32, 0.32, 0.34, 0.38],
  wet: [0.38, 0.36, 0.31, 0.32, 0.29, 0.32, 0.32, 0.32, 0.35],
}

// Metres straight up, one step or stairs with a step each metre, on every ground,
// dry and wet. The goose with its small wheels sets this: the others climb 0.2 or more.
export const STEP = 0.15
