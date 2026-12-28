import { instruments } from './ui.mjs'
import { blockView } from './blocks.mjs'
import {
  network,
  switches,
  orbit,
  fractal,
  route,
  basin,
  packet,
  masks,
  motion,
  score,
} from './plots.mjs'

const views = {
  switches: [
    'Two switches, one gate',
    'Network outputs and prediction error over 800 passes',
    switches,
  ],
  world: ['Block editor', 'Isometric view of the cells in this world', blockView],
  julia: ['Julia set', 'Iterations needed to escape at each pixel', fractal],
  gravity: [
    'Orbital flight',
    'Position of the spacecraft relative to the centre of gravity',
    orbit,
  ],
  network: ['Network at return', 'Network layout at the end of the run', network],
  route: ['Shortest walk', 'Shortest path on a 12 by 8 board', route],
  basin: ['Waterline', 'Columns of rock with captured water', basin],
  packet: ['Packet inspector', 'Encoded bytes grouped by field', packet],
  mask: ['A thousand bits', 'The selected mask by bit position', masks],
  motion: ['Position after one step', 'Particle displacement at the end of one frame', motion],
  score: ['Hit preview', 'Health left after the hit', score],
}
export function runViewer(root, { onClose } = {}) {
  let ui
  const clear = () => {
    ui?.dispose()
    ui = null
    root.hidden = true
    root.replaceChildren()
  }
  function show(data, edit) {
    clear()
    if (!data || !Object.hasOwn(views, data.kind)) return
    const [label, alt, plot] = views[data.kind]
    const title = edit?.mount
      ? 'Move the torch'
      : data.kind === 'world' && !edit
        ? 'World at return'
        : label
    ui = instruments(root, title, alt, data, () => {
      clear()
      onClose?.()
    })
    try {
      plot(ui, data, edit)
    } catch (error) {
      clear()
      root.hidden = false
      root.textContent = 'The program finished, but its output could not be drawn.'
      console.error(error)
    }
  }
  return { show, clear }
}
