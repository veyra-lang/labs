// Export the actual high detail meshes of the race to Blender, part by part.
// node tools/rover-workshop/kit.mjs > .tmp/workshop.json
import { running, shape } from '../../web/rover-pack/parts/kit.mjs'
import { full } from '../../web/rover-pack/upgrades.mjs'

const kit = {}
const data = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64')
function take(key, model, part) {
  const lo = part?.first ?? 0,
    hi = part?.last ?? model.position.length / 3
  kit[key] = {
    points: data(model.position.subarray(lo * 3, hi * 3)),
    colors: data(model.color.subarray(lo * 3, hi * 3)),
    finish: data(model.finish.subarray(lo * 4, hi * 4)),
    normal: data(model.normal.subarray(lo * 3, hi * 3)),
    indices: data(Uint32Array.from(model.index.subarray(part?.start ?? 0, part?.end), i => i - lo)),
  }
}
const v8 = full('mud', 'v8')
const model = shape(v8, 2)
for (const p of model.body.parts)
  if (
    /^(?:turbine|engine|bumper-|blower|exhaust|wing|arch-|lamprack|spots|scope|cage|skirt-|diffuser|splitter)/.test(
      p.name,
    )
  )
    take(p.name, model.body, p)
for (const key of ['diesel', 'petrol', 'electric']) {
  const actual = shape(full('road', key), 2).body
  for (const part of actual.parts)
    if (part.line === 'engine' && part.name !== 'cradle') take(key + '-' + part.name, actual, part)
}
for (const [tire, wheels, accent] of [
  ['mud', 4, '#f5fb00'],
  ['slick', 2, '#bdc2cc'],
  ['rain', 1, '#f05227'],
  ['road', 3, '#eef1ff'],
  ['spikes', 3, '#ffeb00'],
  ['terrain', 2, '#ff5136'],
])
  take(tire, running('tire', 2, { ...v8, tire, wheels }, undefined, accent))
take('coil', running('leg', 2, v8))
process.stdout.write(JSON.stringify(kit))
