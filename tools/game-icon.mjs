// Encode the existing three-sail mark at the pixel sizes used in Finder.
// Build-time tooling only. The game has no font or image library dependency.
import { Resvg } from '@resvg/resvg-js'
import { mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const mark = read('brand/mark.svg', 'utf8').trim()
const art = mark
  .replace('<svg ', '<svg x="20" y="20" width="60" height="60" ')
  .replace('currentColor', '#fff8e9')
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
  <defs>
    <linearGradient id="warm" x1="0%" y1="0%" x2="14%" y2="100%">
      <stop offset="0" stop-color="#ff773e"/>
      <stop offset="1" stop-color="#e43f11"/>
    </linearGradient>
  </defs>
  <rect x="7" y="7" width="86" height="86" rx="19" fill="url(#warm)"/>
  ${art}
</svg>`

function icon(type, payload) {
  const block = Buffer.alloc(8)
  block.write(type, 'ascii')
  block.writeUInt32BE(payload.length + 8, 4)
  return Buffer.concat([block, payload])
}
function makeIcon(svg, id) {
  const encoded = new Map()
  const parts = []
  for (const [type, n] of Object.entries({
    icp4: 16,
    icp5: 32,
    icp6: 64,
    ic07: 128,
    ic08: 256,
    ic09: 512,
    ic10: 1024,
    ic11: 32,
    ic12: 64,
    ic13: 256,
    ic14: 512,
  })) {
    if (!encoded.has(n)) {
      const png = new Resvg(svg, {
        fitTo: { mode: 'width', value: n },
        font: { loadSystemFonts: false },
      })
        .render()
        .asPng()
      assert.equal(png.readUInt32BE(16), n)
      assert.equal(png.readUInt32BE(20), n)
      encoded.set(n, png)
    }
    parts.push(icon(type, encoded.get(n)))
  }
  const file = icon('icns', Buffer.concat(parts))
  const path = 'packages/studio/gen/' + id + '.icns'
  if (process.argv.includes('--check'))
    assert.deepEqual(read(path), file, 'Run node tools/game-icon.mjs')
  else {
    mkdirSync('packages/studio/gen', { recursive: true })
    write(path, file)
  }
  console.log(id + ' icon', file.length, 'bytes')
}
makeIcon(svg, 'game')
makeIcon(
  svg.replace('#ff773e', '#252b2e').replace('#e43f11', '#111518').replace('#fff8e9', '#ff713b'),
  'studio',
)
