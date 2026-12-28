// Keep unrelated files intact and publish the HTML only after its assets.
// A modified generated file is treated as user-owned on the next build.
import {
  readFileSync,
  writeFileSync,
  lstatSync,
  renameSync,
  unlinkSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  rmdirSync,
  realpathSync,
} from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { digest, inside } from './project.mjs'

const marker = '.veyra-build.json'
const stamp = 'veyra-build/1'

function destination(dir, name) {
  const path = resolve(dir, name)
  if (
    !inside(dir, path) ||
    !name ||
    name.split('/').some(k => !k || k.startsWith('.')) ||
    name.includes('\\')
  )
    throw Error('Invalid build output path')
  let folder = dirname(path)
  while (folder !== dir) {
    const stat = lstatSync(folder, { throwIfNoEntry: false })
    if (stat && !stat.isDirectory()) throw Error('Unsafe output directory for ' + name)
    folder = dirname(folder)
  }
  return path
}

export function publish(config, files) {
  const dir = config.outDir
  if (inside(dir, config.root))
    throw Error('Use a regular output directory outside the project root’s ancestors.')
  let parent = dir
  while (!lstatSync(parent, { throwIfNoEntry: false })) parent = dirname(parent)
  if (realpathSync(parent) !== parent)
    throw Error('The output directory cannot point through a symbolic link.')
  if (parent === dirname(dir) && parent !== dir) return firstPublish(dir, files)
  mkdirSync(dir, { recursive: true })
  const canonical = realpathSync(dir)
  if (canonical !== dir)
    throw Error('Use a regular output directory outside the project root’s ancestors.')
  const record = join(dir, marker)
  const stat = lstatSync(record, { throwIfNoEntry: false })
  let old = Object.create(null)
  if (stat) {
    if (!stat.isFile()) throw Error('Invalid output manifest')
    const manifest = JSON.parse(readFileSync(record, 'utf8'))
    if (manifest.format !== stamp || !manifest.files || Array.isArray(manifest.files))
      throw Error('Unknown output manifest')
    old = manifest.files
  }
  const next = Object.create(null)
  const writes = [],
    stale = []
  for (const name of new Set([...Object.keys(old), ...files.keys()])) {
    const path = destination(dir, name)
    const stat = lstatSync(path, { throwIfNoEntry: false })
    if (
      stat &&
      (!stat.isFile() || !Object.hasOwn(old, name) || digest(readFileSync(path)) !== old[name])
    ) {
      if (files.has(name))
        throw Error('Refusing to overwrite an unrelated or modified output ' + name)
      continue
    }
    if (!files.has(name)) {
      if (stat) stale.push(path)
      continue
    }
    const hash = digest(files.get(name))
    next[name] = hash
    if (!stat || old[name] !== hash) writes.push(name)
  }
  if (!writes.length && !stale.length && JSON.stringify(next) === JSON.stringify(old))
    return { written: [], removed: 0 }
  const stage = mkdtempSync(join(dir, '.publish-'))
  try {
    for (const name of writes) {
      const staged = join(stage, name)
      mkdirSync(dirname(staged), { recursive: true })
      writeFileSync(staged, files.get(name))
    }
    writeFileSync(join(stage, marker), JSON.stringify({ format: stamp, files: next }) + '\n')
    writes.sort((a, b) => Number(a === 'index.html') - Number(b === 'index.html'))
    for (const name of writes) {
      const path = destination(dir, name)
      mkdirSync(dirname(path), { recursive: true })
      renameSync(join(stage, name), path)
    }
    for (const path of stale) unlinkSync(path)
    renameSync(join(stage, marker), record)
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
  return { written: writes, removed: stale.length }
}

// Only use the directory commit on a genuinely absent output. A private
// parent keeps concurrent staging areas separate. The nested directory
// inherits the same permissions as a normal mkdir for the public site.
function firstPublish(dir, files) {
  const parent = dirname(dir)
  const stage = mkdtempSync(join(parent, '.publish-'))
  const site = join(stage, 'site')
  const next = Object.create(null)
  let committed = false
  try {
    mkdirSync(site)
    for (const [name, bytes] of files) {
      const path = destination(site, name)
      const folder = dirname(path)
      if (folder !== site) mkdirSync(folder, { recursive: true })
      writeFileSync(path, bytes, { flag: 'wx' })
      next[name] = digest(bytes)
    }
    writeFileSync(join(site, marker), JSON.stringify({ format: stamp, files: next }) + '\n', {
      flag: 'wx',
    })
    if (realpathSync(site) !== site || lstatSync(dir, { throwIfNoEntry: false }))
      throw Error('Output directory changed during build.')
    renameSync(site, dir)
    committed = true
    return {
      written: [...files.keys()].sort(
        (a, b) => Number(a === 'index.html') - Number(b === 'index.html'),
      ),
      removed: 0,
    }
  } finally {
    if (committed) rmdirSync(stage)
    else rmSync(stage, { recursive: true, force: true })
  }
}
