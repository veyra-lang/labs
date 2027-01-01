// Written by measure.mjs. Do not edit: run it again when parts, circuits or the
// simulation change. Thousandths of a second per lap, mean of 17 circuits.
export const GAINS = {
  // against the set every rover starts with, on the circuits that suit it best
  homes: {
    mud: 5723,
    rain: 1851,
    studs: 7597,
    cobble: 2203,
    terrain: 6393,
    tracks: 7408,
    winter: 7536,
    slick: 1393,
    balloon: 7030,
    paddle: 5909,
    spikes: 6668,
    petrol: 2612,
    diesel: 1588,
    v8: 2767,
    v6: 2084,
    v10: 2388,
    v12: 2615,
  },
  // each step against the step before, on a rover of that level
  steps: {
    turbine: [445, 130, 164, 256, 323],
    tank: [41, 80, 84, 90],
    intake: [126, 147, 169, 261],
    gears: [421, 449, 461, 461],
    springs: [84, 75, 70, 66],
    wheels: [130, 149, 189, 217],
    wing: [101, 98, 93, 89],
    kit: [88, 64, 59, 55],
    frame: [44, 43, 51, 52],
    electric: [330, 333, 355],
    petrol: [325, 349, 408],
    diesel: [310, 341, 359],
    v8: [427, 422, 420],
    v6: [320, 353, 362],
    v10: [451, 403, 457],
    v12: [357, 358, 457],
  },
  // the simulation against the sums of figures.mjs: a factor, seconds, seconds
  feel: {
    top: 0.997,
    start: 0.027,
    climb: 0.18,
  },
  // mean speed on a small circuit of each kind of road, in km/h: see ROADS
  paces: {
    road: [25.5, 24.4, 20.6, 16.9, 13, 16.5, 13.9, 21.7, 23.5],
    mud: [22.3, 23.3, 21, 21, 23.3, 20, 15, 20.9, 23.7],
    rain: [24.3, 21.5, 22, 15.5, 13.4, 17.3, 14.7, 23.6, 22.6],
    studs: [23.6, 22.2, 22.2, 16.6, 17.3, 23.1, 20.4, 20.4, 22.4],
    cobble: [24.3, 25.7, 23.5, 17.1, 14.9, 16.7, 14.1, 22.1, 25.2],
    terrain: [24.7, 23.2, 23.2, 20.2, 19.4, 20.5, 17.2, 22.3, 23.9],
    tracks: [23, 22.3, 21.9, 22.8, 22.3, 22.6, 17.5, 20.7, 23.1],
    winter: [24.6, 22.3, 21.5, 16.5, 16.7, 22.7, 19.8, 23.1, 23.1],
    slick: [27.8, 25.5, 24.9, 14, 8.5, 13.4, 12.2, 20.3, 24.6],
    balloon: [21.5, 23.1, 23.2, 22.4, 21.3, 22.3, 16.3, 20.6, 23.7],
    paddle: [21.9, 21.4, 21.5, 24.1, 21, 21.2, 14.2, 18.8, 21.8],
    spikes: [21.1, 20.8, 22.4, 16.6, 17.8, 22.3, 25.2, 18.3, 19.8],
  },
}
