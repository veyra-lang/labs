// A server-issued ranked setup adjusts the parts already fitted to the rover.
// No client-supplied coefficients. An old replay has no trims and is unchanged.
export function trimRace(race, specs, trims) {
  if (!Array.isArray(trims) || !specs) return specs
  const { kit, rubber } = race.data
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i],
      trim = trims[i]
    if (!s || !['sprint', 'corners', 'rally'].includes(trim)) continue
    if (trim === 'sprint') {
      s.free *= 1.03
      s.torque *= 0.95
    } else {
      if (trim === 'corners') s.free *= 0.97
      for (let k = 0; k < s.grip.length; k++) {
        const loose = k >= 3 && k <= 6
        s.grip[k] *= trim === 'corners' ? (loose ? 1 : 1.04) : loose ? 1.05 : 0.97
        if (rubber) rubber.grip[i * 9 + k] = s.grip[k]
      }
    }
    if (kit.free) {
      kit.free[i] = s.free
      kit.torque[i] = s.torque
    }
  }
  return specs
}
