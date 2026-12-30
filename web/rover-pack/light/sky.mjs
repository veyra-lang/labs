// Light and reflections from the sky of the circuit itself. The game lit every
// circuit with pictures of a room: its lamps showed up on wet roads as white
// fields and on the rover as windows that are not there.
export function sky(T, Room, renderer) {
  const maker = new Room(renderer)
  const scene = new T.Scene()
  // Below the horizon the ground sends back the light of the sky.
  const floor = new T.Shader({
    uniforms: { tone: { value: new T.Color(0, 0, 0) } },
    vertexShader: 'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 tone; void main(){ gl_FragColor=vec4(tone,1.); }',
    side: 2,
  })
  const disc = new T.Mesh(new T.Plane(400, 400), floor)
  disc.rotation.x = -Math.PI / 2
  disc.position.y = -1.6
  scene.add(disc)
  let target = null
  return {
    /** Take a picture of the sky mesh. `ground` is the colour of the land in this light. */
    take(mesh, ground) {
      const home = mesh.parent
      const flare = mesh.material.uniforms.flare.value
      const kept = flare.clone()
      // The disc of the sun is a lamp of its own. Its glow in the air stays.
      flare.multiplyScalar(0.35)
      floor.uniforms.tone.value.copy(ground)
      scene.add(mesh)
      const next = maker.fromScene(scene, 0.02, 0.1, 500)
      flare.copy(kept)
      home.add(mesh)
      target?.dispose()
      target = next
      return target.texture
    },
    dispose() {
      target?.dispose()
      target = null
      maker.dispose()
      floor.dispose()
      disc.geometry.dispose()
    },
  }
}
