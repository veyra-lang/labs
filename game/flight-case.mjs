// The laboratory runs this flight in fresh copies of the original and applied
// modules. Never call reset on the ship the player is steering.
import { instantiate } from '../src/index.mjs'

export function flightTrial(bytes) {
  const instance = instantiate(bytes)
  function step(name, ...args) {
    instance.exports.$fuel.value = 24000
    instance.call(name, ...args)
  }
  step('reset')
  step('course', 101)
  for (let i = 0; i < 240; i++) step('fly', 0.1, -0.06, false, true)
  const distance = instance.exports.distance.value
  if (!Number.isFinite(distance)) throw RangeError('Invalid flight distance')
  return distance
}

export const flightCase = {
  design:
    'You, the teacher and the trained network steer the same ship. Veyra advances it 120 times a second and checks where each ship crossed the gate plane. Hit two of three gates together to unlock a golden shortcut. Each shortcut saves 90 metres.',
  experiment:
    'Try Comet in Flight model and compare the distance below. Restore the original profile before opening Wing relay. Take the turquoise lane with a practice partner or load a friend’s recording. Try the midpoint example in Playground to see how the two paths stay together.',
  trial: [
    'How far did the ship fly?',
    'Fly course 101 for 240 ticks with identical controls. The ship travels {n} metres.',
  ],
  alternative:
    'The menu autopilot follows a preset curve. The teacher responds to the location of the gate and the velocity of the ship. A network learns from the teacher’s examples. Its 97 parameters fit in a 244-byte file for another race.',
  limit:
    'Training and evaluation share a course generator. Wing relay accepts the original flight profile and up to 9,600 input ticks. Replay checks results, but cannot identify who flew the course.',
}

// Match whole literals in the original profile once. A boost of 72.0 must
// never match the end of the Comet's new 172.0 metre-per-second cruise.
const tuning = {
  comet: {
    '114.0': '172.0',
    '132.0': '190.0',
    '149.0': '209.0',
    '72.0': '115.0',
    '64.0': '98.0',
    0.53: '0.057',
  },
  mint: { '114.0': '87.0', '132.0': '94.0', '149.0': '106.0', 0.48: '1.0', 0.53: '0.405' },
}
export function flightPreset(source, name) {
  if (!Object.hasOwn(tuning, name)) throw RangeError('Unknown flight preset')
  const values = tuning[name]
  return source.replace(/\b\d+\.\d+\b/g, literal => values[literal] ?? literal)
}
