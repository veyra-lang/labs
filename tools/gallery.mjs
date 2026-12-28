import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { catalog, preview } from '../gallery/catalog.mjs'
import { englishStudy, withStudyRu } from '../gallery/localize.mjs'
import { text } from './build.mjs'
import { buildEntry } from './gallery-entry.mjs'
export { buildEntry, family } from './gallery-entry.mjs'
export async function allDemos(only = []) {
  const proof = existsSync('results/proof.json') ? JSON.parse(text('results/proof.json')) : {}
  for (const meta of catalog.slice(1).concat(preview.filter(m => only.includes(m.id)))) {
    if (only.length && !only.includes(meta.id)) continue
    try {
      await buildEntry(withStudyRu(meta, proof[meta.id]), englishStudy(proof[meta.id]))
    } catch (err) {
      console.error(meta.id, String(err))
      throw err
    }
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await allDemos(process.argv.slice(2))
