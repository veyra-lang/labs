import test from 'node:test'
import assert from 'node:assert/strict'
import { load, densityVolume } from '@veyra-lang/veyra'
import { TerrainView } from '../packages/engine/terrain.mjs'
import { decodeGLB } from '../packages/engine/assets/glb.mjs'
function terrain() {
  const sim = load('volume Coast[21,21,21] chunk 8 { air, clay, moss }')
  const body = densityVolume(sim, 'Coast')
  body.ball(10, 8, 9, 7)
  return body
}
test('terrain export round trips every surface style including a dirty edge', async () => {
  for (const style of [0, 1, 2]) {
    const body = terrain()
    const view = new TerrainView(body, { style })
    const first = new Uint8Array(await view.glb())
    const decoded = decodeGLB(first)
    assert.ok(decoded.triangles > 0)
    assert.equal(decoded.vertices, view.vertices)
    assert.equal(decoded.triangles, view.triangles)
    assert.deepEqual(new Uint8Array(await view.glb()), first)
    body.tunnel(10, 8, 0, 10, 8, 18, 2)
    assert.ok(body.dirtyChunks().length)
    const after = new Uint8Array(await view.glb())
    assert.notDeepEqual(after, first)
    assert.equal(body.dirtyChunks().length, 0)
    assert.equal(decodeGLB(after).triangles, view.triangles)
    assert.equal(after.byteLength % 4, 0)
    view.dispose()
    assert.equal(view.bytes, 0)
  }
})
