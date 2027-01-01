// node tools/rover-parts-sheet.mjs  — standalone WebGL render of the garage
// kit. Works offline. No screenshots, art exports or extra runtime contexts.
import { writeFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
const file = new URL('../web/rover-pack/files/parts.webp', import.meta.url)
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === 'darwin' ? { channel: 'chromium' } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const here = new URL('./', import.meta.url)
  const js = await build({
    entryPoints: [new URL('./rover-parts-studio.mjs', here).pathname],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'studio',
  })
  const page = await browser.newPage()
  await page.addScriptTag({ content: js.outputFiles[0].text })
  const { count, asset } = await page.evaluate(() => studio.render())
  if (!asset.startsWith('data:image/webp;base64,')) throw Error('WebP unavailable')
  const data = Buffer.from(asset.split(',')[1], 'base64')
  await writeFile(file, data)
  console.log('Rendered', count, 'parts in', data.length, 'bytes.')
} finally {
  await browser.close()
}
