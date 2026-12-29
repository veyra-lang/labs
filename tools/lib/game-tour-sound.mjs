import assert from 'node:assert/strict'
import { saved, wav } from './game-tour-files.mjs'
import { stroke } from './game-tour-input.mjs'

const rate = 24000
// A note at 73 Hz precedes a later, unwanted steady tone at the same pitch.
// A 277 Hz line crosses the brush and should survive.
function recording() {
  const frames = 8 * rate
  const file = Buffer.alloc(44 + frames * 2)
  file.write('RIFF', 0)
  file.writeUInt32LE(file.length - 8, 4)
  file.write('WAVEfmt ', 8)
  for (const [offset, value] of [
    [16, 16],
    [24, rate],
    [28, 2 * rate],
    [40, 2 * frames],
  ])
    file.writeUInt32LE(value, offset)
  for (const [offset, value] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ])
    file.writeUInt16LE(value, offset)
  file.write('data', 36)
  const pcm = new Int16Array(frames)
  for (let i = 0; i < frames; i++) {
    const t = i / rate
    const base = 2 * Math.PI * t
    const amp = t < 3 ? 0.28 * Math.exp(-t) : t >= 4 ? 0.25 : 0
    const sample =
      amp * Math.sin(73 * base) + 0.19 * Math.sin(277 * base) + 0.05 * Math.cos(146 * base)
    pcm[i] = Math.round(32768 * sample)
  }
  pcm[121] = -32768
  pcm[122] = 32767
  for (let i = 0; i < frames; i++) file.writeInt16LE(pcm[i], 44 + 2 * i)
  return { file, pcm }
}

function power(pcm, f, lo, hi, windowed = true) {
  let x = 0,
    y = 0
  for (let i = lo; i < hi; i++) {
    const t = (i - lo + 0.5) / (hi - lo)
    const w = pcm[i] * (windowed ? 0.5 - 0.5 * Math.cos(t * 2 * Math.PI) : 1)
    const phase = (2 * Math.PI * i * f) / rate
    x += w * Math.cos(phase)
    y += w * Math.sin(phase)
  }
  return Math.hypot(x, y)
}

export async function sound(ui) {
  const { el, touch, engine, tap, match, shot, choose, page, text, layout } = ui
  const check = () =>
    layout([
      '#restorer',
      '#graphDeck',
      '#timePlot',
      '#bounds',
      '#readLevel',
      '#monitor',
      '#listenRow',
      '#brushHint',
      '#restorer button',
      '#tools button',
      '#tools label',
    ])
  const grab = async (mode, name) => {
    await choose('#audition', mode)
    const { pcm, name: actual } = await wav(ui, '#save')
    assert.equal(actual, name + '.wav')
    return pcm
  }
  await check()
  await match('#drop', /−\d+\.\d/)
  // The built-in example is a spectrum only. Import a local recording
  // before requesting playback or a downloadable waveform.
  assert.ok(await el('#listen').isHidden())
  assert.ok(await el('#save').isHidden())
  const { bytes } = await saved(ui, '#model-data', 'csv')
  assert.equal(bytes.toString('utf8').trim().split('\n').length, 342)
  await tap('#whole')
  await match('#bounds', /0\.00–8\.00/)
  await tap('#undoAudio')
  await match('#bounds', /4\.00–8\.00/)
  const { file, pcm } = recording()
  const [dialog] = await Promise.all([page.waitForEvent('filechooser'), tap('#track')])
  await dialog.setFiles({ name: 'second-half.wav', mimeType: 'audio/wav', buffer: file })
  await ui.wait('#clipName', /second-half\.wav/)
  if (engine === 'chromium') {
    await tap('#listen')
    await el('#audioHead').waitFor({ state: 'visible' })
    await tap('#code')
    await tap('#dismiss')
    await el('#audioHead').waitFor({ state: 'hidden' })
  }
  const source = await grab('input', 'original')
  assert.deepEqual(source, pcm)
  await choose('#harmonics', 1)
  const rect = await el('#timePlot').boundingBox()
  const mark = (seconds, hz) => [
    rect.x + (rect.width * seconds) / 8,
    rect.y + (rect.height * (360 - hz)) / 340,
  ]
  const points = [mark(4.16, 73), mark(6, 73), mark(7.84, 73)]
  if (touch && engine !== 'chromium') {
    await ui.at(...points[0])
    await match('#brushHint', /other end/)
    await ui.at(...points[2])
  } else await stroke(ui, points)
  await ui.wait('#focusHz', /73 /)
  const [lo, hi] = (await text('#bounds')).match(/[\d.]+/g).map(s => Math.round(Number(s) * rate))
  assert.ok(lo > 4 * rate && lo < 4.3 * rate && hi > 7.7 * rate && hi < 8 * rate)
  await check()
  await shot('brush')
  const filtered = await grab('clean', 'filtered')
  assert.deepEqual(source.subarray(0, lo), filtered.subarray(0, lo))
  assert.deepEqual(source.subarray(hi), filtered.subarray(hi))
  const removed = await grab('removed', 'removed')
  assert.equal(removed.length, pcm.length)
  assert.ok(removed.subarray(0, lo).every(x => !x))
  assert.ok(removed.subarray(hi).every(x => !x))
  let maxError = 0
  for (let i = 0; i < pcm.length; i++)
    maxError = Math.max(maxError, Math.abs(source[i] - filtered[i] - removed[i]))
  assert.ok(maxError <= 1)
  const reduction = f => 20 * Math.log10(power(source, f, lo, hi) / power(filtered, f, lo, hi))
  const hum = reduction(73),
    note = reduction(277),
    harmonic = reduction(146)
  const shown = Number((await text('#drop')).match(/[\d.]+/)[0])
  const plain =
    20 * Math.log10(power(source, 73, lo, hi, false) / power(filtered, 73, lo, hi, false))
  assert.ok(hum > 20 && plain > 20)
  assert.ok(Math.abs(hum - shown) < 0.2, 'measured ' + hum + ' versus displayed ' + shown)
  assert.ok(Math.abs(note) < 0.05 && Math.abs(harmonic) < 0.1)
  await shot('residual')
  await check()
  return {
    selection: [lo, hi],
    hz: 73,
    reductionDb: +hum.toFixed(2),
    unweightedDb: +plain.toFixed(2),
    shown,
    otherToneDb: +note.toFixed(3),
    maxError,
    unalteredSamples: lo + pcm.length - hi,
  }
}
