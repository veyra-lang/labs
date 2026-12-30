// Everything a circuit needs is on the graphics card before the race.

/**
 * Draw the whole circuit once, behind the loading screen: things behind the
 * camera, hidden parts, empty sets of sparks. Their shaders, buffers and
 * textures are then on the graphics card, and no first sight of a bend or a
 * first flame holds up a frame of the race.
 */
export function prepare(T, renderer, scene, camera, direct) {
  const was = []
  scene.traverse(o => {
    // Another number of lights would ask for other shaders.
    if (o.isLight) return
    const drawn = o.isMesh || o.isPoints || o.isLine || o.isSprite
    if (o.visible && (!drawn || (!o.frustumCulled && o.count !== 0))) return
    was.push(o, o.visible, o.frustumCulled, o.count)
    o.visible = true
    if (drawn) {
      o.frustumCulled = false
      if (o.count === 0) o.count = 1
    }
  })
  const target = new T.Target(8, 8)
  const gl = renderer.getContext()
  try {
    // On the lowest level the picture goes straight to the canvas: a corner of it will do.
    if (direct) {
      renderer.setScissorTest(true)
      renderer.setScissor(0, 0, 8, 8)
    } else renderer.setRenderTarget(target)
    renderer.render(scene, camera)
    // Wait for the card here and not in the first bend.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
  } finally {
    renderer.setScissorTest(false)
    renderer.setRenderTarget(null)
    target.dispose()
    for (let i = 0; i < was.length; i += 4) {
      const o = was[i]
      o.visible = was[i + 1]
      o.frustumCulled = was[i + 2]
      if (o.count !== was[i + 3]) o.count = was[i + 3]
    }
  }
}
