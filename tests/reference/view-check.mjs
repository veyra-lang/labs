// A view has no executable nodes. Resolve it against authored declarations
// and the final storage layout. Never expose an internal scratch buffer by
// guessing a lowered name.
import { fail } from '../../src/parser.mjs'
import { constantScope } from '../../src/check.mjs'
const parts = {
  net: new Set(['input', 'target', 'output', 'weights', 'bias', 'grad']),
  world: new Set(['cells']),
  volume: new Set(['density', 'cells']),
  packet: new Set(['bytes']),
}
export function checkViews(views, defs, mod) {
  if (views.length > 32) fail(views[32].t, 'Use at most 32 views in one module.', 'V2403')
  const names = new Map()
  const constants = constantScope()
  for (const d of defs) {
    if (d.test !== undefined) continue
    constants.record(d)
    names.set(d.id.text, d)
  }
  const written = new Set(),
    arrays = new Map(mod.arrays.map(v => [v.name, v]))
  return views.map(v => {
    const title = v.title.trim()
    if (
      !title ||
      title.length > 100 ||
      /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/u.test(title) ||
      !title.isWellFormed()
    )
      fail(v.id, 'A view title needs 1 to 100 characters on one line.', 'V2404')
    if (written.has(title)) fail(v.id, 'View titles must be unique.', 'V2405')
    written.add(title)
    let count
    const channels = v.columns.map(({ base, member }) => {
      const decl = names.get(base.text)
      let key
      if (!member && ['buffer', 'tensor'].includes(decl?.kind)) key = base.text
      if (member && decl?.kind === 'field' && decl.fields.some(f => f.id.text === member.text))
        key = base.text + '.' + member.text
      if (member && parts[decl?.kind]?.has(member.text)) key = base.text + '_' + member.text
      const array = arrays.get(key)
      const label = base.text + (member ? '.' + member.text : '')
      if (!array || array.flex || array.kind === 'mask')
        fail(
          member ?? base,
          'Cannot draw ' + label + '.',
          'V2406',
          'Choose a fixed buffer, a tensor or a named column such as particles.x.',
        )
      if (count !== undefined && array.size !== count)
        fail(member ?? base, 'Both coordinates must have the same number of samples.', 'V2407')
      count = array.size
      return { key, label }
    })
    const kind = v.mode.text
    const spec = { kind, title, count, channels }
    if (kind === 'heatmap') {
      const [width, height] = v.dims.map(constants.readInt)
      if (
        !Number.isSafeInteger(width) ||
        !Number.isSafeInteger(height) ||
        width < 1 ||
        height < 1 ||
        width * height !== count
      )
        fail(
          v.mode,
          'The width and height must be positive constants whose product is ' + count + '.',
          'V2408',
          'The first dimension counts columns. The second counts rows.',
        )
      Object.assign(spec, { width, height })
    }
    return spec
  })
}
