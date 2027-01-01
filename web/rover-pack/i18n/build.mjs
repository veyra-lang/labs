import fs from 'node:fs'
import path from 'node:path'
import { dictionaryFile, languages } from './languages.mjs'
import { checkedTranslations } from './phrases.mjs'

// Only the selected language crosses the network. The optional offline
// installation additionally caches every checked, versioned text file.
export async function writeLanguages(out) {
  let catalogue
  for (const [id] of languages) {
    if (id === 'en') continue
    const { default: raw } = await import(new URL('./messages/' + id + '.mjs', import.meta.url))
    const dict = checkedTranslations(raw)
    const keys = Object.keys(dict).sort().join('\n')
    catalogue ??= keys
    if (catalogue !== keys) throw Error('Incomplete translation: ' + id)
    fs.writeFileSync(path.join(out, dictionaryFile(id)), JSON.stringify(dict))
  }
}
