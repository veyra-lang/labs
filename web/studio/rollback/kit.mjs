// Standalone commands for the downloaded project. Verification uses
// the editable rules, not the older rules embedded in index.html.
import { readFileSync as read, lstatSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Rollback, verifyMatch, readMatch } from './engine/rollback/index.mjs'
import { writeOutputs } from './build-support.mjs'

const mode = process.argv[2] ?? '--build'
const utf8 = name => read(name, 'utf8')
const rules = utf8('lantern.vey')
const encoded = Buffer.from(rules).toString('base64')
const config = { hz: 60, frames: 1200, prediction: 36 }
const existing = utf8('index.html')
function verify() {
  for (const players of [2, 3, 4]) {
    const peers = Array.from(
      { length: players },
      (_, seat) => new Rollback(rules, { ...config, players, seat }),
    )
    try {
      for (
        let clock = 0;
        clock < config.frames + 200 && !peers.every(p => p.status === 'finished');
        clock++
      ) {
        const packets = peers.map(p => p.step((p.tick + p.seat * 8) % 89 === 0 ? 3 : 0).packet)
        for (const p of peers)
          for (let seat = 0; seat < players; seat++)
            if (seat !== p.seat && (clock + seat) % 5 !== 0) p.receive(packets[seat], seat)
      }
      const result = peers[0].snapshot()
      if (!peers.every(p => p.status === 'finished' && p.snapshot().hash === result.hash))
        throw Error('The players did not converge.')
      console.log(
        players +
          ' players agreed on all ' +
          result.tick +
          ' ticks. Final checksum ' +
          result.hash +
          '.',
      )
    } finally {
      for (const peer of peers) peer.dispose()
    }
  }
  if (lstatSync('recording.json', { throwIfNoEntry: false })) {
    const take = readMatch(utf8('recording.json'))
    const final = verifyMatch(rules, take)
    console.log('Recording verified through tick ' + final.tick + '.')
  }
}
function preview() {
  const pattern =
    /(<script (?:id="rules" type="text\/plain"|type="text\/plain" id="rules")>)[A-Za-z0-9+/=]+(<\/script>)/g
  if (existing.match(pattern)?.length !== 1) throw Error('Restore the original index.html.')
  return existing.replace(pattern, (_, left, right) => left + encoded + right)
}
async function rebuild() {
  const { build } = await import('esbuild')
  const { zipSync } = await import('fflate')
  const files = {}
  for (const name of [...JSON.parse(utf8('source-list.json')), 'source-list.json']) {
    if (
      !/^[a-zA-Z0-9_./-]+$/.test(name) ||
      name.startsWith('/') ||
      name.includes('..') ||
      !lstatSync(name).isFile()
    )
      throw Error('Invalid project source.')
    files[name] = read(name)
  }
  const bytes = zipSync(files, { level: 9, mtime: new Date(2025, 0, 1) })
  const result = await build({
    entryPoints: ['web/app.mjs'],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    write: false,
    minify: true,
    target: 'es2022',
    legalComments: 'none',
    charset: 'utf8',
    define: { __LANTERN_PACKAGE__: JSON.stringify(Buffer.from(bytes).toString('base64')) },
  })
  const code = result.outputFiles[0].text.replaceAll(/<\/script/gi, '<\\\/script')
  const hash = createHash('sha256').update(code.replace(/\r\n?/g, '\n')).digest('base64')
  const policy =
    "default-src 'none'; script-src 'wasm-unsafe-eval' 'sha256-" +
    hash +
    "'; script-src-attr 'none'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; base-uri 'none'; form-action 'none'"
  return utf8('web/index.html')
    .replace(
      '<meta charset="utf-8">',
      () =>
        '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
        policy +
        '">',
    )
    .replace('/*STYLE*/', () => utf8('web/style.css'))
    .replace('/*RULES*/', () => encoded)
    .replace('/*PROGRAM*/', () => code)
}
if (mode === '--test') verify()
else if (mode === '--preview' || mode === '--build') {
  const game = new Rollback(rules, config)
  try {
    game.step(0)
  } finally {
    game.dispose()
  }
  const page = mode === '--preview' ? preview() : await rebuild()
  writeOutputs('dist', { 'index.html': page })
  console.log('Open dist/index.html to play.')
} else throw Error('Use npm test, npm run preview or npm run build.')
