// Verify the local results of the release journeys. A startup screenshot
// alone is never a completed journey. Use --games and --workshop for the
// optional suites, --all to require both.
import assert from 'node:assert/strict'
import { readFileSync as read, writeFileSync as write, statSync } from 'node:fs'
import { catalog } from '../gallery/catalog.mjs'
import { entries, route } from '../web/workshop/entries.mjs'
import { version } from '../src/index.mjs'

const args = process.argv.slice(2)
const option = (key, defaultValue) =>
  args.find(s => s.startsWith('--' + key + '='))?.split('=')[1] ?? defaultValue
const root = '.tmp/jury-studio/release'
const engine = option('browser', 'chromium')
assert(['chromium', 'webkit'].includes(engine))
const widths = option('widths', '320,1440').split(',').map(Number)
const record = args.includes('--record')
const include = group => record || args.includes('--all') || args.includes('--' + group)
const games = catalog.filter(t => t.game).map(t => t.id)
const programs = catalog.filter(t => !t.game).map(t => t.id)
const studios = ['orchard', 'tidepost', 'prism', 'sparks', 'crossing', 'midnight'].map(
  s => 'studio-' + s,
)
const groups = {
  apps: programs,
  studio: studios,
  other: ['lab', 'network', 'rpc', 'meet'],
  ...(include('games') ? { games } : {}),
  ...(include('workshop') ? { workshop: entries.map(([id]) => 'work-' + id) } : {}),
}
const index = { engine, widths, runs: 0, files: 0, bytes: 0, groups: {} }
for (const [group, ids] of Object.entries(groups)) {
  const rows = []
  for (const id of ids)
    for (const width of widths) {
      const tag = ['path', engine, width, id].join('-')
      const entry = JSON.parse(read(root + '/' + tag + '.json'))
      assert.equal(entry.engine, engine)
      assert.equal(entry.id, id)
      assert.equal(entry.width, width)
      if (record) {
        assert.equal(entry.height, width === 320 ? 568 : 900, tag)
        assert.equal(entry.touch, width === 320, tag)
        if (id === 'lab') assert(entry.undo && entry.accepted && entry.rejected, tag)
      }
      assert.deepEqual(entry.errors, [], tag)
      assert.deepEqual(entry.blocked, [], tag)
      assert.equal(statSync(root + '/' + tag + '-final.png').isFile(), true)
      if (group === 'studio') {
        assert.equal(entry.state.won, true, tag)
        assert.equal(entry.state.tick, entry.tick)
        assert.equal(entry.words, entry.tick)
        assert(entry.firstCounters && entry.lastCounters)
      }
      if (group === 'games' || group === 'workshop') assert(entry.result, tag)
      if (id === 'meet') assert.equal(entry.ended, true)
      else if (group !== 'games') assert(entry.files.length > 0, tag)
      const files = []
      for (const [i, [file, bytes]] of entry.files.entries()) {
        assert(/^[a-zA-Z0-9._-]+$/.test(file))
        const name = tag + '-' + (i + 1) + '-' + file
        assert(bytes > 0)
        assert.equal(statSync(root + '/' + name).size, bytes, name)
        files.push(name)
        index.files++
        index.bytes += bytes
      }
      rows.push({ id, width, report: tag + '.json', screen: tag + '-final.png', files })
      index.runs++
    }
  index.groups[group] = rows
}
write(root + '/verified-' + engine + '.json', JSON.stringify(index, null, 2) + '\n')
console.log(
  engine,
  index.runs,
  'verified journeys,',
  index.files,
  'downloads,',
  index.bytes,
  'bytes',
)

// Do not copy raw reports into the public record. The local evidence also
// contains screenshots, filenames and the coordinates of individual actions.
// Explicitly select only the route, check, file types and numerical outcomes.
if (record) {
  assert.equal(engine, 'chromium')
  assert.deepEqual(widths, [320, 1440])
  const checks = {
    play: 'Train a wingman, switch weight formats, fly through 24 gates and take five shortcuts.',
    islands:
      'Build three routes without requesting hints, steer by the printed cues, reopen the saved flight.',
    rail: 'Lose a shift, then get 195 passengers home with 50 transfers. Reject a corrupt log and replay the real one.',
    echo: 'Complete three acts, pass the diamond twice, check both sides of the handover and replay the film.',
    runes:
      'Draw nine signs, compare three water paths, then reopen a custom sign and the completed journal.',
    deep: 'Photograph three species and a light wave. Download the contact sheet.',
    silk: 'Rewind and swing manually 22 times across two courses with slow cues enabled.',
    glass:
      'Turn mirrors in nine chambers. Miss one pulse, then align the arrivals and export the final pane.',
    frost: 'Build defences, recover dropped bags and keep all eight letters through six waves.',
    cards: 'Pass edicts, carry two laws into the final audience and take the crown.',
    radio: 'Read the on-screen bearings, locate five ships and check four predicted intercepts.',
    chess:
      'Read a blocked move, play two mates, finish five studies and check the exported notation.',
    maze: 'Mark a wall, follow the route aid, retrieve three tapes, return to the lift and save the map.',
    bridge:
      'Find the first bend and tear, build five crossings using printed hints and replay both exported designs.',
    link: 'Check a local HTTP packet, exchange in-tab messages and reopen a trace with two late replies.',
    wind: 'Recompute mean and peak changes from 12 exported readings for each shelter.',
    loop: 'Repair an eight-packet queue, verify the exported trace and release a locked packet in a second queue.',
    rows: 'Import four rows with Cyrillic text, punctuation and a line break. Check safe spreadsheet export.',
    ink: 'Reconstruct both pen routes from SVG. Compare unsigned strokes and measure empty travel.',
    orbit:
      'Remove one core. Recompute the separation of eight selected stars at every exported sample.',
    routes:
      'Replan after closing a bridge. Retain four deliveries and 26 historical rider positions.',
    sound:
      'Process a numerical stereo fixture at 44,100 Hz and 24 bits. Reconstruct both channels sample by sample.',
    stack:
      'Select all eight reference frames. Export the mask and recover the same image on returning to frame five.',
    attention: 'Compare both 8 by 8 weight tables. Check normalization and the zeroed future keys.',
    draw: 'Clear a diagram and reopen it. Verify the four shapes, model header and identical project bytes.',
    loom: 'Invert all 256 cells, save the rendered textile and undo back to the original table.',
    voice:
      'Teach two words from four synthetic pen takes, test a fresh take and reopen the same dictionary.',
    islet:
      'Export three terrain modes. Validate the glTF files, surface detail and vertex sharing.',
    coral: 'Choose the Julia view, reset, reopen the preset and save an image.',
    bulb: 'Change the power, reset, reopen the preset and save an image.',
    parallax:
      'Import a local image, drag the camera, paint depth, check mesh faces and reopen the original depth map.',
    verse:
      'Train for 2,500 steps, compare the text download and recover 11,136 weights from a checkpoint.',
    'studio-orchard': 'Jump across the gap, collect three lights and reach the gate.',
    'studio-midnight': 'Time three jumps across the moving platform and hazards.',
    'studio-crossing': 'Detour to the switch and jump over the water.',
    'studio-tidepost': 'Steer around the buoys for one minute without using boosts.',
    'studio-prism': 'Align three receivers in six mirror turns.',
    'studio-sparks': 'Light all five studs with individual taps or clicks.',
    lab: 'Fix a compile error, run a test and verify 66 in the downloaded Wasm. Reject a broken proposal, apply a good one and undo.',
    rpc: 'Run an in-tab worker and check the verified result count in both exported rows.',
    meet: 'Admit a second local tab, observe its raised hand, leave and end the meeting with media off.',
    network: 'Retry a missing command. Recover at tick 24 and re-import the trace.',
    'work-sheet': 'Raise a unit price. Recalculate 128 rows and the total from the CSV.',
    'work-series': 'Load a gap and a tied peak. Check the first peak and the missing bin.',
    'work-graph': 'Add a cycle, select a module and verify two downstream dependencies.',
    'work-vectors':
      'Double the features and independently check ten cosine scores and their order.',
    'work-text': 'Index three Cyrillic documents. Check two matches and their ranking.',
    'work-join': 'Compare eight joined rows with four after deduplication, then undo.',
    'work-diff': 'Reconstruct both text files, including line endings, from the edit script.',
    'work-atlas': 'Check the PNG dimensions and 46 non-overlapping rectangles.',
    'work-rig': 'Compare target and reset poses. Check 15 orthonormal joint matrices.',
    'work-profile': 'Reconcile self times with each recording and distinguish two source columns.',
    'work-renderer': 'Rotate keys, preserve a counter and validate all 320 exported points.',
  }
  const address = id => {
    if (id.startsWith('studio-')) return 'studio/start.html#' + id.slice(7)
    if (id.startsWith('work-')) return 'workshop/' + route(id.slice(5))
    return catalog.find(item => item.id === id)?.url ?? id + '/'
  }
  const paths = []
  const publicCounts = {}
  for (const [group, ids] of Object.entries(groups)) {
    publicCounts[group] = ids.length
    for (const id of ids) {
      const pairs = index.groups[group].filter(row => row.id === id)
      const records = pairs.map(row => JSON.parse(read(root + '/' + row.report)))
      assert.equal(records.length, widths.length)
      assert(checks[id], id)
      const formats = [
        ...new Set(
          pairs.flatMap(row => row.files.map(name => name.split('.').at(-1).toLowerCase())),
        ),
      ]
      assert(formats.every(s => /^[a-z0-9]{2,12}$/.test(s)))
      const row = {
        id,
        url: address(id),
        check: checks[id],
        downloads: pairs.reduce((n, r) => n + r.files.length, 0),
      }
      if (formats.length) row.formats = formats
      if (group === 'studio') row.finishTicks = records.map(d => d.state.tick)
      if (id === 'studio-tidepost') row.letters = records.map(d => d.state.mail)
      if (id === 'maze') row.guidedSteps = records.map(d => Number(d.result.guided))
      if (id === 'ink') row.savedPercent = records.map(d => +d.route.saved.toFixed(2))
      if (id === 'sound') row.framesPerChannel = records.map(d => d.reconstructedFrames)
      if (id === 'rpc') row.verifiedPerRow = records.map(d => d.verifiedEach)
      paths.push(row)
    }
  }
  const result = {
    format: 'veyra.visitor.1',
    version,
    browser: 'Chromium',
    views: ['320x568 emulated touch', '1440x900 mouse and keyboard'],
    completed: index.runs,
    downloads: index.files,
    counts: publicCounts,
    method: [
      'Each route completed in both views using visible controls on local builds. Result arrays follow the view order.',
      'Studio runs started at tick zero with preview playback paused. Each downloaded recording reproduced its win.',
      'Downloads include repeat exports and deliberate failure cases. File sizes and final screenshots were checked locally.',
    ],
    limits: [
      'Scripted routes include known solutions and the stated in-game aids. They establish reachability. They do not measure how quickly new players learn.',
      'Touch is browser emulation. No physical phone, microphone, camera, audio quality or cross-network connection was tested here.',
      'Live input timing can change finish ticks and scores. The checks concern the outcome of each individual recording.',
      'Route URLs are relative to the site root. The report combines local checks made during development and does not attest a deployed site.',
    ],
    paths,
  }
  write('results/visitor.json', JSON.stringify(result, null, 2) + '\n')
}
