import { StageView } from '../../../packages/engine/view.mjs'
import { ordered } from '../../../packages/engine/scene.mjs'

export function stageRenderer(project) {
  const objects = ordered(project)
  return (host, label) => {
    const view = new StageView(host, { label, quality: 1.5 })
    const game = { level: project, objects, vm: null }
    view.setup(game)
    view.canvas.style.touchAction = 'pan-y'
    return {
      draw({ state, items }) {
        game.vm = {
          arrays: items,
          exports: Object.fromEntries(
            Object.entries(state).map(([name, value]) => [name, { value }]),
          ),
        }
        view.render({ time: state.tick / 120, follow: false })
      },
      dispose() {
        view.dispose()
      },
    }
  }
}
