import { createPainter } from '../../../packages/engine/paint/index.mjs'

export function boardRenderer(project, language) {
  return (host, label) => {
    const canvas = document.createElement('canvas')
    canvas.setAttribute('aria-label', label)
    host.append(canvas)
    const painter = createPainter(canvas, project, {
      language,
      reducedMotion: true,
      maxPixels: 900000,
      letterbox: '#10171b',
    })
    return {
      draw({ frame }) {
        painter.draw(frame)
      },
      dispose() {
        painter.dispose()
      },
    }
  }
}
