// Each rule has a distinct before/after pair and an independent integer oracle.
// Only the goal and original expression enter the task prompt.
const choose = (condition, yes, no) => lang =>
  lang === 'veyra'
    ? '(' + condition + ' ? ' + yes + ' : ' + no + ')'
    : lang === 'zig'
      ? '(if (' + condition + ') ' + yes + ' else ' + no + ')'
      : '(if ' + condition + ' { ' + yes + ' } else { ' + no + ' })'

const rules = [
  [
    'cargo',
    'An empty hold weighs 7. Add 3 per crate x and 2 per spare y.',
    'x * 2 + y',
    '7 + x * 3 + y * 2',
    (x, y) => 7 + 3 * x + 2 * y,
  ],
  [
    'healing',
    'Apply y healing to x health. Cap the result at 100.',
    'x + y',
    choose('x + y > 100', 100, 'x + y'),
    (x, y) => Math.min(100, x + y),
  ],
  [
    'shields',
    'After damage y to shield x, return the remaining shield. Never return a negative amount.',
    'x - y',
    choose('y > x', 0, 'x - y'),
    (x, y) => Math.max(0, x - y),
  ],
  [
    'gap',
    'Return the unsigned distance between lane positions x and y.',
    'x - y',
    choose('x > y', 'x - y', 'y - x'),
    (x, y) => Math.abs(x - y),
  ],
  [
    'fuel',
    'Each tick x costs 2 fuel. Return fuel y after these ticks, floored at zero.',
    'y - x',
    choose('2 * x >= y', 0, 'y - x * 2'),
    (x, y) => Math.max(0, y - 2 * x),
  ],
  [
    'speed',
    'The slower racer determines convoy speed. Return the lower of x and y.',
    choose('x > y', 'x', 'y'),
    choose('x < y', 'x', 'y'),
    (x, y) => Math.min(x, y),
  ],
  [
    'peak',
    'Take the higher of the last peak x and new score y, then add 1.',
    'x + y',
    choose('x > y', 'x + 1', 'y + 1'),
    (x, y) => Math.max(x, y) + 1,
  ],
  [
    'coins',
    'Double only the coins y collected on this turn. Keep the old balance x.',
    '(x + y) * 2',
    'x + y * 2',
    (x, y) => x + y + y,
  ],
  [
    'cap',
    'Add x items to an inventory of y. If the total exceeds 64, reject the whole addition and keep y.',
    'x + y',
    choose('x + y > 64', 'y', 'x + y'),
    (x, y) => (x + y <= 64 ? x + y : y),
  ],
  [
    'edge',
    'Return 1 when the distance x is inside radius y, including the boundary, or 0 otherwise.',
    choose('x < y', 1, 0),
    choose('x <= y', 1, 0),
    (x, y) => Number(x <= y),
  ],
  [
    'blocks',
    'A block costs y stones. With x stones, return the missing amount for two blocks, or zero when enough.',
    'y - x',
    choose('2 * y > x', '2 * y - x', 0),
    (x, y) => Math.max(0, 2 * y - x),
  ],
  [
    'perfect',
    'Give 8 points on a perfect hit (x is zero). Otherwise keep the base award y.',
    choose('x == 0', 5, 'y'),
    choose('x == 0', 8, 'y'),
    (x, y) => (x === 0 ? 8 : y),
  ],
  [
    'delivery',
    'For x units at price y, charge one delivery fee of 4 only if x is positive.',
    'x * y + 4',
    choose('x == 0', 0, 'x * y + 4'),
    (x, y) => (x ? x * y + 4 : 0),
  ],
  [
    'landing',
    'A clean landing with zero falls x pays y plus a bonus of 45. Any falls cancel only the bonus.',
    '45 + y - x',
    choose('x == 0', 'y + 45', 'y'),
    (x, y) => y + 45 * Number(!x),
  ],
  [
    'lamp',
    'Lights cost 2 per tick x, plus 3 per lamp y. Change the fixed fee from 8 to 5.',
    '8 + 2 * x + 3 * y',
    '5 + 2 * x + 3 * y',
    (x, y) => 2 * x + 3 * y + 5,
  ],
  [
    'area',
    'Return the area of the board with width x and height y after adding a one-cell border on all four sides.',
    'x * y',
    '(x + 2) * (y + 2)',
    (x, y) => x * y + 2 * x + 2 * y + 4,
  ],
  [
    'fence',
    'The fence goes all the way around a rectangle of sides x and y. Return its perimeter.',
    'x + y',
    '2 * (x + y)',
    (x, y) => x + x + y + y,
  ],
  [
    'squared',
    'Return the squared distance to the origin for integer coordinates x and y.',
    'x + y',
    'x * x + y * y',
    (x, y) => x ** 2 + y ** 2,
  ],
  [
    'turn',
    'Each extra turn costs 3. Return starting score x minus 3 times the number of turns y. Negative results are allowed.',
    'x - y',
    'x - y * 3',
    (x, y) => x - y - y - y,
  ],
  [
    'bonus',
    'Apply a 12-point bonus to score y if the combo x is at least 5, including exactly 5.',
    choose('x > 5', 'y + 10', 'y'),
    choose('x >= 5', 'y + 12', 'y'),
    (x, y) => y + 12 * Number(x >= 5),
  ],
  [
    'empty',
    'Return the value y only when the bag has at least one item x. Otherwise return -1.',
    'x + y',
    choose('x > 0', 'y', -1),
    (x, y) => (x > 0 ? y : -1),
  ],
  [
    'line',
    'Return the row-major index for column x and row y. Each row now has 32 cells.',
    'x + y * 16',
    'y * 32 + x',
    (x, y) => x + (y << 5),
  ],
  [
    'gate',
    'Award 3 points when x and y are equal. Award 1 point for every other pair.',
    choose('x == y', 1, 0),
    choose('x == y', 3, 1),
    (x, y) => 1 + 2 * Number(x === y),
  ],
  [
    'deadline',
    'The next delay should be twice the previous delay x but cannot exceed deadline y.',
    'x * 2 + y',
    choose('2 * x > y', 'y', '2 * x'),
    (x, y) => Math.min(x + x, y),
  ],
  [
    'duel',
    'Return the winning margin x minus y, and give the first player 2 additional points only on a tie.',
    'x - y',
    choose('x == y', 2, 'x - y'),
    (x, y) => x - y + 2 * Number(x === y),
  ],
  [
    'stack',
    'A stack fits 16. After adding y to x, return the number of items that do not fit.',
    'x + y',
    choose('x + y > 16', 'x + y - 16', 0),
    (x, y) => Math.max(0, x + y - 16),
  ],
  [
    'repair',
    'Spend 3 credits per repair x from a budget y. Reject the whole batch and return y if it is too expensive.',
    'y - x * 3',
    choose('x * 3 > y', 'y', 'y - x * 3'),
    (x, y) => (3 * x <= y ? y - 3 * x : y),
  ],
  [
    'pause',
    'Advance tick y by 1 only if the pause flag x is zero.',
    'x + y + 1',
    choose('x == 0', 'y + 1', 'y'),
    (x, y) => y + Number(x === 0),
  ],
  [
    'race',
    'A race starts at tick x and ends at tick y. Return its duration including both endpoints. Return 0 if y is earlier.',
    'y - x',
    choose('y < x', 0, 'y - x + 1'),
    (x, y) => Math.max(0, y - x + 1),
  ],
  [
    'friends',
    'Award 2 points per pair with one rider from team x and one from team y. Each rider can join at most one pair.',
    'x + y',
    choose('x < y', 'x * 2', 'y * 2'),
    (x, y) => 2 * Math.min(x, y),
  ],
]

export const tasks = new Map(
  rules.map(([id, goal, old, answer, expected]) => [id, { id, goal, old, answer, expected }]),
)
export function text(rule, language) {
  return typeof rule === 'string' ? rule : rule(language)
}
export const languages = ['veyra', 'zig', 'moonbit']
export const argumentsSet = [
  ...Array.from({ length: 33 }, (_, i) => i),
  44,
  45,
  49,
  50,
  63,
  64,
  65,
  98,
  99,
  100,
  101,
  127,
  128,
]
if (tasks.size !== 30 || new Set(argumentsSet).size !== argumentsSet.length)
  throw Error('Bad corpus.')
