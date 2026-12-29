// An isolated registry serves exactly the archives already verified by
// verify.mjs. No URL, script or dist metadata is taken from a remote service.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'

export async function loopback(...releases) {
  const metadata = new Map(),
    archives = new Map(),
    requested = []
  for (const { records } of releases)
    for (const { item, pkg, bytes } of records) {
      const path = '/tarballs/' + item.archive
      assert.ok(!archives.has(path))
      archives.set(path, bytes)
      let entry = metadata.get('/' + item.name)
      if (!entry) metadata.set('/' + item.name, (entry = { name: item.name, versions: {} }))
      assert.equal(entry.versions[item.version], undefined)
      entry.versions[item.version] = { ...pkg, dist: { integrity: item.integrity, tarball: path } }
      entry['dist-tags'] = { latest: item.version }
    }
  const server = createServer((req, res) => {
    let path
    try {
      path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1/').pathname)
    } catch {
      res.writeHead(400)
      res.end()
      return
    }
    if (req.method !== 'GET' || req.headers.host !== authority) {
      res.writeHead(403)
      res.end()
      return
    }
    const entry = metadata.get(path)
    if (entry) {
      const versions = Object.fromEntries(
        Object.entries(entry.versions).map(([v, pkg]) => [
          v,
          { ...pkg, dist: { ...pkg.dist, tarball: base + pkg.dist.tarball } },
        ]),
      )
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ ...entry, versions }))
    } else if (archives.has(path)) {
      requested.push(path)
      res.setHeader('content-type', 'application/octet-stream')
      res.end(archives.get(path))
    } else {
      res.writeHead(404)
      res.end('Unknown package')
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const authority = '127.0.0.1:' + server.address().port
  const base = 'http://' + authority
  return {
    registryURL: base + '/',
    requested,
    tarball: (name, version) => metadata.get('/' + name).versions[version].dist.tarball,
    close: () => server.close(),
  }
}
