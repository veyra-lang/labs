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
    turbine: [730, 161, 109, -132, -140],
    tank: [91, 132, 40, 2],
    intake: [437, 340, 78, 2],
    gears: [242, 205, 100, 53],
    springs: [101, 186, 126, 138],
    wing: [77, 109, 117, 233],
    kit: [46, 53, 45, 45],
    frame: [78, 41, 5, 33],
    electric: [250, 267, 116],
    petrol: [210, 177, 94],
    diesel: [243, 243, 109],
    v8: [198, 134, 71],
  },
}
