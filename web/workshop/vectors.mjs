import { useMemo, useState } from 'react'
import { vectorIndex } from '../../packages/tools/vectors.mjs'
import { h, row, slider, metric, btn, details, fmt, select, csv, note } from './ui.mjs'
const biomes = [
  'Mangrove',
  'Canyon',
  'Taiga',
  'Alpine lake',
  'Savanna',
  'Reef',
  'Tundra',
  'Jungle',
  'Dunes',
  'Birch wood',
]
const values = [
  [0.93, 0.89, 0.95, 0.1],
  [0.85, 0.1, 0.13, 0.86],
  [0.22, 0.22, 0.85, 0.39],
  [0.28, 0.88, 0.4, 0.92],
  [0.91, 0.16, 0.54, 0.12],
  [0.9, 1, 0.28, 0.05],
  [0.05, 0.48, 0.1, 0.15],
  [1, 0.77, 1, 0.63],
  [0.99, 0.05, 0.06, 0.22],
  [0.42, 0.51, 0.73, 0.11],
]
const features = ['Warmth', 'Water', 'Vegetation', 'Relief']
const sample = [0.3, 0.7, 0.52, 0.9]
export function Vectors() {
  const [query, update] = useState(sample)
  const [scale, resize] = useState(1)
  const [seed, choose] = useState(0)
  const data = useMemo(() => vectorIndex(values.flat(), 4), [])
  const scaled = query.map(x => x * scale)
  const matches = data.search(scaled, biomes.length)
  const exact = data.search(query, biomes.length)
  const equal = matches.every(
    ({ index, similarity }, i) =>
      index === exact[i].index && Math.abs(similarity - exact[i].similarity) < 1e-12,
  )
  function preset(id) {
    choose(id)
    update(id === 0 ? sample : id === 1 ? [0, 0, 0, 0] : values[id - 2])
    resize(1)
  }
  return h(
    'div',
    null,
    h(
      'div',
      { className: 'duet' },
      h(
        'div',
        null,
        select('Start with', ['Custom terrain', 'No features', ...biomes], seed, preset),
        features.map((name, i) =>
          h(
            'div',
            { key: i },
            slider(name, 0, 1, 0.01, query[i], v => {
              choose(0)
              update(query.map((x, j) => (i === j ? v : x)))
            }),
          ),
        ),
        row(
          btn(
            scale === 1 ? 'Double all features' : 'Use original scale',
            () => resize(scale === 1 ? 2 : 1),
            { disabled: !matches.length, className: 'btn' },
          ),
          metric('Vector length', fmt(Math.hypot(...scaled))),
        ),
      ),
      h(
        'div',
        { className: 'ranked' },
        matches.length
          ? matches.slice(0, 5).map(({ index, similarity }) =>
              h(
                'div',
                { key: index, 'data-biome': biomes[index] },
                h(
                  'div',
                  { className: 'spread' },
                  h('strong', null, biomes[index]),
                  h('code', null, similarity.toFixed(5)),
                ),
                h('meter', {
                  min: 0,
                  max: 1,
                  value: Math.max(0, Math.min(1, similarity)),
                  'aria-label': biomes[index],
                }),
              ),
            )
          : details('The all-zero query has no direction. Move any slider to find matches.'),
      ),
    ),
    matches.length > 0 &&
      note(
        scale === 2 && equal
          ? 'Closest match · ' +
              biomes[matches[0].index] +
              '. Every score and rank stayed the same when doubling these four values. Only the vector length changed.'
          : 'Closest match · ' +
              biomes[matches[0].index] +
              '. A cosine score of 1 means both vectors point in the same direction.',
      ),
    matches.length > 0 &&
      h(
        'div',
        { className: 'feature-compare' },
        features.map((name, i) =>
          h(
            'div',
            { key: name },
            h('small', null, name),
            h('strong', null, fmt(scaled[i]) + ' / ' + fmt(values[matches[0].index][i])),
          ),
        ),
      ),
    details(
      'Each pair shows your scaled query and the closest biome. Change one feature to turn the vector. A positive scale factor alone leaves the ranking unchanged.',
    ),
    row(
      btn('Reset terrain', () => preset(0)),
      btn(
        'Save ranking CSV',
        () =>
          csv('biomes.csv', [
            [
              'rank',
              'biome',
              'cosine',
              ...features.map(name => 'query_' + name.toLowerCase()),
              ...features.map(name => name.toLowerCase()),
            ],
            ...matches.map(({ index, similarity }, rank) => [
              rank + 1,
              biomes[index],
              similarity,
              ...scaled,
              ...values[index],
            ]),
          ]),
        { disabled: !matches.length },
      ),
    ),
  )
}
