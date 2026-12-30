export const fronts = ['Steel', 'Oak', 'Grail', 'Longbow', 'Borrow time', 'Edict']
const duties = [...fronts, 'Appeal']
export const colours = ['#74461922', '#15382a58', '#42213a52', '#10345652', '#7b241f45']
export const houses = [
  '',
  'Steel deals 3 extra damage.',
  'Oak costs no actions.',
  'Longbow costs one action.',
  'Start wounded. Grail heals up to 12.',
  'Borrow time costs one action.',
  'Your first strike gains 5 damage.',
  'Foes open with 5 armour unless disarmed.',
  'Four actions in each opening hand.',
  'Regular enemy attacks gain 2 damage.',
  'Your attacks gain 2 under a fresh edict.',
]
const titles = [
  'The blacksmith’s plea',
  'A shield for the clerk',
  'Feathers at the bench',
  'A cup of rain',
  'The borrowed bell',
  'A line in the ledger',
  'For sword and shield',
  'Before the gates shut',
  'A clock of iron',
  'Signed in steel',
  'The hunter’s oath',
  'Bark and brass',
  'A forester’s pardon',
  'The wounded smith',
  'Freeze the arrow',
  'Wood against wood',
  'Antlers at dusk',
  'The missing minute',
  'An armoured verdict',
  'The final hunt',
  'The gilded charter',
  'A debt of blood',
  'A bow for the poor',
  'Mercy at law',
  'The river treaty',
  'Last tree standing',
  'Three old debts',
  'The midnight watch',
  'Twin signatures',
  'A duel of houses',
  'Trial by iron',
  'The keeper objects',
  'An arrow recalled',
  'The king’s physician',
  'Court in recess',
  'A contested seal',
  'The healing vow',
  'Four witnesses',
  'The last reserve',
  'The open letter',
  'A stay of sentence',
  'The old alliance',
  'Counterclaim',
  'The surgeons’ guild',
  'A quiet revolt',
  'The high court',
  'Black oak',
  'The unwritten law',
  'Witness for the crown',
  'No heir apparent',
]
const list = bits => duties.filter((_, i) => bits & (1 << i)).join(' · ')
const bonus = (a, n) =>
  'Extra stars · ' +
  a.courtPar[n - 1] +
  ' turns or fewer · ' +
  a.courtLife[n - 1] +
  ' health or more.'
export function writStatus({ $, e, get, a }) {
  const alert = $('courtLine'),
    appeal = $('appeal')
  const opening = !!get('precedent') && !get('outcome')
  const left = list(e.petition())
  appeal.hidden = !opening
  appeal.disabled = !e.canAppeal()
  appeal.textContent = get('appealed') ? 'Appealed' : 'Appeal · 1'
  alert.classList.toggle('threat', opening && !get('skipped'))
  alert.firstChild.textContent = left ? '★ ' + left : 'All requests met'
  const n = get('writ') - 1
  const progress =
    'Turn ' +
    (get('turns') + Number(!get('outcome'))) +
    '/' +
    a.courtPar[n] +
    ' · Keep ' +
    a.courtLife[n] +
    ' health'
  alert.lastChild.textContent =
    opening && !get('skipped')
      ? ['', 'Wounds add damage', 'Their strike pierces guard', 'Each hit adds 2 to their strike'][
          get('precedent')
        ]
      : progress
}
export function royalBook({ a, e, get }, hooks = {}) {
  return {
    ...hooks,
    color: '#f3ca79',
    ink: '#211a15',
    wash: '#653121',
    style: `.inFable.crown #rivalCourt,.inFable.crown #challenges{display:none!important}
  .inFable.crown #courtLine strong{font-size:clamp(14px,1.5vw,20px)}
  @media(max-width:440px){.inFable.crown #tools{padding-inline:7px;gap:7px}.inFable.crown #courtLine strong{font-size:13px}}
  @media(max-width:409px){.crown header.fableNav #brand strong{font-size:14px}}`,
    art: '<path d="M27 109 10 43 51 71 80 20 109 71 150 43 133 109ZM27 120H133L128 135H32ZM66 86 80 66 94 86 80 101Z"/><circle cx="80" cy="12" r="6"/><path d="M41 94 37 83 48 88M119 94 123 83 112 88"/>',
    chapters: [
      [
        'Town petitions',
        'Defeat the Magistrate. Use every starred card before the duel ends.',
        'Brass key',
      ],
      [
        'The green bench',
        'The Stag Knight rules the forest. Guard against his heavy blows.',
        'Antler seal',
      ],
      [
        'Two audiences',
        'Face both courts. Seal a law after the first duel. It binds the next one.',
        'Oaken tablet',
      ],
      [
        'Court of appeals',
        'Beat the knight and the king. Appeal can cancel a cited decree’s first attack.',
        'Silver writ',
      ],
      [
        'The succession',
        'Beat all three. Save an Edict for the king to break his ward.',
        'Crown of leaves',
      ],
    ],
    level(n) {
      const medal = bonus(a, n)
      return {
        name: titles[n - 1],
        goal: 'Use ' + list(a.sealsDue[n - 1]) + '. ' + houses[a.houseRule[n - 1]],
        medal,
      }
    },
    result() {
      return 'Petition granted · ' + get('turns') + ' turns · ' + get('hp') + ' health'
    },
    tip() {
      const missing = list(e.petition())
      if (get('outcome') < 0) return 'Try Oak before a heavy strike, or Borrow time to skip it.'
      if (e.petition() & 64) return 'Use Appeal before your first turn ends after sealing a law.'
      return 'Before the final hit, use ' + missing + '. End a turn to draw fresh cards.'
    },
  }
}
