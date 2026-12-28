import * as T from 'three'

// The simulation owns one small extraction buffer, reused for every chunk.
// Keep GPU geometry for unchanged chunks, including across single brush strokes.
export class TerrainView {
  constructor(volume, { material, color, style = 2, spacing = 1 } = {}) {
    this.volume = volume
    this.group = new T.Group()
    this.group.name = volume.spec.name
    this.chunks = new Map()
    this.ownsMaterial = !material
    this.material = material ?? new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 })
    this.color =
      color ?? ((x, y, z, normal, id, output) => output.setHSL((id * 0.182) % 1, 0.3, 0.44))
    this.triangles = 0
    this.vertices = 0
    this.bytes = 0
    this.style = -1
    this.setStyle(style, spacing)
  }
  setStyle(style, spacing = this.volume.spacing) {
    if (!Number.isInteger(style) || style < 0 || style > 2)
      throw RangeError('Choose style 0, 1 or 2.')
    if (
      !Number.isInteger(spacing) ||
      ![1, 2, 4, 8, 16, 32].includes(spacing) ||
      !this.volume.detail(spacing)
    )
      throw RangeError('Spacing must be a power of two within the chunk edge.')
    if (this.style !== style) {
      this.volume.markAll()
      this.style = style
    }
    return this.update()
  }
  #build(data, chunk) {
    const geometry = new T.BufferGeometry()
    const { positions, normals, indices, materials, vertices, triangles } = data
    const flat = this.style !== 2
    const count = flat ? indices.length : vertices
    const xyz = new Float32Array(3 * count)
    const rgb = new Float32Array(3 * count)
    const directions = new Float32Array(3 * count)
    const P = new T.BufferAttribute(xyz, 3),
      N = new T.BufferAttribute(directions, 3)
    geometry.setAttribute('position', P)
    geometry.setAttribute('normal', N)
    geometry.setAttribute('color', new T.BufferAttribute(rgb, 3))
    if (flat) {
      for (let j = 0; j < count; j++) {
        const i = indices[j] * 3
        P.setXYZ(j, positions[i], positions[i + 1], positions[i + 2])
      }
      geometry.computeVertexNormals()
    } else {
      xyz.set(positions)
      directions.set(normals)
      geometry.setIndex(new T.BufferAttribute(Uint16Array.from(indices), 1))
    }
    const p = new T.Vector3(),
      n = new T.Vector3(),
      color = new T.Color()
    const colorAt = j => {
      p.fromBufferAttribute(P, j)
      n.fromBufferAttribute(N, j)
      let tag = materials[flat ? indices[j] : j]
      if (this.style === 0) {
        const x = ((j / 3) | 0) * 3
        const h = this.volume.spacing
        const center = (axis, dir) =>
          Math.round(
            ((P.getComponent(x, axis) + P.getComponent(x + 1, axis) + P.getComponent(x + 2, axis)) /
              3 -
              h * 0.5 * dir) /
              h,
          ) * h
        tag = this.volume.material(center(0, n.x), center(1, n.y), center(2, n.z)) || tag
      }
      this.color(p.x, p.y, p.z, n, tag, color)
      rgb[3 * j] = color.r
      rgb[3 * j + 1] = color.g
      rgb[3 * j + 2] = color.b
    }
    for (let i = 0; i < count; i++) {
      if (this.style === 0 && i % 3) {
        const j = i - (i % 3)
        rgb[i * 3] = rgb[j * 3]
        rgb[i * 3 + 1] = rgb[j * 3 + 1]
        rgb[i * 3 + 2] = rgb[j * 3 + 2]
      } else colorAt(i)
    }
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    const mesh = new T.Mesh(geometry, this.material)
    mesh.name = 'chunk-' + chunk
    mesh.castShadow = mesh.receiveShadow = true
    const bytes =
      xyz.byteLength +
      directions.byteLength +
      rgb.byteLength +
      (geometry.index?.array.byteLength ?? 0)
    return { mesh, bytes, vertices: count, triangles }
  }
  #drop(k) {
    const old = this.chunks.get(k)
    if (!old) return
    this.triangles -= old.triangles
    this.vertices -= old.vertices
    this.bytes -= old.bytes
    this.group.remove(old.mesh)
    old.mesh.geometry.dispose()
    this.chunks.delete(k)
  }
  update(limit = Infinity) {
    if (!(limit === Infinity || (Number.isInteger(limit) && limit > 0)))
      throw RangeError('Positive chunk limit required.')
    const start = performance.now()
    const dirty = this.volume.dirtyChunks()
    let processed = 0,
      extraction = 0
    for (const k of dirty) {
      if (processed === limit) break
      const t = performance.now()
      const data = this.volume.mesh(k, this.style)
      extraction += performance.now() - t
      processed++
      let next
      try {
        if (data.triangles) next = this.#build(data, k)
      } catch (err) {
        // Retry with fresh views after a host material callback fails.
        this.volume.markAll()
        throw err
      }
      this.#drop(k)
      if (!next) continue
      this.chunks.set(k, next)
      this.group.add(next.mesh)
      this.triangles += next.triangles
      this.vertices += next.vertices
      this.bytes += next.bytes
    }
    this.last = {
      processed,
      pending: dirty.length - processed,
      extraction,
      elapsed: performance.now() - start,
      triangles: this.triangles,
      vertices: this.vertices,
      bytes: this.bytes,
    }
    return this.last
  }
  async glb() {
    if (this.volume.dirtyChunks().length) this.update()
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
    // Exports keep the indexed or flat topology currently on screen. Procedural
    // lighting and atmosphere are scene effects, independent of the geometry.
    const snapshot = new T.Group()
    snapshot.name = this.group.name
    snapshot.userData = {
      style: this.style,
      spacing: this.volume.spacing,
      triangles: this.triangles,
    }
    const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 })
    for (const [chunk, { mesh }] of [...this.chunks].sort(([a], [b]) => a - b)) {
      const frozen = new T.Mesh(mesh.geometry, paint)
      frozen.name = 'chunk-' + chunk
      snapshot.add(frozen)
    }
    try {
      return await new GLTFExporter().parseAsync(snapshot, { binary: true, onlyVisible: true })
    } finally {
      snapshot.clear()
      paint.dispose()
    }
  }
  dispose() {
    for (const index of this.chunks.keys()) this.#drop(index)
    this.group.removeFromParent()
    if (this.ownsMaterial) this.material.dispose()
  }
}
