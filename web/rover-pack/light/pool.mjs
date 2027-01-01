// The mirror in wet roads. The game draws the scene once more from below the road.
// Here: the size and kind of that picture, and a wider view, because with turbo
// the camera of the race sees more than the mirror did, and the reflection was
// missing at both sides of the picture.
const HALF = 1016
const LINEAR = 1006
const SMOOTH = 1008

export function pool(T, quality) {
  const [w, h] = quality === 1 ? [512, 288] : quality === 3 ? [1344, 756] : [960, 540]
  const target = new T.Target(w, h, {
    type: HALF,
    minFilter: SMOOTH,
    magFilter: LINEAR,
    generateMipmaps: true,
    depthBuffer: true,
    samples: quality === 1 ? 2 : 4,
  })
  return { target, w, h }
}
/** Make a projection see `extra` degrees more in height, and 4 % on top. */
export function widen(matrix, fov, extra) {
  const rad = Math.PI / 360
  const k = Math.tan(fov * rad) / (Math.tan((fov + extra) * rad) * 1.04)
  matrix.elements[0] *= k
  matrix.elements[5] *= k
  return matrix
}
