const titles = [
  'The blue inlet',
  'Sunbeam',
  'Southward',
  'Stray light',
  'Lagoon mouth',
  'Nacre tide',
  'East channel',
  'The kelp arch',
  'Tide lines',
  'North star',
  'Turn of the bay',
  'Between rocks',
  'Needle current',
  'Reef bend',
  'Undertow',
  'Coral stair',
  'Sea glass',
  'Slipping west',
  'The breakers',
  'Cold water',
  'Silver answer',
  'The flooded bell',
  'Two knocks',
  'A quiet inlet',
  'Late caller',
  'Double echo',
  'The bell tower',
  'Reply offshore',
  'Fog bank',
  'Singing stone',
  'One missing',
  'Twin lights',
  'The lost nursery',
  'Foot of the reef',
  'The amber line',
  'Night crossing',
  'Shelter',
  'The far sound',
  'Lost in kelp',
  'Homeward',
  'Black chimneys',
  'Red plumes',
  'Half moon',
  'Fourth vent',
  'A slow spiral',
  'The fissure',
  'Sunless shelf',
  'Thermal tide',
  'Last migration',
  'All nine home',
]
export function currentBook({ a, get }, hooks) {
  return {
    ...hooks,
    color: '#94f9ec',
    ink: '#092334',
    wash: '#085564',
    art: '<path d="M25 81C19 1 133 1 134 81Q116 92 96 81Q77 93 57 81Q37 91 25 81M48 81Q32 95 52 109T45 141M75 87Q57 104 79 120T78 152M111 83Q88 100 110 112T107 138"/><circle cx="128" cy="27" r="8"/><circle cx="25" cy="36" r="4"/><path d="M42 57Q45 44 59 40"/>',
    style:
      '.deep.inFable #migration{display:none!important}.deep.inFable #tools{display:flex;justify-content:center}.deep.inFable #tools #callSchool{width:auto;min-width:118px}',
    chapters: [
      [
        'The nursery',
        'Keep the light in the ring as it closes. Each bell can miss one tide before it drifts away.',
        'Pearl lens',
      ],
      [
        'The kelp narrows',
        'The current reverses around the headland. Follow the moving ring instead of waiting at its first position.',
        'Kelp compass',
      ],
      [
        'Echo chamber',
        'Silver rings wait for an answer. Press Call in when the rim turns gold, before the next tide.',
        'Silver bell',
      ],
      [
        'The amber school',
        'Catch the amber stragglers inside the first ring. They have already missed one tide.',
        'Keeper pin',
      ],
      [
        'The vent fields',
        'Hot plumes push the school aside. Guide it around the glowing core and answer the silver rings.',
        'Violet shell',
      ],
    ],
    level(n) {
      const i = n - 1,
        voice = a.songs[i].toString(2).split('1').length - 1,
        weak = a.castaways[i]
      const list = ['Guide ' + a.haven[i] + ' bells through ' + a.channelCount[i] + ' rings.']
      if (weak) list.push('Rescue ' + weak + ' amber.')
      if (voice) list.push('Answer ' + voice + ' silver ' + (voice === 1 ? 'ring.' : 'rings.'))
      return {
        name: titles[i],
        goal: list.join(' '),
        medal: 'For three stars, miss at most two crossings and save calls for silver rings.',
      }
    },
    result() {
      return get('sheltered') + ' at home · ' + get('safePasses') + ' perfect tides'
    },
    tip() {
      return get('missedCall')
        ? 'Use Call in when the silver ring turns gold.'
        : 'Move the lure with the ring until the last arc closes. Save the amber bells first.'
    },
  }
}
