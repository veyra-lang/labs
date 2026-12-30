// Which shader program a thing needs, remembered with its material.
//
// One material serves single and instanced meshes here (every rover does it).
// three.js then works out the full list of 120 settings and a text of 600
// letters for each change, about 70 times a frame. The answer only depends on
// what is compared here, so it is kept with the material.

export function variants() {
  const memo = new WeakMap()
  return function variant(material, lights, shadows, scene, object, target, renderer) {
    const g = object.geometry
    if (
      !g ||
      material.isNodeMaterial ||
      object.isBatchedMesh ||
      object.isSkinnedMesh ||
      object.morphTexture ||
      g.morphAttributes.position ||
      g.morphAttributes.normal ||
      g.morphAttributes.color ||
      target?.isXRRenderTarget
    )
      return {}
    const a = g.attributes
    const kind =
      (object.isInstancedMesh ? 1 : 0) |
      (object.instanceColor ? 2 : 0) |
      (a.color?.itemSize === 4 ? 4 : 0) |
      (a.tangent ? 8 : 0) |
      (a.normal ? 16 : 0) |
      (a.uv ? 32 : 0) |
      (a.position ? 64 : 0) |
      (object.isPoints ? 128 : 0) |
      (target ? 256 : 0) |
      (renderer.shadowMap.enabled ? 512 : 0) |
      (material.side << 10) |
      (material.map ? 1 << 12 : 0) |
      (material.alphaMap ? 1 << 13 : 0) |
      (material.alphaTest > 0 ? 1 << 14 : 0) |
      (material.transparent ? 1 << 15 : 0) |
      (material.vertexColors ? 1 << 16 : 0) |
      (material.normalMap ? 1 << 17 : 0) |
      (material.roughnessMap ? 1 << 18 : 0) |
      (material.metalnessMap ? 1 << 19 : 0) |
      (material.emissiveMap ? 1 << 20 : 0) |
      (material.aoMap ? 1 << 21 : 0) |
      (material.lightMap ? 1 << 22 : 0) |
      (material.flatShading ? 1 << 23 : 0) |
      (material.toneMapped ? 1 << 24 : 0) |
      (material.blending << 25)
    let list = memo.get(material)
    if (!list) memo.set(material, (list = []))
    for (let i = 0; i < list.length; i++) {
      const m = list[i]
      if (
        m.kind === kind &&
        m.version === material.version &&
        m.lights === lights &&
        m.shadows === shadows &&
        m.environment === scene.environment &&
        m.fog === scene.fog &&
        m.envMap === material.envMap &&
        m.tone === renderer.toneMapping &&
        m.shade === renderer.shadowMap.type
      )
        return m
    }
    if (list.length > 11) list.length = 0
    const m = {
      kind,
      version: material.version,
      lights,
      shadows,
      environment: scene.environment,
      fog: scene.fog,
      envMap: material.envMap,
      tone: renderer.toneMapping,
      shade: renderer.shadowMap.type,
      settings: null,
      key: null,
    }
    list.push(m)
    return m
  }
}
