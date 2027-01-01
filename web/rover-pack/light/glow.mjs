// Light of lanterns, bulbs and lamp strings on everything near them. All bulbs of a
// circuit are known when it is built. Their light is added up once into a small
// picture seen from above. Every material looks up its place in it, so a hundred
// bulbs cost one texture read.
const SIZE = 224
const REACH = 5.2

/** `bulbs`: arrays of positions, colours (linear) and sizes. Plain data, no browser code. */
export function glowOf({ at, colour, size }, box) {
  const [x0, z0, x1, z1] = box
  const sx = (x1 - x0) / SIZE
  const sz = (z1 - z0) / SIZE
  const sum = new Float32Array(SIZE * SIZE * 5)
  for (let b = 0; b < size.length; b++) {
    const x = at[b * 3]
    const z = at[b * 3 + 2]
    const power = size[b] * size[b] * 9
    // A lamp hangs over the ground. How high does not matter much, so one value will do.
    const high = Math.min(2.4, 0.9 + size[b] * 1.5) ** 2
    const i0 = Math.max(1, Math.floor((x - REACH - x0) / sx))
    const i1 = Math.min(SIZE - 2, Math.ceil((x + REACH - x0) / sx))
    const j0 = Math.max(1, Math.floor((z - REACH - z0) / sz))
    const j1 = Math.min(SIZE - 2, Math.ceil((z + REACH - z0) / sz))
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const far = (x0 + (i + 0.5) * sx - x) ** 2 + (z0 + (j + 0.5) * sz - z) ** 2
        const edge = 1 - far / (REACH * REACH)
        if (edge <= 0) continue
        const e = (power * edge * edge) / (far + high)
        const k = (j * SIZE + i) * 5
        sum[k] += colour[b * 3] * e
        sum[k + 1] += colour[b * 3 + 1] * e
        sum[k + 2] += colour[b * 3 + 2] * e
        sum[k + 3] += e
        sum[k + 4] += e * at[b * 3 + 1]
      }
  }
  let low = Infinity
  let top = -Infinity
  for (let b = 0; b < size.length; b++) {
    low = Math.min(low, at[b * 3 + 1])
    top = Math.max(top, at[b * 3 + 1])
  }
  const range = Math.max(0.5, top - low)
  const data = new Uint8Array(SIZE * SIZE * 4)
  for (let k = 0; k < SIZE * SIZE; k++) {
    for (let q = 0; q < 3; q++)
      data[k * 4 + q] = Math.round(255 * Math.sqrt(Math.min(1, sum[k * 5 + q] / 2)))
    data[k * 4 + 3] = sum[k * 5 + 3]
      ? Math.round((255 * (sum[k * 5 + 4] / sum[k * 5 + 3] - low)) / range)
      : 0
  }
  return { data, size: SIZE, low, range }
}

export function glow(T, Data) {
  const plain = (data, n) => {
    const map = new Data(data, n, n)
    map.minFilter = map.magFilter = 1006
    map.needsUpdate = true
    return map
  }
  const none = plain(new Uint8Array(4), 1)
  const uniforms = {
    ltLampMap: { value: none },
    ltLampBox: { value: new T.V4(0, 0, 0, 0) },
    ltLampHigh: { value: new T.V3(0, 1, 0) }, // lowest lamp, range, strength
  }
  return {
    uniforms,
    /** `mesh`: the points of the game around all bulbs, or nothing. `more`: lamps of other areas. */
    take(mesh, nodes, more = []) {
      this.clear()
      if (!mesh && !more.length) return
      const g = mesh?.geometry.attributes
      const all = {
        at: [...(g?.position.array ?? []), ...more.flatMap(l => l.at)],
        colour: [...(g?.color.array ?? []), ...more.flatMap(l => l.colour)],
        size: [...(g?.size.array ?? []), ...more.map(l => l.size)],
      }
      const box = [Infinity, Infinity, -Infinity, -Infinity]
      for (const n of nodes) {
        box[0] = Math.min(box[0], n.x - 7)
        box[1] = Math.min(box[1], n.z - 7)
        box[2] = Math.max(box[2], n.x + 7)
        box[3] = Math.max(box[3], n.z + 7)
      }
      const made = glowOf(all, box)
      uniforms.ltLampMap.value = plain(made.data, made.size)
      uniforms.ltLampBox.value.set(box[0], box[1], 1 / (box[2] - box[0]), 1 / (box[3] - box[1]))
      uniforms.ltLampHigh.value.set(made.low, made.range, 0)
    },
    dispose() {
      this.clear()
      none.dispose()
    },
    clear() {
      if (uniforms.ltLampMap.value !== none) uniforms.ltLampMap.value.dispose()
      uniforms.ltLampMap.value = none
      uniforms.ltLampHigh.value.z = 0
    },
  }
}

export const GLOW = `
uniform sampler2D ltLampMap;
uniform vec4 ltLampBox;
uniform vec3 ltLampHigh;
vec3 ltLampLight(vec3 at,vec3 n){
  vec4 pool=texture2D(ltLampMap,(at.xz-ltLampBox.xy)*ltLampBox.zw);
  // Nothing above the lamps, and less on faces that look down.
  float under=1.-smoothstep(-.2,1.1,at.y-ltLampHigh.x-pool.a*ltLampHigh.y);
  return pool.rgb*pool.rgb*2.*ltLampHigh.z*under*(.62+.38*n.y);
}
`
