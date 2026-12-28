// Let npm resolve the transitive packages. Display those dependencies
// in the picker without adding them to the application manifest.
export function plan(info, keys, { peers = true, dev = false } = {}) {
  const wanted = new Set(keys)
  const modules = new Set()
  const extras = {}
  const add = key => {
    if (modules.has(key)) return
    const pkg = Object.hasOwn(info.items, key) ? info.items[key] : null
    if (!pkg) throw RangeError('Unknown Veyra module')
    modules.add(key)
    Object.assign(extras, pkg.peers)
    pkg.requires.forEach(add)
  }
  for (const key of wanted) add(key)
  const entries = []
  const deps = {}
  const packages = Object.keys(info.items).filter(k => modules.has(k))
  for (const key of packages) {
    if (!wanted.has(key)) continue
    const { name, version } = info.items[key]
    entries.push(info.registry ? name : name + '@' + version)
    deps[name] = info.registry ? '^' + version : version
  }
  if (peers)
    for (const [name, version] of Object.entries(extras).sort(([a], [b]) => (a < b ? -1 : 1))) {
      entries.push(name + '@' + version)
      deps[name] = version
    }
  const command = packages.length ? ['npm install' + (dev ? ' -D' : ''), ...entries].join(' ') : ''
  const fragment = JSON.stringify({ [dev ? 'devDependencies' : 'dependencies']: deps }, null, 2)
  return {
    packages,
    command,
    fragment,
    extras: Object.keys(extras).sort(),
    added: packages.filter(key => !wanted.has(key)),
  }
}
