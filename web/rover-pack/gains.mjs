// Written by measure.mjs. Do not edit: run it again when parts, circuits or the
// simulation change. Thousandths of a second per lap, mean of 17 circuits.
export const GAINS = {
  // against the set every rover starts with, on the circuits that suit it best
  homes: {
    mud: 6900,
    rain: 1458,
    studs: 8942,
    cobble: 2592,
    terrain: 7288,
    tracks: 8399,
    winter: 7933,
    slick: 631,
    balloon: 7686,
    paddle: 6716,
    spikes: 9600,
    petrol: 754,
    diesel: 435,
    v8: 831,
  },
  // each step against the step before, on a rover of that level
  steps: {
    turbine: [414, 112, 137, 199, 259],
    tank: [38, 65, 89, 92],
    intake: [87, 110, 121, 142],
    gears: [251, 291, 276, 243],
    springs: [63, 58, 49, 38],
    wing: [73, 75, 82, 77],
    kit: [48, 53, 46, 43],
    frame: [49, 47, 58, 57],
    electric: [190, 214, 236],
    petrol: [211, 172, 173],
    diesel: [218, 235, 262],
    v8: [234, 196, 127],
  },
  // the simulation against the sums of figures.mjs: a factor, seconds, seconds
  feel: {
    top: 0.997,
    start: 0.029,
    climb: 0.173,
  },
  // mean speed on a small circuit of each kind of road, in km/h: see ROADS
  paces: {
    road: [22.5, 23.6, 23, 16.9, 13, 16.5, 13.9, 21.7, 22.7],
    mud: [23.2, 23.3, 22.7, 21, 21.4, 19.8, 15, 20.9, 23.7],
    rain: [23.4, 23.9, 22.9, 15.5, 13.4, 17.3, 14.7, 22.7, 22.6],
    studs: [23.6, 23, 22.2, 16.6, 17.3, 22.8, 22.6, 20.4, 22.4],
    cobble: [23.5, 22.6, 22.7, 17.1, 14.9, 16.7, 14.1, 22.1, 22.3],
    terrain: [23.8, 23.2, 23.2, 20.2, 19.4, 20.5, 17.2, 22.3, 23.1],
    tracks: [23, 22.3, 21.9, 22.8, 22.3, 22.7, 17.5, 20.7, 23.1],
    winter: [23.7, 23.2, 23.2, 16.5, 16.7, 22.7, 19.8, 23, 23.1],
    slick: [24.8, 23.5, 24.2, 14, 8.5, 13.4, 12.2, 20.3, 22.8],
    balloon: [23.1, 23.1, 23.2, 22.4, 21.3, 22.3, 16.3, 20.6, 23],
    paddle: [21.9, 21.4, 21.5, 21.7, 21, 21.2, 14.2, 18.8, 21.8],
    spikes: [21.1, 20.8, 22.4, 16.6, 17.8, 21.6, 22.2, 18.3, 19.8],
  },
}
