// Both the block and density kernels use the same chunk order.
export function worldLayout(spec, template) {
  const { name, side, palette } = spec
  for (const [key, axis] of [
    ['width', 'X'],
    ['height', 'Y'],
    ['depth', 'Z'],
  ])
    spec['chunk' + axis] = Math.ceil(spec[key] / side)
  spec.chunks = spec.chunkX * spec.chunkY * spec.chunkZ
  const constants = [
    'width',
    'height',
    'depth',
    'side',
    'chunkX',
    'chunkY',
    'chunkZ',
    'chunks',
  ].map(k => 'const V_' + k + ' = ' + spec[k])
  constants.push('const V_shift = ' + Math.log2(side), 'const V_colors = ' + palette.length)
  for (const [i, n] of palette.entries()) constants.push('const V_' + n + ' = ' + i)
  return (constants.join('\n') + '\n' + template).replace(/(?<![\p{L}\p{N}\p{M}_])V_/gu, name + '_')
}
