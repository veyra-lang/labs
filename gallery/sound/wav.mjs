import { waveFile } from '../paint.mjs'

// Keep all 16 bits, including the negative full-scale sample. Using one
// gain for the entire clip would alter untouched samples outside the brush.
export function encode(samples) {
  const result = new Uint8Array(44 + 2 * samples.length)
  result.set(waveFile([], rate))
  const view = new DataView(result.buffer)
  view.setUint32(4, result.length - 8, true)
  view.setUint32(40, result.length - 44, true)
  for (let i = 0; i < samples.length; i++) {
    const value = Math.round(samples[i] * 32768)
    view.setInt16(44 + 2 * i, Math.min(32767, Math.max(-32768, value)), true)
  }
  return result
}

const rate = 24000
export const limit = 128 * 1024 * 1024
export const secondsPerWindow = 12
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const codeError = tr =>
  new Error(
    tr(
      'Нужен WAV с одним или двумя каналами, 16–96 кГц.',
      'Use mono or stereo PCM WAV at 16–96 kHz.',
    ),
  )

// Walk the RIFF directory without decoding the entire file. In particular
// this never reads a large artwork or metadata chunk just to skip it.
export async function inspectWav(file, tr) {
  if (file.size < 44 || file.size > limit) throw codeError(tr)
  const read = async (start, n) => {
    const bytes = await file.slice(start, start + n).arrayBuffer()
    if (bytes.byteLength !== n) throw codeError(tr)
    return new DataView(bytes)
  }
  const riff = await read(0, 12)
  const end = riff.getUint32(4, true) + 8
  if (end > file.size || riff.getUint32(0) !== 0x52494646 || riff.getUint32(8) !== 0x57415645)
    throw codeError(tr)
  let info,
    offset = 0,
    count = 0,
    index = 0
  for (let at = 12; at + 8 <= end;) {
    if (++index > 1024) throw codeError(tr)
    const header = await read(at, 8)
    const tag = header.getUint32(0),
      n = header.getUint32(4, true)
    at += 8
    if (at + n > end) throw codeError(tr)
    if (tag === 0x666d7420) {
      if (n < 16 || info) throw codeError(tr)
      const fmt = await read(at, 16)
      const type = fmt.getUint16(0, true),
        channels = fmt.getUint16(2, true)
      const sr = fmt.getUint32(4, true),
        align = fmt.getUint16(12, true),
        bits = fmt.getUint16(14, true)
      if (
        ![1, 3].includes(type) ||
        ![1, 2].includes(channels) ||
        sr < 16000 ||
        sr > 96000 ||
        ![8, 16, 24, 32].includes(bits) ||
        (type === 3 && bits !== 32) ||
        align !== (bits * channels) / 8
      )
        throw codeError(tr)
      info = { sr, align, bits, channels, type }
    } else if (tag === 0x64617461) {
      if (offset) throw codeError(tr)
      offset = at
      count = n
    }
    at += n + (n & 1)
  }
  if (!info || !offset || !count || count % info.align) throw codeError(tr)
  const frames = count / info.align
  if (frames < info.sr)
    throw new Error(tr('Выбери запись от одной секунды.', 'Choose at least one second of audio.'))
  return {
    ...info,
    frames,
    offset,
    file,
    lastStart: Math.max(0, frames - secondsPerWindow * info.sr),
  }
}

function readSample(view, i, type, bits) {
  if (type === 3) return view.getFloat32(i, true)
  if (bits === 8) return (view.getUint8(i) - 128) / 128
  if (bits === 16) return view.getInt16(i, true) / 32768
  if (bits === 24) return (view.getUint16(i, true) | (view.getInt8(i + 2) << 16)) / 8388608
  return view.getInt32(i, true) / 2147483648
}

function channelData(part, channel, first = 0, last = part.count) {
  const { sr, align, bits, channels, type } = part.recording
  const stride = bits / 8,
    start = channel * stride
  if (channel < 0 || channel >= channels || last - first > secondsPerWindow * sr)
    throw RangeError('Bad channel or range')
  const array = new Float64Array(last - first)
  for (let i = first; i < last; i++)
    array[i - first] = readSample(part.view, i * align + start, type, bits)
  return array
}

// The preview is a separate, bounded mono view. Use a windowed low-pass
// interpolator when the source rate differs. Exports never resample.
function resample(mono, sr) {
  if (sr === rate) return Float32Array.from(mono)
  const n = Math.round((mono.length * rate) / sr)
  const output = new Float32Array(n)
  const phases = 128,
    half = 24,
    taps = half * 2
  const cut = Math.min(rate / sr, 1) * 0.86
  const weights = new Float64Array(phases * taps)
  for (let p = 0; p < phases; p++) {
    let sum = 0
    for (let k = 0; k < taps; k++) {
      const d = k - half + 1 - p / phases
      const x = Math.PI * d
      const window = 0.42 + 0.5 * Math.cos(x / half) + 0.08 * Math.cos((2 * x) / half)
      const w = window * (x === 0 ? cut : Math.sin(x * cut) / x)
      weights[p * taps + k] = w
      sum += w
    }
    for (let k = 0; k < taps; k++) weights[p * taps + k] /= sum
  }
  for (let i = 0; i < n; i++) {
    const bin = Math.round((i * sr * phases) / rate)
    const at = Math.floor(bin / phases) - half + 1
    const base = (bin % phases) * taps
    let value = 0
    for (let k = 0; k < taps; k++)
      value += weights[base + k] * mono[clamp(at + k, 0, mono.length - 1)]
    output[i] = clamp(value, -1, 1)
  }
  return output
}

export function previewChannel(part, channel = 'mix') {
  const {
    view,
    count,
    recording: { channels, sr, type, align, bits },
  } = part
  const mono = new Float64Array(count)
  for (let i = 0; i < count; i++) {
    const left = readSample(view, i * align, type, bits)
    const right = channels === 2 ? readSample(view, i * align + bits / 8, type, bits) : left
    if (
      !Number.isFinite(left) ||
      !Number.isFinite(right) ||
      Math.abs(left) > 1 ||
      Math.abs(right) > 1
    )
      throw Error('Unsupported sample outside the normalised range.')
    mono[i] = channel === 'left' ? left : channel === 'right' ? right : (left + right) * 0.5
  }
  return resample(mono, sr)
}

export async function readWindow(recording, start = 0, channel = 'mix') {
  const { sr, align, offset, lastStart, file, frames } = recording
  if (!Number.isInteger(start) || start < 0 || start > lastStart)
    throw RangeError('Bad window offset')
  const count = Math.min(frames, secondsPerWindow * sr)
  const low = offset + start * align
  const bytes = await file.slice(low, low + count * align).arrayBuffer()
  if (bytes.byteLength !== count * align) throw RangeError('Incomplete window')
  const part = { recording, start, count, view: new DataView(bytes) }
  const pcm = previewChannel(part, channel)
  return { ...part, pcm }
}

export async function decode(bytes, tr) {
  const recording = await inspectWav(new Blob([bytes]), tr)
  const { pcm } = await readWindow(recording)
  return { pcm, trimmed: recording.lastStart > 0 }
}

function putSample(view, offset, value, original, { bits, type }, removed) {
  if (type === 3) {
    const y = Math.fround(value)
    view.setFloat32(offset, removed ? original - y : y, true)
    return
  }
  const factor = 2 ** (bits - 1)
  const x = original * factor
  const y = clamp(
    Math.round(value * factor),
    Math.max(-factor, x - factor + 1),
    Math.min(factor - 1, x + factor),
  )
  const n = removed ? x - y : y
  if (bits === 8) view.setUint8(offset, n + 128)
  else if (bits === 16) view.setInt16(offset, n, true)
  else if (bits === 24) {
    view.setUint16(offset, n, true)
    view.setInt8(offset + 2, n >> 16)
  } else view.setInt32(offset, n, true)
}

function silence(n, bits) {
  if (!n) return []
  const data = new Uint8Array(Math.min(n, 256 * 1024))
  if (bits === 8) data.fill(128)
  const piece = new Blob([data]),
    out = []
  for (let i = 0; i < n; i += data.length)
    out.push(i + data.length <= n ? piece : piece.slice(0, n - i))
  return out
}

export function exportWav(vm, window, mode) {
  const { exports: e, arrays: a } = vm
  const { recording, start, count, pcm } = window
  const { file, channels, sr, type, bits, offset, align, frames } = recording
  if (!['clean', 'input', 'removed'].includes(mode)) throw RangeError('Unknown export mode')
  if (mode === 'input') return { data: new Blob([file], { type: 'audio/wav' }), limited: 0 }
  const index = i => (i === pcm.length ? count : Math.round((i * sr) / rate))
  const lo = index(e.first.value),
    hi = index(e.last.value)
  if (lo < 0 || lo >= hi || hi > count || e.length.value !== pcm.length)
    throw RangeError('Bad selection')
  const n = hi - lo,
    begin = (start + lo) * align,
    end = (start + hi) * align
  const output = new Uint8Array(n * align),
    view = new DataView(output.buffer)
  const dry = a.dryBlock,
    wet = a.sourceBlock,
    capacity = wet.length
  const removed = mode === 'removed'
  let limited = 0
  for (let channel = 0; channel < channels; channel++) {
    // The existing 24 kHz mono path is already the native output here.
    const preview = sr === rate && type === 1 && bits === 16 && channels === 1
    const signal = preview ? null : channelData(window, channel, lo, hi)
    if (!preview)
      for (let k = 1; k <= e.harmonics.value; k++) {
        for (const reverse of [false, true]) {
          e.beginBand(sr, e.hz.value * k, e.width.value)
          for (let done = 0; done < n; done += capacity) {
            const len = Math.min(n - done, capacity)
            const base = reverse ? n - done - len : done
            wet.set(signal.subarray(base, base + len))
            e.filterBlock(len, reverse)
            signal.set(wet.subarray(0, len), base)
          }
        }
      }
    for (let base = 0; base < n; base += capacity) {
      const size = Math.min(n - base, capacity)
      if (preview) {
        dry.set(a.input.subarray(lo + base, lo + base + size))
        wet.set(a.clean.subarray(lo + base, lo + base + size))
      } else {
        wet.set(signal.subarray(base, base + size))
        for (let j = 0; j < size; j++)
          dry[j] = readSample(
            window.view,
            (lo + base + j) * align + (channel * bits) / 8,
            type,
            bits,
          )
        limited += e.fadeBlock(size, base, n, sr)
      }
      for (let j = 0; j < size; j++) {
        putSample(
          view,
          (base + j) * align + (channel * bits) / 8,
          wet[j],
          dry[j],
          recording,
          removed,
        )
      }
    }
    if (preview) limited = e.limited.value
    else signal.fill(0)
  }
  dry.fill(0)
  wet.fill(0)
  const parts = removed
    ? [
        file.slice(0, offset),
        ...silence(begin, bits),
        output,
        ...silence(frames * align - end, bits),
        file.slice(offset + frames * align),
      ]
    : [file.slice(0, offset + begin), output, file.slice(offset + end)]
  return {
    data: new Blob(parts, { type: 'audio/wav' }),
    limited,
    first: start + lo,
    last: start + hi,
  }
}
