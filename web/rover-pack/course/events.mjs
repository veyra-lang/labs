// Weather and sunlight keep time with the race clock, never with the
// driver's position. A fast first lap sees the whole event. Slower laps
// find what it left behind, including the puddles on the racing line.
// Each step is [percent of a fast lap, weather, strength].
const tour = (show, colour, dawn, flag, steps) => ({ show, colour, hours: [dawn, flag], steps })
export const EVENTS = {
  51: tour('Air show', 0xd72035, 15.5, 19.5, [
    [0, 'wind', 0.62],
    [28, 'rain', 0.55],
    [63, 'clear'],
  ]),
  52: tour('Sky lanterns', 0xe64024, 18.9, 22.1, [
    [0, 'rain', 0.38],
    [32, 'fog', 0.5],
    [62, 'clear'],
  ]),
  53: tour('Crystal arches', 0x028bc8, 4.3, 9.8, [
    [0, 'fog', 0.67],
    [23, 'snow', 0.45],
    [49, 'rain', 0.46],
    [71, 'clear'],
  ]),
  54: tour('Rising tide', 0xff6d1a, 15.4, 20.1, [
    [0, 'wind', 0.48],
    [21, 'storm', 0.78],
    [51, 'rain', 0.42],
    [72, 'clear'],
  ]),
  55: tour('Big wheel', 0xde2876, 18.2, 21, [
    [0, 'rain', 0.38],
    [36, 'wind', 0.65],
    [70, 'clear'],
  ]),
  56: tour('Solar eclipse', 0xe6a215, 11.5, 18.8, [
    [0, 'clear'],
    [18, 'wind', 0.65],
    [38, 'dust', 0.54],
    [56, 'cloud', 0.44],
    [73, 'clear'],
  ]),
  57: tour('Sky train', 0x6253cc, 4.2, 7.5, [
    [0, 'fog', 0.55],
    [34, 'storm', 0.65],
    [55, 'wind', 0.55],
    [72, 'clear'],
  ]),
  58: tour('Leaf vortex', 0xdb1d23, 16.4, 20.1, [
    [0, 'clear'],
    [19, 'wind', 0.85],
    [45, 'rain', 0.68],
    [68, 'clear'],
  ]),
  59: tour('Regatta', 0x017b9a, 3.6, 11.4, [
    [0, 'fog', 0.5],
    [13, 'wind', 0.63],
    [29, 'storm', 0.78],
    [45, 'clear'],
    [62, 'rain', 0.52],
    [79, 'clear'],
  ]),
  60: tour('24 hour relay', 0x1558a1, 11, 35, [
    [0, 'clear'],
    [10, 'rain', 0.53],
    [24, 'storm', 0.7],
    [37, 'fog', 0.51],
    [48, 'snow', 0.45],
    [58, 'wind', 0.7],
    [68, 'dust', 0.48],
    [79, 'clear'],
  ]),
  61: tour('Balloon launch', 0xf56e31, 4.3, 8.8, [
    [0, 'fog', 0.67],
    [27, 'snow', 0.41],
    [55, 'wind', 0.44],
    [72, 'clear'],
  ]),
  62: tour('Cable railway', 0xea3827, 13.5, 19.1, [
    [0, 'wind', 0.4],
    [18, 'snow', 0.53],
    [43, 'blizzard', 0.55],
    [67, 'clear'],
  ]),
  63: tour('Ore crusher', 0xf2a721, 5.1, 12.1, [
    [0, 'clear'],
    [19, 'dust', 0.55],
    [42, 'storm', 0.75],
    [65, 'wind', 0.6],
    [77, 'clear'],
  ]),
  64: tour('Radio array', 0xd34536, 16.1, 22.9, [
    [0, 'rain', 0.52],
    [18, 'storm', 0.72],
    [37, 'fog', 0.52],
    [53, 'snow', 0.44],
    [72, 'clear'],
  ]),
  65: tour('Watermill', 0x178689, 6.1, 12.1, [
    [0, 'rain', 0.52],
    [25, 'storm', 0.66],
    [50, 'wind', 0.54],
    [71, 'clear'],
  ]),
  66: tour('Polar portals', 0x11adb9, 16.5, 22.3, [
    [0, 'clear'],
    [18, 'rain', 0.57],
    [42, 'blizzard', 0.56],
    [61, 'fog', 0.53],
    [75, 'clear'],
  ]),
  67: tour('Wind farm', 0x007f84, 3.1, 10.1, [
    [0, 'fog', 0.68],
    [15, 'wind', 0.8],
    [28, 'blizzard', 0.45],
    [45, 'clear'],
    [61, 'storm', 0.6],
    [78, 'clear'],
  ]),
  68: tour('Eruption', 0xf04420, 17.4, 23.2, [
    [0, 'wind', 0.55],
    [20, 'dust', 0.55],
    [42, 'storm', 0.73],
    [67, 'clear'],
  ]),
  69: tour('Avalanche', 0x1474bb, 4, 11.8, [
    [0, 'rain', 0.43],
    [17, 'snow', 0.56],
    [35, 'blizzard', 0.63],
    [51, 'wind', 0.58],
    [68, 'fog', 0.55],
    [79, 'clear'],
  ]),
  70: tour('Northern crown', 0xe7b632, 5, 26, [
    [0, 'fog', 0.44],
    [10, 'rain', 0.54],
    [22, 'storm', 0.75],
    [34, 'snow', 0.51],
    [46, 'blizzard', 0.61],
    [59, 'wind', 0.6],
    [71, 'clear'],
  ]),
}

// Keep this independent of laps and seed. Online and local time trials use
// different wrappers, but their clock always advances at 120 ticks/second.
export const showLength = length => Math.max(16, Math.round(length / 10.8))
