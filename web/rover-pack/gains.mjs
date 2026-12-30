// Written by measure.mjs. Do not edit: run it again when parts, circuits or the
// simulation change. Thousandths of a second per lap, mean of 17 circuits.
export const GAINS = {
  // against the set every rover starts with, on the circuits that suit it best
  homes: {
    mud: 3446,
    rain: 1093,
    studs: 6251,
    cobble: 1139,
    terrain: 4347,
    tracks: 4258,
    winter: 5548,
    slick: 286,
    balloon: 3857,
    paddle: 3065,
    spikes: 6572,
    petrol: 798,
    diesel: 779,
    v8: 965,
  },
  // each step against the step before, on a rover of that level
  steps: {
    turbine: [1100, 123, 135, 123, 99],
    tank: [51, 164, 89, 58],
    intake: [337, 332, 254, 106],
    gears: [188, 240, 191, 175],
    springs: [114, 132, 119, 92],
    wing: [72, 137, 90, 102],
    kit: [36, 44, 16, 68],
    frame: [35, 45, 67, 71],
    electric: [203, 257, 206],
    petrol: [204, 186, 163],
    diesel: [235, 235, 228],
    v8: [194, 130, 113],
  },
  // mean speed on a small circuit of each kind of road, in km/h: see ROADS
  paces: {
    road: [24.1, 23.5, 22.7, 18.5, 16.2, 18.1, 15.1, 21.7, 22.9],
    mud: [23.2, 22.8, 22.3, 21.2, 21.6, 20.3, 16.1, 21.1, 23],
    rain: [23.7, 23.5, 23.4, 17.5, 16.5, 18.7, 15.8, 23.5, 22.5],
    studs: [23, 22.6, 22, 18.2, 18.8, 22.5, 22.3, 20.7, 22.1],
    cobble: [23.5, 24.1, 22.9, 18.6, 17.5, 18.3, 15.3, 22, 23.9],
    terrain: [23.6, 23.3, 22.8, 20.6, 20.2, 20.9, 18.2, 22.1, 23.2],
    tracks: [22.2, 21.7, 21.4, 22.1, 22.3, 22, 18.3, 20.6, 22.1],
    winter: [23.6, 23.3, 22.7, 18.1, 18.5, 22.5, 20.3, 23.2, 22.6],
    slick: [24.7, 24.3, 23.9, 16.5, 13.2, 15.7, 13.3, 20.7, 23.9],
    balloon: [22.4, 22.3, 22.4, 22, 21.3, 21.9, 17.3, 20.7, 22.6],
    paddle: [21.7, 21.3, 21.3, 23, 21.1, 21.2, 15.4, 19.4, 21.5],
    spikes: [21.2, 20.9, 22.1, 18.2, 19.2, 22.7, 23.9, 19.1, 20.2],
  },
}
