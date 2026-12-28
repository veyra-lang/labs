// The last fixture in a driver determines the input to all its batches.
// Keep the original file name and default view for the reference run.
export const inputs = [
  {
    id: 'sample',
    seed: 341098,
    title: 'Random A',
    file: 'atlas.json',
    description: 'Reproduce the original comparison on two arrays of independently sampled values.',
  },
  {
    id: 'repeat',
    seed: 20261223,
    title: 'Random B',
    file: 'atlas-repeat.json',
    description:
      'A second draw from the same generator. The algorithm and array sizes stay the same.',
  },
  {
    id: 'ramp',
    seed: 0,
    title: 'Ramps',
    file: 'atlas-ramp.json',
    description:
      'One input rises from 0 to 255. The other falls from 255 to 0. Both repeat 16 times.',
  },
  {
    id: 'flat',
    seed: -1,
    title: 'Constant',
    file: 'atlas-flat.json',
    description:
      'Every value in the first input is zero. Every value in the second is 255. No variation remains within either input.',
  },
]

export function forTiming(fixtures, id) {
  const choice = inputs.find(d => d.id === id)
  const seeds = new Set(fixtures.map(f => f.seed))
  if (
    !choice ||
    seeds.size !== inputs.length ||
    fixtures.length !== inputs.length ||
    !inputs.every(i => seeds.has(i.seed))
  )
    throw Error('Use one of the four checked inputs.')
  return [
    ...fixtures.filter(f => f.seed !== choice.seed),
    fixtures.find(f => f.seed === choice.seed),
  ]
}

export function pairedIndex(task, round, k, count) {
  return (task + round + (round % 2 ? k : count - k)) % count
}
