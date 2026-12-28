import { useMemo, useState } from 'react'
import { PointCloud } from '../../packages/react/index.mjs'
import { h, row, btn, slider, csv, usePanelWidth } from './ui.mjs'

const points = Array.from({ length: 320 }, (_, i) => i)
const domain = [-5, 325, -1.5, 1.5]

export function Renderer() {
  const [host, width] = usePanelWidth()
  const [strength, set] = useState(0.39)
  const y = useMemo(
    () => points.map(i => +(Math.sin(i * 0.07) + Math.sin(i * 0.113) * strength).toFixed(3)),
    [strength],
  )
  return h(
    'div',
    { ref: host },
    h('h2', { className: 'chart-heading' }, 'Inspect a wave in two ways'),
    slider('Second wave', 0, 0.5, 0.01, strength, set),
    h(PointCloud, {
      label: 'Two oscillators.',
      description:
        'Select a point or find its number in the data table. Both views use the same 320 samples.',
      x: points,
      y,
      domain,
      width: Math.min(width, 1200),
      height: Math.max(142, Math.min(205, width * 0.35)),
    }),
    row(
      btn('Save points CSV', () =>
        csv('waves.csv', [['point', 'x', 'y'], ...points.map((x, i) => [i + 1, x, y[i]])]),
      ),
      btn('Reset wave', () => set(0.39)),
    ),
  )
}
