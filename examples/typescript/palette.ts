type Terrain = 'forest' | 'rock' | 'sea'
type RGB = readonly [number, number, number]
const palette = {
  forest: [32, 90, 67],
  rock: [209, 195, 175],
  sea: [13, 118, 144],
} as const satisfies Record<Terrain, RGB>
export const blue = palette.sea[2]
