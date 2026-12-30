// Written by measure.mjs. Do not edit: run it again when parts, circuits or the
// simulation change. Thousandths of a second per lap, mean of 17 circuits.
export const GAINS = {
  // against the set every rover starts with, on the circuits that suit it best
  homes: {
    mud: 7241,
    rain: 1519,
    studs: 9224,
    cobble: 2771,
    terrain: 7683,
    tracks: 8818,
    winter: 8204,
    slick: 630,
    balloon: 8080,
    paddle: 7061,
    spikes: 9888,
    petrol: 749,
    diesel: 447,
    v8: 833,
  },
  // each step against the step before, on a rover of that level
  steps: {
    turbine: [402, 118, 138, 217, 236],
    tank: [37, 67, 87, 94],
    intake: [84, 112, 118, 140],
    gears: [253, 282, 279, 243],
    springs: [58, 57, 48, 40],
    wing: [63, 83, 74, 77],
    kit: [44, 51, 47, 43],
    frame: [48, 52, 58, 58],
    electric: [191, 212, 235],
    petrol: [211, 173, 178],
    diesel: [219, 225, 267],
    v8: [235, 187, 139],
  },
  // the simulation against the sums of figures.mjs: a factor, seconds, seconds
  feel: {
    top: 0.997,
    start: 0.034,
    climb: 0.196,
  },
  // mean speed on a small circuit of each kind of road, in km/h: see ROADS
  paces: {
    road: [23.2, 23.6, 23, 16.7, 12.2, 16.3, 13.7, 21.7, 22.7],
    mud: [23.2, 23.3, 22.7, 21, 21.3, 19.7, 14.8, 20.9, 22.9],
    rain: [24.3, 23.1, 22.9, 15.2, 12.8, 17.1, 14.5, 22.7, 22.5],
    studs: [23.6, 23, 22.2, 16.4, 17.1, 22.8, 22.6, 20.4, 22.4],
    cobble: [23.5, 22.6, 22.7, 16.9, 14.5, 16.5, 13.9, 22.1, 22.3],
    terrain: [23.8, 23.2, 23.2, 20.1, 19.3, 20.4, 17.1, 22.3, 23.1],
    tracks: [23, 22.3, 21.9, 22.8, 21.5, 22.7, 17.4, 20.6, 23.1],
    winter: [23.7, 23.2, 23.2, 16.3, 16.5, 22.7, 19.8, 23, 23],
    slick: [24.8, 23.5, 24.2, 13.5, 4.2, 12.8, 11.9, 20.3, 21.9],
    balloon: [23.1, 23.1, 22.4, 22.4, 21.3, 22.3, 16.1, 20.6, 23],
    paddle: [21.9, 21.4, 21.5, 21.7, 21, 21.2, 14, 18.7, 21.8],
    spikes: [21.1, 20.7, 22.4, 16.5, 17.7, 21.5, 22.2, 18.2, 19.7],
  },
}
