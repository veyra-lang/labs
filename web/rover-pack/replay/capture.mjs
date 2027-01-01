import { prepareTrack, SAMPLE_RATE } from './sound.mjs'
import { mp4 } from './mp4.mjs'
import { soundtrack } from './bed.mjs'

const AVC = ['avc1.4D402A', 'avc1.42E02A', 'avc1.42001F']
const AAC = { codec: 'mp4a.40.2', sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 192000 }
const next = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms))
const onDevice = () => !!(globalThis.VideoEncoder && globalThis.VideoFrame)
const canRecord = () =>
  !!(globalThis.MediaRecorder && globalThis.HTMLCanvasElement?.prototype.captureStream)
export const supported = () => onDevice() || canRecord()
const abort = signal => {
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
  if (document.hidden) throw Error('Return to the game to export a clip.')
}
export function dimensions(frame, edge, ratio) {
  const shape = { wide: 16 / 9, story: 9 / 16, square: 1, source: ratio }[frame] || 16 / 9
  const width = shape >= 1 ? edge : edge * shape
  const height = shape >= 1 ? edge / shape : edge
  const even = v => Math.max(2, Math.round(v / 2) * 2)
  return { width: even(width), height: even(height) }
}
export function quote(settings, ratio) {
  const { frame, edge, fps, quality, start, end, rate, sound } = settings
  const { width, height } = dimensions(frame, edge, ratio)
  const seconds = (end - start) / rate
  const frames = Math.max(1, Math.round(seconds * fps))
  const density = { small: 0.115, balanced: 0.244, high: 0.41 }[quality] ?? 0.244
  const bitrate = Math.max(
    950000,
    Math.round(
      width *
        height *
        fps *
        density *
        Math.pow((1280 * 720) / (width * height), 0.36) *
        Math.pow(30 / fps, 0.28),
    ),
  )
  const expected = Math.ceil(((bitrate + (sound ? AAC.bitrate : 0)) * frames) / fps / 8)
  return { width, height, frames, seconds: frames / fps, bitrate, expected }
}

function recorderFormat(sound, format) {
  if (!canRecord()) return ''
  const mp4sound = sound ? ',mp4a.40.2' : '',
    opus = sound ? ',opus' : ''
  const avc = [
    'video/mp4;codecs=avc1.42E02A' + mp4sound,
    'video/mp4;codecs=avc1.42001F' + mp4sound,
    'video/mp4',
  ]
  const webm = ['video/webm;codecs=vp8' + opus, 'video/webm;codecs=vp9' + opus, 'video/webm']
  const list = format === 'webm' ? webm : format === 'mp4' ? avc : avc.concat(webm)
  return list.find(t => MediaRecorder.isTypeSupported(t)) ?? ''
}
export function availableFormats() {
  return {
    mp4: onDevice() || !!recorderFormat(false, 'mp4'),
    webm: !!recorderFormat(false, 'webm'),
    audio:
      !!(globalThis.AudioEncoder && globalThis.AudioData) ||
      !!(canRecord() && globalThis.AudioContext),
  }
}
export async function encoderFor(settings) {
  const { width, height, bitrate, fps, sound, format } = settings
  if (format === 'webm' || !onDevice()) return null
  if (sound) {
    try {
      if (
        !globalThis.AudioEncoder ||
        !globalThis.AudioData ||
        !(await AudioEncoder.isConfigSupported(AAC)).supported
      )
        return null
    } catch {
      return null
    }
  }
  for (const codec of AVC) {
    const config = {
      codec,
      width,
      height,
      framerate: fps,
      bitrate,
      latencyMode: 'realtime',
      avc: { format: 'avc' },
    }
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config
    } catch {}
  }
  return null
}

const MAX_VIDEO = 180 * 1024 * 1024
const tooBig = 'Large clip. Shorten the range or choose a smaller frame.'
const unsupported = 'Try a smaller frame, Auto format or silent video.'
function channel() {
  return { samples: [], info: null }
}
async function precise(canvas, s, signal, draw, report, config) {
  const video = channel(),
    audio = s.sound ? channel() : null
  const generate = audio ? await prepareTrack(signal) : null
  let failed,
    total = 0
  const error = () => {
    failed = Error(unsupported)
  }
  const writer = track => (chunk, meta) => {
    if (failed) return
    const d = meta?.decoderConfig?.description
    if (d) track.info = new Uint8Array(d).slice()
    const time = chunk.timestamp
    if (time < (track.samples.at(-1)?.time ?? -Infinity)) {
      failed = Error(unsupported)
      return
    }
    total += chunk.byteLength
    if (total > MAX_VIDEO) {
      failed = Error(tooBig)
      return
    }
    const data = new Uint8Array(chunk.byteLength)
    chunk.copyTo(data)
    track.samples.push({ data, time, key: chunk.type === 'key' })
  }
  const pictures = new VideoEncoder({ output: writer(video), error })
  let effects
  let refresh = performance.now(),
    spun = 0
  try {
    pictures.configure(config)
    if (audio) {
      effects = new AudioEncoder({ output: writer(audio), error })
      effects.configure(AAC)
    }
    const size = SAMPLE_RATE / s.fps
    for (let i = 0; i < s.frames; i++) {
      abort(signal)
      if (failed) throw failed
      const time = Math.round((i * 1e6) / s.fps)
      const view = draw(i)
      const frame = new VideoFrame(canvas, {
        timestamp: time,
        duration: Math.round(((i + 1) * 1e6) / s.fps) - time,
      })
      try {
        pictures.encode(frame, { keyFrame: i % (s.fps * 2) === 0 })
      } finally {
        frame.close()
      }
      if (effects) {
        const bytes = generate(view, size, i === s.frames - 1)
        const source = new AudioData({
          format: 'f32-planar',
          sampleRate: SAMPLE_RATE,
          numberOfFrames: size,
          numberOfChannels: 2,
          timestamp: time,
          data: bytes,
        })
        try {
          effects.encode(source)
        } finally {
          source.close()
        }
      }
      // Let the page react to Stop, bound the codec queue on mobile, and
      // never let encoder speed change the clip duration or move a cut.
      while (pictures.encodeQueueSize > 3 || effects?.encodeQueueSize > 6) {
        if (failed) throw failed
        abort(signal)
        await next(6)
      }
      if (performance.now() - refresh >= 12 || ++spun >= 4) {
        report(i + 1, s.frames, total)
        await next(s.handheld ? 10 : 3)
        refresh = performance.now()
        spun = 0
      }
    }
    await Promise.all([pictures.flush(), effects?.flush()])
    abort(signal)
    if (failed) throw failed
    if (video.samples.length !== s.frames) throw Error(unsupported)
    return mp4(s, video, audio)
  } finally {
    if (pictures.state !== 'closed') pictures.close()
    if (effects && effects.state !== 'closed') effects.close()
  }
}

// Stream recorders can omit the duration. Annotate only the recognised
// open-ended WebM header (1 ms clock, no seek table); leave all other
// files untouched. Slice the blob rather than copying the encoded movie.
export async function finishStream(file, duration) {
  if (file.type !== 'video/webm') return file
  const lead = new Uint8Array(await file.slice(0, 256).arrayBuffer())
  const marker = [
    0x18, 0x53, 0x80, 0x67, 1, 255, 255, 255, 255, 255, 255, 255, 0x15, 0x49, 0xa9, 0x66,
  ]
  const i = lead.findIndex((b, k) => b === marker[0] && marker.every((x, j) => lead[k + j] === x))
  if (i < 0) return file
  const len = i + marker.length
  if (lead[len] < 0x80 || lead[len] >= 0xf4) return file
  if (![0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40].every((x, j) => lead[len + 1 + j] === x))
    return file
  const end = len + 1 + (lead[len] & 127)
  if (end >= lead.length || lead[end] !== 0x16) return file
  for (let p = len + 1; p < end; p++) if (lead[p] === 0x44 && lead[p + 1] === 0x89) return file
  const item = new Uint8Array(11)
  item.set([0x44, 0x89, 0x88])
  new DataView(item.buffer).setFloat64(3, duration * 1000)
  lead[len] += item.length
  return new Blob([lead.subarray(0, end), item, file.slice(end)], { type: file.type })
}

// Capture the redraw of the actual replay canvas. An isolated synthetic
// engine track keeps menus, other tabs, music and microphone out of the file.
async function realtime(canvas, s, signal, draw, report, mimeType) {
  const live = canvas.captureStream(s.fps)
  let context, recorder
  try {
    let bed
    if (s.sound) {
      context = new AudioContext({ sampleRate: SAMPLE_RATE })
      if (context.state !== 'running') await context.resume()
      const mix = await prepareTrack(signal)
      const target = context.createMediaStreamDestination()
      live.addTrack(target.stream.getAudioTracks()[0])
      bed = await soundtrack(
        context,
        target,
        s,
        draw,
        mix,
        () => abort(signal),
        (frame, n) => report(frame, n, 0, 'audio'),
      )
      report(0, s.frames, 0, true)
    }
    const [track] = live.getVideoTracks()
    recorder = new MediaRecorder(live, {
      mimeType,
      videoBitsPerSecond: s.bitrate,
      audioBitsPerSecond: AAC.bitrate,
    })
    const pieces = []
    let size = 0,
      error = null
    const ended = new Promise(resolve => {
      recorder.addEventListener('stop', resolve, { once: true })
      recorder.onerror = () => {
        error = Error(unsupported)
        resolve()
      }
      recorder.ondataavailable = ({ data }) => {
        if (!data?.size) return
        size += data.size
        if (size > MAX_VIDEO) error = Error(tooBig)
        else pieces.push(data)
      }
    })
    abort(signal)
    draw(0)
    recorder.start(900)
    track.requestFrame?.()
    const at = performance.now()
    bed?.start()
    const elapsed = bed ? bed.elapsed : () => (performance.now() - at) / 1000
    let frame = 1
    while (true) {
      abort(signal)
      if (error) throw error
      if (context?.state === 'suspended') throw Error('Return to the game to record audio.')
      if (bed) await bed.ahead()
      const t = elapsed()
      const last = Math.min(s.frames, Math.floor(t * s.fps) + 1)
      if (last > frame) {
        // Late video may skip a picture, never an interval of audio.
        draw(last - 1)
        track.requestFrame?.()
        frame = last
        report(frame, s.frames, size)
      }
      if (t >= s.seconds) break
      await next(Math.max(2, Math.min(16, 1000 * (frame / s.fps - elapsed()) - 1)))
    }
    if (recorder.state !== 'inactive') recorder.stop()
    await ended
    abort(signal)
    if (error || !size) throw error ?? Error(unsupported)
    return finishStream(new Blob(pieces, { type: mimeType.split(';')[0] }), s.seconds)
  } finally {
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    for (const track of live.getTracks()) track.stop()
    await context?.close().catch(() => {})
  }
}

export async function movie(canvas, settings, signal, draw, report) {
  const format = recorderFormat(settings.sound, settings.format)
  const config = await encoderFor(settings)
  abort(signal)
  if (config) {
    try {
      return await precise(canvas, settings, signal, draw, report, config)
    } catch (error) {
      if (signal.aborted || !format || error.message === tooBig) throw error
      // Some mobile devices advertise an encoder that is unavailable when
      // the camera or a second tab already holds the hardware session.
      report(0, settings.frames, 0, true)
    }
  }
  if (!format) throw Error(unsupported)
  return realtime(canvas, settings, signal, draw, report, format)
}
