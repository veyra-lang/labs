// The bundled plate is already a 1,254-square RGB image. Sampling the
// decoded pixels with integer weights keeps brush thresholds stable across
// browser canvas scaling implementations, including half-pixel ties.
export function platePixels(input, side, output) {
  const scale = 1200
  const area = scale * scale
  const base = new Int32Array(600),
    fraction = new Int32Array(600)
  for (let i = 0; i < 600; i++) {
    const p = (2 * i + 1) * side - 600
    base[i] = Math.floor(p / scale)
    fraction[i] = p % scale
  }
  for (let y = 0; y < 600; y++) {
    const fy = fraction[y]
    for (let x = 0; x < 600; x++) {
      const fx = fraction[x]
      const a = 4 * (base[y] * side + base[x]),
        b = a + 4 * side
      const dest = (y * 600 + x) * 4
      for (let k = 0; k < 3; k++) {
        const upper = input[a + k] * (scale - fx) + input[a + 4 + k] * fx
        const lower = input[b + k] * (scale - fx) + input[b + 4 + k] * fx
        output[dest + k] = Math.floor(((scale - fy) * upper + fy * lower + area / 2) / area)
      }
      output[dest + 3] = 255
    }
  }
}
