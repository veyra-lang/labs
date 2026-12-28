// An independent set of short tutorial files. Include every working lesson
// in examples/ten. The deliberately broken exercise is not a valid baseline.
export const lessons = [
  {
    id: 'arch',
    target: 'main',
    goal: 'Preview the intact reef if the requested radius is zero or negative. Keep the existing arch for positive radii.',
    find: 'Reef.tunnel(23.0, 10.0, 0.0, 23.0, 10.0, 31.0, r)',
    replacement: 'if radius > 0.0 { Reef.tunnel(23.0, 10.0, 0.0, 23.0, 10.0, 31.0, r) }',
    tests:
      'test "preview solid reef" { assert main(0.0)>0 assert Reef.ray(23.0,10.0,0.0,0.0,0.0,1.0,32.0) }',
    needs: ['volume Reef', 'Reef.mesh'],
  },
  {
    id: 'lamps',
    target: 'light',
    goal: 'Keep lamp brightness below or equal to 0.8, preserving dark values and every row of the kernel.',
    find: 'sat(p.position * gain)',
    replacement: 'clamp(p.position * gain, 0.0, 0.8)',
    tests:
      'test "limit the final lamp" { reset() lamp[65538].position=.9 light(2.0) assert lamp[65538].brightness==.8 assert lamp[0].brightness==0.0 }',
    needs: ['field lamp', 'p.brightness'],
  },
  {
    id: 'samples',
    target: 'clampByte',
    goal: 'Reserve byte values 251 to 255 for control messages. Saturate all larger payloads at 250 and keep ordering and idempotence.',
    find: 'clamp(n, 0, 255)',
    replacement: 'clamp(n, 0, 250)',
    tests:
      'test "reserved codes" { assert clampByte(254)==250 assert clampByte(250)==250 assert clampByte(-1)==0 }',
    needs: ['clamp(n, 0, 255)'],
  },
  {
    id: 'damping',
    target: 'main',
    goal: 'Clamp friction to zero through one so out-of-range values cannot amplify the shock.',
    find: 'damping * (speed[i] + 0.18 * pull)',
    replacement: 'clamp(damping, 0.0, 1.0) * (speed[i] + 0.18 * pull)',
    tests:
      'test "physical friction range" { let low=main(.0) let high=main(1.0) assert main(-.5)==low assert main(1.2)==high }',
    needs: ['buffer speed', 'buffer height', 'buffer peak'],
  },
  {
    id: 'flight',
    target: 'main',
    goal: 'Limit the magnitude of the evaluation gust to 0.8 for both paths. Preserve the recorded training winds.',
    find: 'gust * cos(real(step.index) * 0.11)',
    replacement: 'clamp(gust, -.8, .8) * cos(real(step.index) * 0.11)',
    tests:
      'test "saturated gust" { main(.8) let y=trial[75].pilot let x=trial[75].replay main(1.7) assert trial[75].replay==x assert trial[75].pilot==y }',
    needs: ['field trial', 'field tape', 'net Wing'],
  },
  {
    id: 'jump',
    target: 'clears',
    goal: 'Grant a one-step grace period after leaving the first platform for jumps held at least ten steps. Short late taps still miss.',
    find: 'press > 18 || press >= release',
    replacement: 'press > 19 || (press == 19 && release < 29) || press >= release',
    tests: 'test "late jump" { assert clears(19,29) assert !clears(19,28) assert !clears(20,33) }',
    needs: ['press > 18', 'release && v'],
  },
  {
    id: 'quarry',
    target: 'main',
    goal: 'Use zero or negative radius for a preview with no crater. Refresh the height map and report no rebuilt chunks.',
    find: 'Quarry.ball(15, 7, 15, r, Quarry.air)',
    replacement: 'if radius > 0 { Quarry.ball(15, 7, 15, r, Quarry.air) }',
    tests:
      'test "intact surface" { assert main(0)==0 assert rebuilt==0 && quads==0 assert surface[495]==8.0 assert main(-1)==0 }',
    needs: ['world Quarry', 'buffer surface', 'state rebuilt'],
  },
  {
    id: 'replay',
    target: 'main',
    goal: 'Let four presses reach gate one. Preserve the second gate threshold and report the first missed tick.',
    find: 'tick == 6 && steps < 5',
    replacement: 'tick == 6 && steps < 4',
    tests:
      'test "partial recovery" { buttons[5]=0 assert main()==12 buttons[4]=1 assert main(true)==0 buttons[4]=0 buttons[3]=0 assert main()==6 }',
    needs: ['buffer buttons', 'buffer trace'],
  },
  {
    id: 'tickets',
    target: 'total',
    goal: 'Reject negative values and totals above the signed 32-bit limit with −1. A free ticket always has a zero total for valid group sizes.',
    replacement:
      '{ if count<0 || fare<0 || fare>0 && count>2147483647/fare { return -1 } return count*fare }',
    tests:
      'test "invalid fares and overflow" { assert total(-1)==-1 assert total(3,-1)==-1 assert total(1500000000,2)==-1 assert total(5,0)==0 }',
    needs: ['count * fare', 'fare: int'],
  },
  {
    id: 'wire',
    target: 'main',
    goal: 'Treat negative counts of missing bytes as malformed input. Reject the packet and preserve the first complete move.',
    find: 'accepted = Move.unpack(next - clamp(missing, 0, next))',
    replacement: 'accepted = missing >= 0 && Move.unpack(next - min(missing, next))',
    tests:
      'test "negative truncation" { assert main(0)==42 assert main(-2)==41 && !accepted assert Move.down && Move.tool==3 }',
    needs: ['packet Move', 'state accepted'],
  },
].map(({ id, ...spec }) => ({ id: 'lesson-' + id, file: 'examples/ten/' + id + '.vey', ...spec }))
