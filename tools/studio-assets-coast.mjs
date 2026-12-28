import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

export async function northHead(browser, root, variants = ['smooth']) {
  const page = await browser.newPage({
    viewport: { width: 1180, height: 770 },
    acceptDownloads: true,
  })
  page.setDefaultTimeout(20000)
  const results = {}
  try {
    await page.goto(root + 'd/islet/index.html?lang=en')
    await page.locator('body[data-ready=true]').waitFor()
    for (const name of variants) {
      const index = ['block', 'faceted', 'smooth'].indexOf(name)
      await page.locator('[data-coast-mode="' + index + '"]').click()
      const [file] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('#coast-glb').click(),
      ])
      assert.equal(file.suggestedFilename(), 'north-head-' + name + '-0.glb')
      const bytes = read(await file.path())
      const count = Number((await page.locator('#coast-tris').textContent()).replace(/[^0-9]/g, ''))
      results[name] = { bytes, count }
    }
  } finally {
    await page.close()
  }
  return results
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync('.tmp/studio-assets', { recursive: true })
  const browser = await chromium.launch({
    headless: true,
    ...(process.platform === 'darwin' ? { channel: 'chromium', args: ['--use-angle=metal'] } : {}),
  })
  try {
    const variants = await northHead(browser, 'http://127.0.0.1:42173/', [
      'faceted',
      'smooth',
      'block',
    ])
    for (const [name, { bytes, count }] of Object.entries(variants)) {
      write('.tmp/studio-assets/north-head-' + name + '.glb', bytes)
      const doc = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
      console.log(
        name,
        bytes.length,
        count,
        doc.nodes.length,
        doc.meshes.length,
        doc.materials.length,
        bytes.readUInt32LE(12),
      )
    }
  } finally {
    await browser.close()
  }
}
