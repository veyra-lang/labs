// Verify the same editable game through an installed @veyra-lang/engine
// package, the source hook or the local compiler in a downloaded archive.
import assert from 'node:assert/strict'
import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  symlinkSync,
} from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { execFileSync } from 'node:child_process'
import { unzipSync, strFromU8 } from 'fflate'
const source = read(new URL('../web/studio/rollback/lantern.vey', import.meta.url), 'utf8')
export function check({ Rollback, verifyMatch, readMatch, MatchReplay, compareMatches }) {
  assert.equal(typeof MatchReplay, 'function')
  assert.equal(typeof compareMatches, 'function')
  for (const players of [2, 3, 4]) {
    const peers = Array.from(
      { length: players },
      (_, seat) => new Rollback(source, { players, seat, hz: 60, prediction: 36, frames: 1200 }),
    )
    const delays = []
    try {
      let counter = 0
      while (!peers.every(p => p.status === 'finished') && counter++ < 1800) {
        const messages = peers.map(p => {
          const t = p.tick + 1
          return p.step(
            t <= 24 ? (p.seat === 1 && t === 8 ? 3 : 0) : (t - 1 + p.seat * 8) % 89 === 0 ? 3 : 0,
          ).packet
        })
        for (const p of peers)
          for (let i = 0; i < players; i++)
            if (i !== p.seat) {
              if (p.seat === 0 && i === 1 && counter >= 8 && counter < 24) delays.push(messages[i])
              else p.receive(messages[i], i)
            }
        if (counter === 24) {
          const p = peers[0]
          assert.equal(p.snapshot().values.interception, 16)
          assert.equal(p.stats.largest, 17)
          for (const data of delays) p.receive(data, 1)
        }
      }
      const main = peers[0]
      assert.equal(main.status, 'finished')
      const take = readMatch(JSON.stringify(main.recording()))
      const final = verifyMatch(source, take)
      for (const p of peers) {
        assert.deepEqual(p.snapshot(), final)
        assert.deepEqual(p.recording(), take)
      }
      assert.equal(final.tick, 1200)
      assert.deepEqual(compareMatches(source, take, take), {
        equalThrough: 1200,
        identical: true,
        first: null,
      })
      {
        const tape = new MatchReplay(source, take)
        assert.equal(tape.seek(15).values.interception, -1)
        assert.equal(tape.seek(16).values.interception, 16)
        assert.deepEqual(tape.seek(1200), final)
        tape.dispose()
      }
      console.log(
        players +
          ' pilots, ' +
          main.tick +
          ' ticks, checksum ' +
          final.hash +
          ', ' +
          main.stats.capacityBytes +
          ' history bytes, replay and comparison verified',
      )
    } finally {
      for (const p of peers) p.dispose()
    }
  }
}
function archive(name) {
  const root = resolve('.tmp/studio-rollback')
  if (!/^(chromium|webkit)-[0-9]+-(?:direct|legacy)-project\.zip$/.test(name))
    throw Error('Use an archive from studio-rollback-test.')
  const files = unzipSync(read(resolve(root, name)))
  assert.equal(strFromU8(files['lantern.vey']), source)
  assert.equal(strFromU8(files['build.mjs']), read('web/studio/rollback/kit.mjs', 'utf8'))
  const target = mkdtempSync(resolve(root, 'rebuild-'))
  try {
    for (const [name, bytes] of Object.entries(files)) {
      if (!/^[a-z0-9A-Z._-]+(?:\/[a-zA-Z0-9._-]+)*$/.test(name) || name.includes('..'))
        throw Error('Invalid archive path.')
      const output = resolve(target, name)
      mkdirSync(dirname(output), { recursive: true })
      write(output, bytes)
    }
    const run = (...opts) =>
      execFileSync(process.execPath, ['build.mjs', ...opts], {
        cwd: target,
        encoding: 'utf8',
        stdio: 'pipe',
        timeout: 45000,
      })
    const tested = run('--test')
    assert.match(tested, /4 players agreed/)
    assert.match(tested, /Recording verified/)
    run('--preview')
    assert.deepEqual(read(resolve(target, 'dist/index.html')), Buffer.from(files['index.html']))
    const edited = source.replace('sprint = 42', 'sprint = 50')
    assert.notEqual(source, edited)
    write(resolve(target, 'lantern.vey'), edited)
    assert.throws(
      () => run('--test'),
      e => /different game rules/.test(e.stderr),
    )
    renameSync(resolve(target, 'recording.json'), resolve(target, 'historical.json'))
    assert.match(run('--test'), /4 players agreed/)
    run('--preview')
    const probe = () => {
      const html = read(resolve(target, 'dist/index.html'), 'utf8')
      assert(html.includes(Buffer.from(edited).toString('base64')))
      return html
    }
    write(resolve(root, 'preview-edited.html'), probe())
    // Resolve the package's declared file dependency without registry
    // access. The bundler, Three and fflate are installed in the checkout.
    const scope = resolve(target, 'node_modules/@veyra-lang')
    mkdirSync(scope, { recursive: true })
    symlinkSync(resolve(target, 'vendor/veyra'), resolve(scope, 'veyra'), 'junction')
    run()
    write(resolve(root, 'rebuilt-edited.html'), probe())
    console.log('Verified edited inputs, replay mismatch, offline preview and full rebuild.')
  } finally {
    rmSync(target, { recursive: true, force: true })
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const consumer = process.argv.find(s => s.startsWith('--consumer='))
  const bundle = process.argv.find(s => s.startsWith('--archive='))
  if (consumer) {
    const command =
      "import * as engine from '@veyra-lang/engine/rollback'; import {check} from " +
      JSON.stringify(import.meta.url) +
      '; check(engine)'
    execFileSync(process.execPath, ['--input-type=module', '--eval', command], {
      cwd: resolve(consumer.slice(11)),
      stdio: 'inherit',
    })
  } else if (bundle) archive(bundle.slice(10))
  else check(await import('@veyra-lang/engine/rollback'))
}
