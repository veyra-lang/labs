// Independent application-shaped programs. No Atlas source or fixture is imported.
// A seed changes dimensions, strides, constants and initial values. Scalar runs supply reference results.
export function generator(seed) {
  let value = seed >>> 0
  return () => (value = (Math.imul(value, 1664525) + 1013904223) >>> 0)
}

export function geometry(seed, index) {
  const draw = generator(seed ^ Math.imul(index + 1, 0x9e3779b1))
  const pick = n => Math.floor((draw() / 4294967296) * n)
  const n = [137, 263, 521, 1031, 2053, 4099][index % 6] + pick(15)
  const slots = [32, 37, 64, 71, 128, 131][index % 6]
  const rows = 9 + pick(12)
  const columns = 7 + pick(17)
  const depth = 18 + pick(18)
  const width = 8 + 4 * pick(6)
  const pitches = [columns + pick(4), depth + pick(5)]
  const taps = 3 + pick(14)
  const scale = 2 ** (5 + pick(3)) - 1
  return {
    n,
    slots,
    rows,
    columns,
    depth,
    width,
    pitches,
    taps,
    scale,
    cap: 8 + pick(71),
    fee: 1 + pick(9),
  }
}

export function program(g) {
  const { n, slots, rows, columns, depth, width, taps, scale, cap, fee } = g
  const [colPitch, rowPitch] = g.pitches
  const size = Math.max(n + taps + 11, rows * rowPitch, depth * colPitch, rows * colPitch)
  const laneCount = Math.floor(n / 16) * 16
  const projection = (kind, type, left, right, out, init) => `pub fn ${kind}(seed: int) -> int {
    var item: ${type} = ${init}
    for r in 0..${rows} {
        for c in 0..${columns} {
            item = ${init}
            for k in 0..${depth} {
                item += ${left}[r * ${rowPitch} + k] * ${right}[k * ${colPitch} + c]
            }
            ${out}[r * ${colPitch} + c] = item
        }
    }
    return seed
}`
  return `buffer input: int[${size}]
buffer second: int[${size}]
buffer bins: int[${slots}]
buffer flags: int[${size}]
buffer x: double[${size}]
buffer y: double[${size}]
buffer values: double[${size}]
buffer u: real[${size}]
buffer v: real[${size}]
buffer samples: real[${size}]

field gauge[${n}] { offset: double, rate: double }

pub fn quotedCharge(seed: int) -> int = seed * ${fee + 3} - ${cap}

pub fn adjustMeters(seed: int) -> int {
    each meter in gauge {
        meter.offset += meter.rate * 0.125f64
    }
    return seed
}

// Costs include an opening credit and an arbitrary per-run charge.
pub fn segmentCost(seed: int) -> int {
    var before = seed
    var span = 0
    var cost = seed
    var item = 0
    for i in 1..${n + 1} {
        item = input[i + 2] & 15
        if item != before || span == ${cap} {
            cost += ${fee}
            span = 0
        }
        span += 1
        before = item
    }
    flags[0] = before
    flags[1] = span
    return cost
}

// Updating the same category repeatedly must preserve prior balances.
pub fn categoryBalances(seed: int) -> int {
    var prior = seed
    for i in 0..${n} {
        prior += bins[input[i]]
        bins[input[i]] += ${fee}
    }
    return prior
}

pub fn depositBatch(seed: int) -> int {
    for i in 0..${n & -4} {
        bins[second[i]] += ${fee + 13}
    }
    return seed
}

pub fn settlePairs(seed: int) -> int {
    for i in 0..${n & -4} {
        bins[input[i]] += ${fee}
        bins[second[i]] -= ${fee + 1}
    }
    return seed
}

pub fn rollingPhase(seed: int) -> int {
    var phase = seed
    for i in 0..${n} {
        phase = (phase - input[i]) & ${scale}
        flags[i] = phase
    }
    return phase
}

pub fn occupancy(seed: int) -> int {
    var count = seed
    for i in 1..${n + 1} {
        count += popcnt(input[i])
    }
    return count
}

pub fn placeWords(seed: int) -> int {
    var packed = seed
    for bit in 1..${width + 1} {
        packed ^= ((input[bit+2] >> 3) & 31) << bit
    }
    return packed
}

pub fn unpackSamples(seed: int) -> int {
    var checksum = seed
    var symbol = -1
    for i in 1..${n + 1} {
        symbol = input[i+1]
        symbol ^= symbol >> 2
        symbol |= symbol >>> 3
        checksum += symbol
    }
    flags[0] = symbol
    return checksum
}

pub fn energyMeter(seed: int) -> int {
    var z = seed
    for i in 0..${n} {
        z += (3 * input[i] + second[i] + 52) / 63
    }
    return z
}

pub fn channelLevel(seed: int) -> int {
    var total = x[${size - 1}]
    for i in 2..${laneCount + 2} {
        total += max(0.0, min(0.8125, (x[i] - y[i]) * 1.125))
    }
    values[0] = total
    return seed
}

pub fn detector(seed: int) -> int {
    var z = 0.0f64
    var charge = y[${size - 1}]
    for i in 2..${n + 2} {
        z = 0.8125 * ((z + x[i]) - x[i - 1])
        charge += abs(z)
    }
    values[0] = z
    values[1] = charge
    return seed
}

pub fn weightedReadings(seed: int) -> int {
    var total = 0.0f64
    var dotValue = 0.0f64
    for row in 0..${rows} {
        dotValue = 0.125f64
        for k in 0..${depth} {
            dotValue += x[row * ${rowPitch} + k] * y[k]
        }
        total += dotValue * dotValue
    }
    values[0] = total
    values[1] = dotValue
    return seed
}

pub fn sensorEnergy(seed: int) -> int {
    var total = 0.0f64
    var acc = 0.0f64
    for i in ${taps + 1}..${n + taps + 1} {
        acc = 0.0f64
        for k in 0..${taps} {
            acc += y[k] * x[i-k]
        }
        total += acc * acc
    }
    values[0] = total
    values[1] = acc
    return seed
}

pub fn sampleFilter(seed: int) -> int {
    var total = 0.0
    var level = 0.0
    for i in ${taps}..${n + taps} {
        level = -0.5
        for k in 0..${taps} {
            level += u[i-k] * v[k]
        }
        total -= level
    }
    samples[0] = total
    samples[1] = level
    return seed
}

${projection('projectCoordinates', 'double', 'x', 'y', 'values', '0.125f64')}

${projection('projectColor', 'real', 'u', 'v', 'samples', '-0.5')}
`
}

export const modes = [
  'dense',
  'irregular',
  'signed',
  'flat',
  'boundary',
  'precision',
  'late-key',
  'early-key',
  'spread',
  'special',
]
export function fill(vm, seed, group, mode) {
  const rng = generator(seed)
  const random = () => rng() / 4294967296
  const { input, second, bins, flags, x, y, values, u, v, samples } = vm.arrays
  bins.fill(0)
  flags.fill(0)
  values.fill(-0)
  samples.fill(-0)
  for (let i = 0; i < bins.length; i++) bins[i] = rng() | 0
  for (let i = 0; i < input.length; i++) {
    const slots = group.slots
    input[i] = rng() % slots
    second[i] = rng() % slots
    x[i] = (rng() >>> 24) / 256
    y[i] = (rng() >>> 24) / 256
    if (mode === 'irregular') {
      x[i] = random() * 2 - 1
      y[i] = Math.sin(i * 0.3125)
    } else if (mode === 'signed') {
      input[i] = rng() | 0
      second[i] = rng() | 0
      x[i] = random() * 6 - 3
      y[i] = random() * 4 - 2
    } else if (mode === 'flat') {
      input[i] = second[i] = 7
      x[i] = -0.21875
      y[i] = 0.875
    } else if (mode === 'boundary') {
      input[i] = (Math.floor(i / 71) + 3) % slots
      second[i] = (Math.floor(i / 109) + 5) % slots
      x[i] = i % 31 === 0 ? 0.375 : 0.625
      y[i] = i % 13 === 0 ? -0.75 : 0.25
    } else if (mode === 'spread') {
      input[i] = Math.floor(random() * slots)
      second[i] = Math.floor(random() * slots)
      x[i] = random() - 0.5
      y[i] = random() - 0.5
    } else if (mode === 'special' || mode === 'canonical') {
      // The exact NaN words are installed below, after float conversion.
      x[i] = [0, 0, 0, -0, Infinity, -Infinity, Number.MIN_VALUE, -Number.MIN_VALUE, 1][i % 9]
      y[i] = [0, -0, 0.75, -1.125, 0, 0, -Infinity, Infinity][i % 8]
    } else if (mode === 'precision') {
      x[i] = [2 ** 50, 2 ** -54, 0, -0, -(2 ** 50), 1.25][i % 6]
      y[i] = [2 ** -31, 0.25, -0.375, 0, -0][i % 5]
    }
    u[i] = x[i]
    v[i] = y[i]
  }
  if (mode === 'special' || mode === 'canonical') {
    // JS Number arithmetic is free to lose the sign of a NaN. Force each
    // representation in integer storage so warmup cannot change a fixture.
    const signed = mode === 'special'
    function install(large, small, period, first, negative) {
      const wide = new BigUint64Array(large.buffer, large.byteOffset, large.length)
      const narrow = new Uint32Array(small.buffer, small.byteOffset, small.length)
      for (let i = first; i < wide.length; i += period) {
        for (let j = i; j < i + 2 && j < wide.length; j++) {
          const minus = signed && j % period === negative
          wide[j] = minus ? 0xfff8000000000000n : 0x7ff8000000000000n
          narrow[j] = minus ? 0xffc00000 : 0x7fc00000
        }
      }
    }
    install(x, u, 9, 0, 1)
    install(y, v, 8, 4, 4)
  }
  if (mode === 'payload') {
    // Payloads and signs may disagree even when both answers are NaN.
    const a = new BigUint64Array(x.buffer, x.byteOffset, x.length)
    const b = new BigUint64Array(y.buffer, y.byteOffset, y.length)
    const c = new Uint32Array(u.buffer, u.byteOffset, u.length)
    const d = new Uint32Array(v.buffer, v.byteOffset, v.length)
    for (let i = 0; i < x.length; i++) {
      if (i % 5 === 1 || i % 11 === 0) {
        a[i] = 0x7ff8000000000000n | BigInt(rng())
        c[i] = 0x7fc00000 | (rng() & 0x3fffff)
      }
      if (i % 7 === 1 || i % 13 === 0) {
        b[i] = 0xfff8000000000000n | BigInt(rng())
        d[i] = 0xffc00000 | (rng() & 0x3fffff)
      }
    }
  }
  vm.arrays['gauge.offset'].set(x.subarray(0, group.n))
  vm.arrays['gauge.rate'].set(y.subarray(0, group.n))
  if (mode === 'late-key') input[group.n - 3] = group.slots
  if (mode === 'early-key') second[1] = -1
}
