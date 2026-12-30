const titles = [
  'The spare key',
  'Interview one',
  'The backwards label',
  'Reception',
  'The mail trolley',
  'Curtain call',
  'An empty chair',
  'Blue pencil',
  'Last in line',
  'Under the floor',
  'Carbon copy',
  'Check the meter',
  'The long booth',
  'Two witnesses',
  'In the margin',
  'Late entry',
  'The spare copy',
  'The back desk',
  'Almost midnight',
  'Three signatures',
  'Hold the seam',
  'A door for two',
  'Second entrance',
  'The old splice',
  'Twin corridors',
  'Leave it open',
  'Three behind',
  'The back stairs',
  'Editing suite',
  'A clean join',
  'New address',
  'The loading dock',
  'Side entrance',
  'The courier',
  'In the wings',
  'No return',
  'The old route',
  'Understudy',
  'Another angle',
  'Half a reel',
  'Last broadcast',
  'Corrections',
  'The missing frame',
  'Two steps spare',
  'Sealed instructions',
  'White gloves',
  'The third turn',
  'Three witnesses',
  'The last junction',
  'The room upstairs',
]
export function archiveBook({ a, get }, hooks) {
  return {
    ...hooks,
    color: '#ffe29a',
    ink: '#211e17',
    wash: '#76462d',
    art: '<rect x="14" y="34" width="126" height="92" rx="8"/><rect x="24" y="48" width="106" height="45" rx="6"/><path d="M37 126l8-21h64l8 21M64 72h26"/><circle cx="45" cy="71" r="13"/><circle cx="109" cy="71" r="13"/><path d="M42 71h6m58 0h6M62 115h30"/>',
    style:
      '.maze.inFable #flipTape,.maze.inFable #editFloor{display:none!important}.maze #transport #chalk.booth{background:#ffdf75;color:#161912}',
    chapters: [
      [
        'The night clerk',
        'Three tapes came down in the lift. Put the labels in order before the floor rearranges itself.',
        'Brass key',
      ],
      [
        'Sign here',
        'A recording booth still has power. Mark its floor in chalk before looking for the next tape.',
        'Wax pencil',
      ],
      [
        'The cutting room',
        'Old corridors show through the wallpaper. Hold the marked doors so the train of rooms survives the next cut.',
        'Steel splicer',
      ],
      [
        'The upper archive',
        'The gold recording never made it into the catalogue. Carry it out through the larger wing.',
        'Golden spool',
      ],
      [
        'End of the reel',
        'The lift is listening. Keep the route open, sign the booths and recover the last recording.',
        'Archive seal',
      ],
    ],
    level(n) {
      const i = n - 1,
        stamp = a.inkStops[i].toString(2).split('1').length - 1,
        doors = a.requiredDoors[i]
      const order = a.reelOrder[i]
        ? String(a.reelOrder[i])
            .split('')
            .map(v => ['', 'I', 'II', 'III'][v])
            .join(' → ')
        : 'any order'
      const list = ['Tapes ' + order]
      if (stamp) list.push('mark ' + stamp + ' booth' + (stamp > 1 ? 's' : ''))
      if (doors) list.push('hold ' + doors + ' door' + (doors > 1 ? 's' : ''))
      if (a.masterJob[i]) list.push('bring the gold master')
      return {
        name: titles[i],
        goal: list.join(' · ') + '. Reach the lift. Route shows the next move.',
        medal: 'For three stars, use at most ' + a.idealWalk[i] + ' steps without rewinding.',
      }
    },
    result() {
      return (
        get('steps') +
        ' steps · ' +
        get('heldDoors') +
        ' doors held · ' +
        get('seals') +
        ' booths marked'
      )
    },
    tip(n) {
      if (get('failed'))
        return 'The eraser caught this take. Look at the highlighted turns or rewind before a red door.'
      if (get('heldDoors') < a.requiredDoors[n - 1])
        return 'Choose Hold whenever an old door shortens the route.'
      return 'Follow Master before returning to the lift. It costs two extra steps.'
    },
  }
}
