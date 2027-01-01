// Test the CLI against the generated package layout in Labs. The standalone
// Engine repository has a workspace manifest. Labs creates it at pack time.
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { configs, manifest } from '../npm/manifests.mjs'

export function enginePackage() {
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const pkg = manifest(configs.find(c => c.id === 'engine'))
  const temp = join(root, '.tmp')
  mkdirSync(temp, { recursive: true })
  const dir = mkdtempSync(join(temp, 'engine-fixture-'))
  const remove = () => rmSync(dir, { recursive: true, force: true })
  try {
    const modules = join(dir, 'node_modules', '@veyra-lang')
    const folder = join(modules, 'engine')
    mkdirSync(folder, { recursive: true })
    for (const name of pkg.files) {
      const path = name === 'LICENSE' ? join(root, name) : join(root, 'packages', 'engine', name)
      cpSync(path, join(folder, name), { recursive: true })
    }
    writeFileSync(join(folder, 'package.json'), JSON.stringify(pkg))
    symlinkSync(root, join(modules, 'veyra'), process.platform === 'win32' ? 'junction' : 'dir')
    return { root: pathToFileURL(folder + '/'), remove }
  } catch (e) {
    remove()
    throw e
  }
}
