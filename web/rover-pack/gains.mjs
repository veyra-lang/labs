// Written by measure.mjs. Do not edit: run it again when parts, circuits or the
// simulation change. Thousandths of a second per lap, mean of 17 circuits.
export const GAINS = {
  // against the set every rover starts with, on the circuits that suit it best
  homes: {
    mud: 7210,
    rain: 1530,
    studs: 9209,
    cobble: 2765,
    terrain: 7661,
    tracks: 8787,
    winter: 8190,
    slick: 629,
    balloon: 8050,
    paddle: 7031,
    spikes: 9871,
    petrol: 750,
    diesel: 448,
    v8: 839,
  },
  // each step against the step before, on a rover of that level
  steps: {
    turbine: [417, 115, 139, 217, 250],
    tank: [38, 62, 87, 98],
    intake: [87, 110, 119, 146],
    gears: [258, 274, 291, 244],
    springs: [63, 56, 48, 40],
    wing: [70, 75, 80, 77],
    kit: [45, 48, 45, 45],
    frame: [51, 52, 57, 57],
    electric: [190, 207, 238],
    petrol: [213, 175, 181],
    diesel: [211, 237, 271],
    v8: [228, 204, 148],
  },
  // mean speed on a small circuit of each kind of road, in km/h: see ROADS
  paces: {
    road: [23.2, 23.5, 23, 16.7, 12.3, 16.3, 13.7, 21.7, 22.7],
    mud: [23.2, 23.3, 22.7, 21, 21.4, 19.7, 14.8, 20.9, 22.9],
    rain: [23.4, 23.1, 22.9, 15.2, 12.8, 17.1, 14.5, 22.7, 22.5],
    studs: [23.6, 23, 22.2, 16.4, 17.1, 22.8, 22.6, 20.4, 22.4],
    cobble: [23.5, 22.6, 22.7, 17, 14.6, 16.6, 13.9, 22.1, 22.3],
    terrain: [23.8, 23.2, 23.2, 20.1, 19.4, 20.5, 17.1, 22.3, 23.1],
    tracks: [23, 22.3, 21.9, 22.8, 20.9, 22.7, 17.4, 20.6, 23.1],
    winter: [23.7, 23.2, 23.2, 16.3, 16.6, 22.7, 19.8, 23, 23],
    slick: [24.8, 23.5, 24.2, 13.5, 4.3, 12.8, 11.9, 20.3, 22.7],
    balloon: [23.1, 23.1, 22.4, 22.4, 21.4, 22.3, 16.1, 20.6, 23],
    paddle: [21.9, 21.4, 21.5, 21.7, 21, 21.2, 14, 18.7, 21.8],
    spikes: [21.1, 20.7, 22.4, 16.5, 17.8, 21.5, 22.2, 18.2, 19.8],
  },
}
