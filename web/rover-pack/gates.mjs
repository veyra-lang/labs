// The marks of split times in the world: a painted line across the road and
// two small flags beside it. One mesh for all of them.
const PAINT = [0.92, 1, 0]
const DARK = [0.05, 0.055, 0.05]

export function gates(T, { scene, track }, marks) {
  const at = []
  const colour = []
  const quad = (a, b, c, d, tone) => {
    for (const p of [a, b, c, a, c, d]) {
      at.push(...p)
      colour.push(...tone)
    }
  }
  const road = (s, d, lift = 0.012) => {
    const p = track.sample((s + track.length) % track.length, d)
    return [p.x, p.y + lift, p.z]
  }
  for (const s of marks) {
    const half = track.sample(s, 0).width - 0.12
    const n = 23
    // A dashed line that leans forward, like the plates of the menus.
    for (let k = 0; k < n; k++) {
      const d0 = -half + (2 * half * k) / n
      const d1 = -half + (2 * half * (k + 1)) / n
      if (k % 2 === 0) quad(road(s, d0), road(s, d1), road(s + 0.1, d1), road(s + 0.1, d0), PAINT)
    }
    for (const side of [-1, 1]) {
      const [x, y, z] = road(s, side * (half + 0.34), 0)
      const yaw = track.sample(s, 0).yaw
      const [cx, cz] = [Math.cos(yaw), Math.sin(yaw)]
      const post = (u, v) => [x + cx * u * side, y + v, z + cz * u * side]
      quad(post(-0.014, 0), post(0.014, 0), post(0.014, 0.78), post(-0.014, 0.78), DARK)
      quad(post(0.014, 0.5), post(0.34, 0.46), post(0.28, 0.76), post(0.014, 0.78), PAINT)
    }
  }
  const shape = new T.Geometry()
  shape.setAttribute('position', new T.Attribute(new Float32Array(at), 3))
  shape.setAttribute('tone', new T.Attribute(new Float32Array(colour), 3))
  const paint = new T.Shader({
    side: 2,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    vertexShader: `attribute vec3 tone;varying vec3 c;varying float far;
      void main(){c=tone;vec4 v=modelViewMatrix*vec4(position,1.);far=-v.z;gl_Position=projectionMatrix*v;}`,
    fragmentShader: `varying vec3 c;varying float far;
      void main(){gl_FragColor=vec4(c*.82,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.Mesh(shape, paint)
  mesh.name = 'Split marks'
  mesh.frustumCulled = false
  scene.add(mesh)
  return {
    dispose() {
      mesh.removeFromParent()
      shape.dispose()
      paint.dispose()
    },
  }
}
