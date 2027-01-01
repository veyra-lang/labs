// Frozen user requests and hand-written replies. Never edit these source
// projects on disk. A task is measured only if both versions were checked.
export const cases = [
  {
    id: 'blast',
    file: 'gallery/islands/sim.vey',
    target: 'arm',
    goal: 'Let players tap a burning fuse to shorten it even when all twelve slots are occupied. Reject a thirteenth distinct charge. Keep the existing safety checks.',
    replacement: `{
    guard armed && blastRadius < 0 && crustCursor == Land.chunks &&
        Land[x, y, z] != 0 else { return false }
    for i in 0..fuses {
        if charge[i].x == x && charge[i].y == y && charge[i].z == z {
            charge[i].time = min(charge[i].time, 0.02)
            return true
        }
    }
    guard fuses < 12 else { return false }
    charge[fuses].x = x
    charge[fuses].y = y
    charge[fuses].z = z
    charge[fuses].r = clamp(radius, 1, 9)
    charge[fuses].time = 1.18
    charge[fuses].hot = 0.0
    fuses += 1
    return true
}`,
    tests: `test "burning fuse at capacity" {
    armed = true
    crustCursor = Land.chunks
    for i in 0..13 { Land[i, 5, 6] = Land.brick }
    for i in 0..12 { assert arm(i, 5, 6, 9) }
    assert !arm(12, 5, 6, 7)
    assert arm(4, 5, 6, 3)
    assert charge[4].r == 9 && charge[4].time == 0.02
    charge[4].time = 0.01
    assert arm(4, 5, 6, 9)
    assert fuses == 12 && charge[4].time == 0.01
}`,
    needs: ['field charge', 'state fuses', 'state armed', 'state blastRadius', 'state crustCursor'],
  },
  {
    id: 'flight',
    file: 'examples/pilot.vey',
    target: 'mark',
    goal: 'Allow one extra altitude unit on either side of every flight gate. Keep the two miss directions distinct.',
    find: 'abs(delta) <= OPENING',
    replacement: 'abs(delta) <= OPENING + 1.0',
    tests:
      'test "gate tolerance" { assert mark(14.5) == 1 assert mark(-15.1) == -1 assert mark(15.1) == -2 }',
    needs: ['const OPENING'],
  },
  {
    id: 'rail',
    file: 'gallery/rail/sim.vey',
    target: 'nextTrain',
    goal: 'Show the furthest advanced active train on the selected approach. For equal positions choose the lower ID. Keep closed levers inactive.',
    replacement: `{
    if !live() || index < 0 || index > 1 { return -1 }
    var winner = -1
    let route = index == 0 ? -1 : 3
    each t in train {
        if t.active && !t.done && t.path == route {
            if winner < 0 || t.s > train[winner].s { winner = t.index }
        }
    }
    return winner
}`,
    tests: `test "approach order" {
    init()
    train[2].s = 8.0
    assert nextTrain(0) == 0
    train[2].active = true
    assert nextTrain(0) == 2
    train[0].s = 8.0
    assert nextTrain(0) == 0
}`,
    needs: ['field train', 'fn live('],
  },
  {
    id: 'cards',
    file: 'gallery/cards/sim.vey',
    target: 'reward',
    goal: 'Heal up to 12 with the second gift below a quarter of full health. Otherwise keep the old limit of 8. Respect Fasting and maximum health.',
    find: 'min(8, cap - hp)',
    replacement: 'min(hp * 4 < cap ? 12 : 8, max(0, cap - hp))',
    tests: `test "rescue gift" {
    hp = 5
    assert reward(2, 1) == 12
    assert reward(1, 1) == 0
    hp = 13
    assert reward(2, 1) == 8
    hp = 25
    assert reward(2, 1) == 1
}`,
    needs: ['state hp', 'state cap', 'fn inherited('],
  },
  {
    id: 'courier',
    file: 'gallery/echo/sim.vey',
    target: 'walk',
    goal: 'When the gem carrier clicks in the exchange circle, aim at its exact centre. Keep the original target for everyone else.',
    find: 'armed = owner == take && sqr(px - meetX) + sqr(py - meetY) < sqr(44.0)',
    replacement: `armed = owner == take && sqr(px - meetX) + sqr(py - meetY) < sqr(44.0)
    if armed {
        targetX = meetX
        targetY = meetY
    }`,
    tests: `test "rendezvous" {
    owner = take
    walk(meetX + 20.0, meetY + 9.0)
    assert armed && targetX == meetX && targetY == meetY
    owner = -1
    walk(meetX + 20.0, meetY)
    assert !armed && targetX == meetX + 20.0
}`,
    needs: ['state meetX', 'state meetY', 'state owner'],
  },
  {
    id: 'radio',
    file: 'gallery/radio/sim.vey',
    target: 'predict',
    goal: 'Use forecast increments of one tenth of a minute instead of a quarter. Both coordinates must use the rounded time.',
    find: 'round(minutes * 4.0) / 4.0',
    replacement: 'round(minutes * 10.0) / 10.0',
    tests: `test "six second steps" {
    report = 2
    vx = .1
    vy = -.2
    predict(3.12)
    assert abs(forecast - 3.1) < .001
    assert abs(aheadX - .31) < .001 && abs(aheadY + .62) < .001
}`,
    needs: ['state forecast', 'state vx', 'state vy', 'field fix'],
  },
  {
    id: 'mirrors',
    file: 'gallery/glass/sim.vey',
    target: 'select',
    goal: 'Move by the requested number of editable pieces, not board cells. Support backward steps, wraparound and empty boards.',
    replacement: `{
    var total = 0
    for i in 0..49 { total += int(editable(i)) }
    if total == 0 || step == 0 { return }
    let stride = step < 0 ? -1 : 1
    let n = abs(step % total)
    repeat n == 0 && !editable(cursor) ? total : n {
        repeat 49 {
            cursor = (cursor + 49 + stride) % 49
            if editable(cursor) { break }
        }
    }
}`,
    tests: `test "skip empty cells" {
    tile[4].kind = 1
    tile[9].kind = 1
    tile[13].kind = 1
    cursor = 4
    select(2)
    assert cursor == 13
    select(-5)
    assert cursor == 4
}`,
    needs: ['state cursor', 'fn editable('],
  },
  {
    id: 'rain',
    file: 'gallery/runes/sim.vey',
    target: 'heightAt',
    goal: 'Give the raised ridge a level summit from −0.10 to +0.10. Preserve the slope outside the summit and the flat ground when disabled.',
    find: 'abs(x) * .78',
    replacement: 'max(0.0, abs(x) - 0.1) * .78',
    tests: `test "flat top" {
    ridge = true
    assert heightAt(-.1) == heightAt(.0)
    assert heightAt(.1) == .55
    assert heightAt(.2) < heightAt(.1)
    ridge = false
    assert heightAt(.0) == .0
}`,
    needs: ['state ridge'],
  },
  {
    id: 'bridge',
    file: 'gallery/bridge/puzzle.vey',
    with: ['packages/engine/physics/physics.vey'],
    target: 'erase',
    goal: 'Allow −1 to erase the last paper beam. Refund its actual cost. Reject all other negative slots, empty designs and edits during a run.',
    replacement: `{
    let index = i == -1 ? beams - 1 : i
    if status != 0 || index < 0 || index >= beams { return false }
    spent -= cost(beam[index].kind)
    beams -= 1
    for j in index..beams {
        beam[j].a = beam[j + 1].a
        beam[j].b = beam[j + 1].b
        beam[j].kind = beam[j + 1].kind
        beam[j].joint = -1
    }
    return true
}`,
    tests: `test "erase the last beam" {
    init(0)
    assert !erase(-1)
    assert add(1, 5, FOLD)
    assert !erase(-2)
    assert erase(-1)
    assert spent == 0 && beams == 0
}`,
    needs: ['state beams', 'field beam', 'fn cost('],
  },
  {
    id: 'ink',
    file: 'gallery/ink/sim.vey',
    target: 'stroke',
    goal: 'Skip consecutive duplicates in either direction when the pen colour is unchanged. Keep a second overprint in a different colour.',
    find: 'if strokes >= MAX {',
    replacement: `if strokes > 0 {
        let j = strokes - 1
        let same = pen[j].x == x && pen[j].y == y && pen[j].u == u && pen[j].v == v
        let reverse = pen[j].x == u && pen[j].y == v && pen[j].u == x && pen[j].v == y
        if pen[j].spot == spot && (same || reverse) { return }
    }
    if strokes >= MAX {`,
    tests: `test "no retrace" {
    stroke(0, 0, 3, 4, 1)
    stroke(3, 4, 0, 0, 1)
    assert strokes == 1
    stroke(0, 0, 3, 4, 2)
    assert strokes == 2 && length == 10.0
}`,
    needs: ['field pen', 'state strokes', 'state length'],
  },
  {
    id: 'attention',
    file: 'gallery/attention/sim.vey',
    target: 'edit',
    goal: 'Round edited RGB values to whole bytes after clamping. Keep fractional query and key edits unchanged.',
    find: 'clamp(v, 0.0, 255.0)',
    replacement: 'round(clamp(v, 0.0, 255.0))',
    tests: `test "byte colours" {
    edit(2, 8, 41.8)
    edit(2, 1, .75)
    assert value[2, 0] == 42.0
    assert query[2, 1] == .75
}`,
    needs: ['tensor value', 'tensor query'],
  },
  {
    id: 'growth',
    file: 'src/starter/model.vey',
    target: 'main',
    goal: 'Freeze the prediction at the closest observed day for requests outside day 0 to day 10. Keep the model and training loop.',
    find: 'real(day - 5)',
    replacement: 'real(clamp(day, 0, 10) - 5)',
    tests:
      'test "stay within observed days" { assert abs(main(-8)-4.0)<.01 assert abs(main(25)-24.0)<.01 }',
    needs: ['net Sprout'],
  },
  {
    id: 'mill',
    file: 'examples/mill.vey',
    target: 'speed',
    goal: 'Cap extrapolated rotor speeds at 24 revolutions per minute and never report a negative speed. Do not retrain in speed().',
    find: 'Mill.output[0] * 24.0',
    replacement: 'clamp(Mill.output[0] * 24.0, 0.0, 24.0)',
    tests: 'test "outside training winds" { assert main(4,20,30)==24.0 assert speed(-10)==0.0 }',
    needs: ['net Mill'],
  },
  {
    id: 'service',
    file: 'src/starter/service.vey',
    target: 'main',
    goal: 'Accept up to one million jobs, inclusively. Keep the invalid sentinel and round partial batches to the next turn.',
    find: 'jobs <= 100_000',
    replacement: 'jobs <= 1_000_000',
    tests: 'test "larger batches" { assert main(999999)==125000 assert main(1000001)==-1 }',
    needs: ['guard jobs', 'jobs / 8'],
  },
  {
    id: 'prediction',
    file: 'examples/prediction.vey',
    target: 'gust',
    goal: 'Push toward the centre with a total velocity of 0.02 and no movement at the exact centre.',
    replacement: `{
    let dx = .5 - x
    let dy = .5 - y
    let radius = sqrt(dx * dx + dy * dy)
    let factor = radius > 0.0 ? .02 / radius : 0.0
    vx = dx * factor
    vy = dy * factor
}`,
    tests: `test "radial gust" {
    x = .5
    y = .5
    gust()
    assert vx == 0.0 && vy == 0.0
    x = .25
    gust()
    assert vx == .02 && vy == 0.0
}`,
    needs: ['state x', 'state y', 'state vx', 'state vy'],
  },
  {
    id: 'retry',
    // Keep the original challenge after correcting the live kernel.
    file: 'bench/prompts/fixtures/relay.vey',
    target: 'nextWake',
    goal: 'Saturate exponential retries at a positive deadline before the integer multiplication overflows. Keep the early retry times.',
    replacement: `{
    if sent >= retries || first >= budget { return budget }
    var at = first
    repeat min(sent, 31) {
        if at > (budget - first) / 2 { return budget }
        at = at * 2 + first
    }
    return at
}`,
    tests: 'test "large deadline" { assert nextWake(2000000000,1000000000,1,4)==2000000000 }',
    needs: ['sent >= retries', 'at * 2'],
  },
  {
    id: 'signals',
    file: 'packages/relay/kernels/signals.vey',
    target: 'process',
    goal: 'Add service 4 for integer mean per row, retaining all three original operations. Keep invalid batches atomic and return the byte count.',
    replacement: `{
    guard service >= 1 && service <= 4 else { return 0 }
    guard count > 0 && count <= answers.len && width > 0 && width <= trace.len / count else {
        return 0
    }
    for i in 0..count {
        let start = i * width
        let end = start + width
        var result = 0
        if service == 1 || service == 4 {
            for j in start..end { result += trace[j] }
            if service == 4 { result /= width }
        } else if service == 2 {
            var low = 255
            var high = 0
            for j in start..end {
                low = min(low, trace[j])
                high = max(high, trace[j])
            }
            result = high - low
        } else {
            for j in start + 1..end {
                result += int(trace[j-1] < 128 && trace[j] >= 128)
            }
        }
        answers[i] = result
    }
    completed += count
    return count * 4
}`,
    tests: `test "integer row means" {
    trace[0] = 3
    trace[1] = 6
    trace[2] = 2
    trace[3] = 10
    assert process(4, 2, 2) == 8
    assert answers[0] == 4 && answers[1] == 6
    assert process(5, 2, 2) == 0 && completed == 2
}`,
    needs: ['buffer trace', 'buffer answers', 'state completed'],
  },
]
