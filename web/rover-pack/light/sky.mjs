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
  let spare = null
  // Passes that are still to be drawn for the next picture.
  const jobs = []

  /** Draw the sky into the source of the maker and filter it, now or as a list of jobs. */
  function shoot(mesh, ground) {
    const home = mesh.parent
    const flare = mesh.material.uniforms.flare.value
    const kept = flare.clone()
    // The disc of the sun is a lamp of its own. Its glow in the air stays.
    flare.multiplyScalar(0.35)
    floor.uniforms.tone.value.copy(ground)
    scene.add(mesh)
    const made = maker.fromScene(scene, 0.02, 0.1, 500)
    flare.copy(kept)
    home.add(mesh)
    return made
  }
  /** One side of a cube. What a pass needs was written down when it was planned. */
  function side({ to, mip, material, values }, face) {
    const old = renderer.getRenderTarget()
    for (const name in values) material.uniforms[name].value = values[name]
    maker._boxMesh.material = material
    const wide = to.width >> mip
    const auto = to.texture.mipmapsAutoUpdate
    // Smaller copies are made once, after the last side.
    if (face < 5) to.texture.mipmapsAutoUpdate = false
    to.viewport.set(0, 0, wide, wide)
    renderer.setRenderTarget(to, face, mip)
    renderer.render(maker._boxMesh, maker._cubeCamera.children[face])
    to.viewport.set(0, 0, to.width, to.height)
    to.texture.mipmapsAutoUpdate = auto
    renderer.setRenderTarget(old)
  }
  return {
    /** Take a picture of the sky mesh. `ground` is the colour of the land in this light. */
    take(mesh, ground) {
      jobs.length = 0
      const next = shoot(mesh, ground)
      target?.dispose()
      target = next
      return target.texture
    },
    /**
     * The same in the middle of a race, a little in every frame, so that none of them
     * takes longer. Call `step` until it returns the new picture.
     */
    plan(mesh, ground) {
      if (!target || typeof maker._renderCube !== 'function') return false
      jobs.length = 0
      spare ??= maker._allocateTarget()
      maker._allocateTarget = () => spare
      maker._renderCube = (to, mip, material) => {
        const values = {}
        for (const name in material.uniforms) values[name] = material.uniforms[name].value
        jobs.push({ to, mip, material, values, face: 0 })
      }
      shoot(mesh, ground)
      delete maker._allocateTarget
      delete maker._renderCube
      return true
    },
    step() {
      const job = jobs[0]
      if (!job) return null
      // The second size costs more than all the others together.
      const until = job.mip === 1 ? job.face + 2 : 6
      while (job.face < until) side(job, job.face++)
      if (job.face < 6) return null
      jobs.shift()
      if (jobs.length) return null
      const old = target
      target = spare
      spare = old
      return target.texture
    },
    get busy() {
      return jobs.length > 0
    },
    dispose() {
      jobs.length = 0
      target?.dispose()
      spare?.dispose()
      target = spare = null
      maker.dispose()
      floor.dispose()
      disc.geometry.dispose()
    },
  }
}
