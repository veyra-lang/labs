import { circle, line, mono, rect } from '../paint.mjs'
const names = [
  'Ticket window',
  'Guest pass',
  'House seats',
  'Two ushers',
  'The mezzanine',
  'Balcony door',
  'The front row',
  'Double booking',
  'The fly tower',
  'Full house',
  'Late delivery',
  'The ticket boy',
  'The archive clerk',
  'Opening credits',
  'Lost property',
  'A favour returned',
  'Last row',
  'Clockwork',
  'The grey safe',
  'The vault',
  'Soft shoes',
  'Right on cue',
  'False name',
  'Spare key',
  'Tap dance',
  'Out of step',
  'Red shoes',
  'Over the boards',
  'Three knocks',
  'After hours',
  'Side entrance',
  'The long way',
  'In plain sight',
  'Pearl button',
  'Ticket home',
  'Your receipt',
  'The understudy',
  'Four corners',
  'Broken neon',
  'The night train',
  'Cold coffee',
  'False alarm',
  'Night porter',
  'Service stairs',
  'Missing scene',
  'The spare print',
  'Two envelopes',
  'Silver nitrate',
  'Sixth bell',
  'The final cut',
]
const frames = n => (n / 60).toFixed(2) + 's'
export function bellOrder(order) {
  return Array.from({ length: Math.abs(order) }, (_, i) =>
    (i + Number(order < 0)) % 2 ? 'B' : 'A',
  ).join(' · ')
}
export function festivalBook({ a, e, get }, hooks) {
  return {
    ...hooks,
    color: '#ffca63',
    ink: '#211e1c',
    wash: '#8a3525',
    style: `.inFable.echo #tools :is(#scene,.hint){display:none!important}
  @media(max-width:750px){.inFable.echo #tools{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}
  .inFable.echo #tools button,.inFable.echo #tools #cut{grid-column:auto;padding-inline:2px}}
  @media(max-width:349px){.inFable.echo #tools button{font-size:11px}}
  `,
    art: '<path d="M19 54H141V132H19ZM19 75H141M19 54 13 32 132 6 137 28ZM36 28 54 46M65 21 84 39M97 14 114 33M43 90H101M43 111H81"/><circle cx="117" cy="106" r="13"/>',
    chapters: [
      [
        'Matinée',
        'Stand on the plate and cut the take. Your recording holds the door while you walk through.',
        'Admit one',
      ],
      [
        'The archive',
        'Send a courier to the clock and back. On the final take grab the diamond and meet that recording.',
        'Brass key',
      ],
      [
        'After hours',
        'Step on the brass letters in order. Only your recording can distract the night watch.',
        'Felt shoes',
      ],
      [
        'Last train',
        'Get back to the exit before the shutter closes. Some tickets only appear after you have the gem.',
        'Return stub',
      ],
      [
        'Night shift',
        'Record footsteps, film a return trip and pass the diamond to your courier.',
        'Golden reel',
      ],
    ],
    level(n) {
      const row = n - 1,
        doors = a.doorList[row],
        order = a.stepsList[row],
        required = a.passList[row]
      const actors = [1, 2, 3, 4, 5].filter(k => required & (1 << (k - 1)))
      const job = order ? 'Brass ' + bellOrder(order) : doors === 1 ? 'One door' : doors + ' doors'
      const extra =
        required & 32
          ? 'Punch the red ticket on the way back.'
          : actors.length
            ? 'Red tickets on ' +
              (actors.length > 1 ? 'takes ' : 'take ') +
              actors.join(' and ') +
              '.'
            : ''
      return {
        name: names[row],
        goal: (job + '. ' + extra).trim(),
        medal:
          'Extra stars · ' +
          (order ? 'Sound' : 'Plate') +
          ' takes within ' +
          frames(e.crewLimit()) +
          ' · Final take within ' +
          frames(e.takeLimit()) +
          '.',
      }
    },
    result() {
      return (
        (get('stage') >= 4 ? 'Sound' : 'Longest plate') +
        ' · ' +
        frames(e.crewTime()) +
        ' · Final ' +
        frames(get('tick'))
      )
    },
    tip(n) {
      if (get('badCue'))
        return (
          'Start with ' +
          (a.stepsList[n - 1] < 0 ? 'B' : 'A') +
          ', then alternate the two brass plates.'
        )
      if (get('alarmAt') >= 0)
        return 'The beam caught you. Walk straight through when the replay starts.'
      if (get('sealedAway'))
        return 'The guard came back. Slow down between recorded footsteps to buy more time.'
      if (e.needPass())
        return 'Touch the red ticket before finishing this take. Another actor cannot punch it for you.'
      return e.handoff()
        ? 'Head to the clock as soon as the diamond changes hands.'
        : 'Choose each destination as soon as the cue changes.'
    },
  }
}
export function permit(g, app, stretch, zoom, phone, time) {
  const { get, e } = app
  if (!e.needPass() && !get('punched')) return
  const ready = !!e.needPass()
  g.save()
  g.translate(get('permitX'), get('permitY') * stretch)
  if (phone) g.rotate(Math.PI / 2)
  g.scale(zoom, zoom)
  if (ready) circle(g, 0, 0, 36 + Math.sin(time * 5) * 3, '#a62b2033', '#7c2822', 2)
  g.rotate(-0.16)
  rect(g, -28, -18, 56, 36, '#71352050', 4)
  rect(g, -28, -22, 56, 36, ready ? '#ae3722' : '#285c4d', 4, '#2c2019', 2)
  for (let i = 0; i < 5; i++)
    line(
      g,
      [
        [13, -20 + i * 7],
        [13, -16 + i * 7],
      ],
      '#ffeed7',
      1,
    )
  mono(g, ready ? 'T' : '✓', -7, -3, 23, '#fff0d4', 'center')
  circle(g, 22, -4, 4, ready ? '#e49573' : '#b8e3cf')
  g.restore()
}
