import { useMemo, useRef, useState, useEffect } from 'react'
import { pose2D } from '../../packages/tools/rig.mjs'
import {
  h,
  row,
  metric,
  usePanelWidth,
  select,
  btn,
  slider,
  details,
  fmt,
  ink,
  green,
  red,
  sky,
  json,
} from './ui.mjs'

const names = [
  'Pelvis',
  'Chest',
  'Head',
  'Left shoulder',
  'Left elbow',
  'Right shoulder',
  'Right elbow',
  'Left hip',
  'Left knee',
  'Right hip',
  'Right knee',
  'Left hand',
  'Right hand',
  'Left ankle',
  'Right ankle',
]
const parents = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9, 4, 6, 8, 10]
const from = [
  0, 0, 0, 0, -67, 0, 0, -34, 0, -23, 0, 0.2, 0, 44, -0.4, 23, 0, -0.22, 0, 44, 0.4, -11, 0, 0.12,
  0, 62, -0.12, 11, 0, -0.12, 0, 62, 0.12, 0, 40, 0, 0, 40, 0, 0, 63, 0, 0, 63, 0,
]
const target = [
  -3, 12, -0.08, 0, -67, 0.1, 0, -34, -0.03, -23, 0, 1.64, 0, 44, 0.67, 23, 0, -2.14, 0, 44, -0.68,
  -11, 0, 0.62, 0, 62, -1.03, 11, 0, -0.9, 0, 62, 0.42, 0, 40, 0, 0, 40, 0, 0, 63, 0, 0, 63, 0,
]
const degrees = angle => (angle * 180) / Math.PI
const speeds = [0.5, 1, 2]
const fraction = angle => (1 - Math.cos(angle)) / 2

export function skeletonFor(left, right) {
  const to = target.slice()
  to[3 * 3 + 2] = (left * Math.PI) / 180
  to[3 * 5 + 2] = (right * Math.PI) / 180
  return { to, rig: pose2D(parents, from, to) }
}

function Figure({ matrix: m, x, y, scale, ghost, joints, side }) {
  const px = i => m[i * 6 + 4]
  const py = i => m[i * 6 + 5]
  function line(a, b, width, color, key) {
    return h('line', {
      key,
      x1: px(a),
      x2: px(b),
      y1: py(a),
      y2: py(b),
      stroke: color,
      strokeWidth: width,
      strokeLinecap: 'round',
    })
  }
  return h(
    'g',
    { transform: 'translate(' + x + ' ' + y + ') scale(' + scale + ')', opacity: ghost ? 0.38 : 1 },
    h('ellipse', { cx: 2, cy: 140, rx: 75, ry: 7, fill: '#c8c9bf' }),
    [8, 13, 10, 14].map(i => line(parents[i], i, 18, ink, i)),
    [13, 14].map(i =>
      h('rect', {
        key: i,
        x: px(i) - (i === 13 ? 21 : 8),
        y: py(i) - 5,
        width: 29,
        height: 13,
        rx: 6,
        fill: ink,
      }),
    ),
    line(7, 9, 22, ink),
    line(1, 2, 13, ink),
    line(0, 1, 43, red),
    line(3, 5, 20, red),
    [4, 11, 6, 12].map(i => line(parents[i], i, 13, i === 4 || i === 11 ? green : sky, i)),
    [11, 12].map(i => h('circle', { key: i, cx: px(i), cy: py(i), r: 8, fill: ink })),
    h('circle', { cx: px(2), cy: py(2), r: 23, fill: ink }),
    [-7, 7].map(dx =>
      h('circle', { key: dx, cx: px(2) + dx, cy: py(2) - 2, r: 3.2, fill: '#fffdf7' }),
    ),
    joints &&
      parents.map((_, i) =>
        i === 2
          ? null
          : h('circle', {
              key: 'p' + i,
              cx: px(i),
              cy: py(i),
              r: i === (side ? 5 : 3) ? 7 : 4,
              stroke: ink,
              strokeWidth: 1.6,
              fill: i === (side ? 5 : 3) ? '#ffcd53' : '#fffdf7',
            }),
      ),
  )
}

export function Rig() {
  const [host, width] = usePanelWidth()
  const compact = width < 570
  const xs = compact ? [52, 195, 338] : [125, 410, 695]
  const [blend, setBlend] = useState(0.36)
  const [playing, play] = useState(false)
  const [joints, show] = useState(true)
  const [speed, chooseSpeed] = useState(1)
  const [side, choose] = useState(0)
  const [angles, rotate] = useState([94, -123])
  const phase = useRef(Math.acos(1 - 2 * blend))
  const { rig, to } = useMemo(() => skeletonFor(...angles), [angles])
  const endpoints = useMemo(() => [rig.blend(0).slice(), rig.blend(1).slice()], [rig])
  const matrix = rig.blend(blend).slice()
  const hand = side ? 12 : 11
  function scrub(value) {
    play(false)
    phase.current = Math.acos(1 - 2 * value)
    setBlend(value)
  }
  useEffect(() => {
    if (!playing) return
    let frame, last
    const step = now => {
      if (last !== undefined) {
        const elapsed = Math.max(0, Math.min(100, now - last))
        phase.current = (phase.current + (elapsed * speeds[speed] * Math.PI) / 1600) % (2 * Math.PI)
        setBlend(fraction(phase.current))
      }
      last = now
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [playing, speed])
  function save() {
    json('pose.json', {
      blend,
      parents,
      from,
      to,
      matrices: names.map((name, i) => ({
        name,
        transform: Array.from(matrix.slice(6 * i, 6 * i + 6)),
      })),
    })
  }
  const position = (m, i) => [m[6 * i + 4], m[6 * i + 5]]
  const [x, y] = position(matrix, hand)
  const angle = degrees(Math.atan2(matrix[(side ? 5 : 3) * 6 + 1], matrix[(side ? 5 : 3) * 6]))
  return h(
    'div',
    { ref: host },
    h(
      'svg',
      {
        viewBox: compact ? '0 0 390 264' : '0 0 820 347',
        role: 'img',
        'aria-label': 'Start, blended and target poses of an articulated figure',
      },
      [endpoints[0], matrix, endpoints[1]].map((pose, i) =>
        h(Figure, {
          key: i,
          x: xs[i],
          y: compact ? (i === 1 ? 120 : 174) : 165,
          scale: compact ? (i === 1 ? 0.79 : 0.4) : 1,
          matrix: pose,
          ghost: i !== 1,
          joints,
          side,
        }),
      ),
      ['Start', 'Current', 'Target'].map((text, i) =>
        h(
          'text',
          {
            key: i,
            x: xs[i],
            y: compact ? 252 : 337,
            fill: ink,
            textAnchor: 'middle',
            fontSize: compact ? 15 : 18,
          },
          text,
        ),
      ),
    ),
    row(
      slider('Blend', 0, 1, 0.005, blend, scrub),
      btn(playing ? 'Pause' : 'Play', () => play(value => !value), { className: 'btn' }),
      select('Playback speed', ['Half speed', 'Normal', 'Double speed'], speed, chooseSpeed),
      btn(joints ? 'Hide joints' : 'Show joints', () => show(value => !value)),
    ),
    row(
      select('Arm', ['Left', 'Right'], side, choose),
      slider('Target angle (°)', -180, 180, 1, angles[side], value =>
        rotate(old => old.map((n, i) => (i === side ? value : n))),
      ),
      metric('Current angle', fmt(angle) + '°'),
      metric('Hand position', fmt(x) + ', ' + fmt(y)),
    ),
    details(
      'The highlighted shoulder controls both the elbow and hand. Hand coordinates use the pelvis of the start pose as the origin. A paused animation keeps its position and direction.',
    ),
    row(
      btn('Start pose', () => scrub(0)),
      btn('Target pose', () => scrub(1)),
      btn('Reset pose', () => {
        rotate([94, -123])
        choose(0)
        chooseSpeed(1)
        show(true)
        scrub(0.36)
      }),
      btn('Save pose JSON', save),
    ),
  )
}
