// An exported game needs no compiler, npm install or network requests.
export function gamePage(template, scene, bytes) {
  const blocks = []
  for (let i = 0; i < bytes.length; i += 16384)
    blocks.push(String.fromCharCode(...bytes.subarray(i, i + 16384)))
  const data = JSON.stringify({ scene, wasm: btoa(blocks.join('')) })
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
  const token = '/*SCENE*/'
  if (template.indexOf(token) < 0 || template.indexOf(token) !== template.lastIndexOf(token))
    throw Error('Expected exactly one scene in the game template.')
  return template.replace(token, () => data)
}
