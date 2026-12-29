// Static targets only. These links also work without the dialog controller.
export const demos = {
  index: [['Train a pilot', 'index.html#teach']],
  'first-project': [
    ['Edit a program', 'lab/index.html#hello'],
    ['Try a game', 'studio/play.html#sparks/en'],
  ],
  'agent-context': [['Check a change', 'context/index.html']],
  cli: [['Compare two builds', 'lab/index.html#lift/build']],
  language: [['Try a function', 'lab/index.html#hello']],
  storage: [
    ['Score each target once', 'scratch/index.html'],
    ['Inspect a million flags', 'lab/index.html#masks'],
  ],
  big: [['Calculate 1,000 factorial', 'lab/index.html#factorial']],
  random: [['Roll the dice', 'lab/index.html#dice']],
  collections: [
    ['Grow a list', 'lab/index.html#grow'],
    ['Track memory', 'benchmarks/memory.html'],
  ],
  numbers: [['Try double precision', 'lab/index.html#wave']],
  wasm: [['Build a module', 'lab/index.html#lift/build']],
  gpu: [['Edit a parallel loop', 'lab/index.html#compute']],
  volume: [['Open the coastal editor', 'd/islet/index.html']],
  voxels: [
    ['Play Skyloam', 'd/islands/index.html'],
    ['Shatter a world', 'd/islands/index.html?blast'],
    ['Draw a level', 'studio/index.html#chart/en'],
  ],
  bridge: [['Build and test a bridge', 'd/bridge/index.html']],
  motion: [['Move the lift', 'lab/index.html#lift']],
  studio: [['Edit Orchard run', 'studio/index.html#orchard/en']],
  'game-editor': [['Edit Five sparks', 'studio/play.html#sparks/en']],
  tiles: [['Paint a map', 'studio/index.html#chart/en']],
  prefabs: [['Extend Orchard run', 'studio/index.html#orchard/en']],
  rollback: [['Race the moths', 'studio/rollback.html#en']],
  'studio-offline': [['Choose a game', 'studio/start.html']],
  'studio-app': [['Try the web editor', 'studio/start.html']],
  'engine-comparison': [
    ['Play Orchard run', 'studio/start.html#orchard/en'],
    ['See Godot timings', 'benchmarks/godot.html'],
  ],
  godot: [
    ['Try the traffic model', 'lab/index.html#traffic'],
    ['Record a game', 'studio/start.html'],
  ],
  desktop: [['Play Five sparks', 'studio/play.html#sparks/en']],
  'game-runtime': [['Steer the boat', 'studio/play.html#tidepost/en']],
  'game-drawing': [['Edit Prism Foundry', 'studio/play.html#prism/en']],
  assets: [['Try the scene editor', 'studio/index.html#orchard/en']],
  playtesting: [['Test a jump', 'studio/index.html#orchard/en']],
  compare: [['Compare two runs', 'studio/index.html#orchard/en']],
  arcade: [['Play Fizz Riot', 'arcade/index.html']],
  games: [['Play the flight demo', 'play/index.html']],
  tensors: [['Inspect attention', 'd/attention/index.html']],
  learning: [
    ['Train a pilot', 'index.html#teach'],
    ['Trace a network', 'lab/index.html#xor/trace'],
  ],
  network: [
    ['Try a connection', 'd/link/index.html'],
    ['Drop packets', 'network/index.html'],
  ],
  typescript: [['Compile TypeScript', 'lab/index.html#ts-simple']],
  react: [['Try the renderer', 'workshop/renderer.html']],
  tools: [['Open the workshop', 'workshop/index.html']],
  views: [
    ['Plot a particle path', 'lab/index.html#current'],
    ['Train a classifier', 'lab/index.html#radar'],
  ],
  trace: [['Trace a failing program', 'lab/index.html#debug/trace']],
  debugging: [['Find the bad index', 'lab/index.html#debug']],
  assistants: [['Review an edit', 'lab/index.html#hello']],
  performance: [['Compare 120 tasks', 'benchmarks/index.html']],
  'compiler-loops': [['Compare two compilers', 'benchmarks/index.html#retest']],
  offsets: [['Edit the detector', 'lab/index.html#offsets']],
  scans: [['Change the limit', 'lab/index.html#traffic']],
  compilation: [['Run both compilers', 'lab/index.html#lift/build']],
  builder: [['Try a live edit', 'builder/index.html']],
  verse: [['Train on your text', 'd/verse/index.html']],
  parallax: [['Move a photo in 3D', 'd/parallax/index.html']],
  fractals: [
    ['Explore Coral Atlas', 'd/coral/index.html'],
    ['Fly through the Mandelbulb', 'd/bulb/index.html'],
  ],
  voice: [['Try Silent Words', 'd/voice/index.html']],
  logic: [['Plan a packet queue', 'd/loop/index.html']],
  sound: [['Clean a recording', 'd/sound/index.html']],
  draw: [['Teach Shape School', 'd/draw/index.html']],
  relay: [
    ['Test RPC', 'rpc/index.html'],
    ['Create a room', 'meet/index.html'],
  ],
  verification: [['Repeat a measurement', 'benchmarks/index.html']],
  artwork: [['Try the motion studies', 'mark/index.html']],
}
export function launchers(id, html) {
  const links = demos[id]
  if (!links) return ''
  return `<div class="guide-demos" role="group" aria-label="Interactive examples">${links.map(([title, url]) => `<a href="../${html(url)}" data-guide-demo aria-haspopup="dialog">${html(title)}</a>`).join('')}</div>`
}
export const demoWindow = `<dialog id="guide-preview" aria-labelledby="preview-title">
  <div class="preview-bar">
    <strong id="preview-title"></strong>
    <a target="_blank" rel="noopener noreferrer" id="preview-link">Open in a new tab</a>
    <button type="button" id="preview-close" autofocus>Back to guide</button>
  </div>
  <div id="preview-host"></div>
</dialog>`
