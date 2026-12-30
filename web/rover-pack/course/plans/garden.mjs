// Garden Quay: paved, friendly, wide. Every circuit teaches one thing.
export const garden = []

garden[1] = {
  name: 'Copper Canopy',
  theme: 'park',
  laps: 2,
  level: 1,
  idea: 'A figure of eight that jumps over itself.',
  hint: 'Leave the bridge straight, then the drop costs nothing.',
  path: [
    [0, -26, 9],
    [28, -26, 9],
    [28, 8, 9],
    [-26, 24, 8],
    [-26, 48, 8],
    [0, 48, 9],
  ],
  start: 30,
  height: [
    [0, 0],
    ['1<', 0],
    ['2>', 0.9],
    ['3<', 0.5],
    ['3>+5', 0.6],
    ['3>+17', 2.3],
    ['4<-15', 2.3],
    ['4<-3', 0.7],
    ['5', 0.5],
    ['6>', 0],
  ],
  width: [
    [0, 3.6],
    ['2>', 3.6],
    ['2>+8', 4.4],
    ['3<-5', 4],
    ['3>+6', 3],
    ['4<-12', 3],
    ['5', 3.4],
  ],
  ground: [
    [0, 0],
    ['2>', 1],
    ['3<', 0],
    ['3>+4', 2],
    ['4<-6', 0],
  ],
  items: [
    ['split', '2>+1', 15, { width: 1.8, leftHill: 0.7 }],
    ['ledge', '4<-20', 10, { height: 0.5 }],
    ['camber', '5<', 12, { slope: 0.12, side: -1 }],
  ],
  boosts: [['6>+4', 0]],
  places: [
    ['2>+8', 'The fountain'],
    ['4<-12', 'The copper bridge'],
    ['5', 'The bowl'],
  ],
}
