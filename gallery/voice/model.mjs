import { paintFrame } from './films.mjs'

export function sensor(vm) {
  const e = vm.exports,
    a = vm.arrays
  const buffer = document.createElement('canvas')
  buffer.width = 128
  buffer.height = 80
  const reader = buffer.getContext('2d', { alpha: false, willReadFrequently: true })
  const film = document.createElement('canvas')
  film.width = 384
  film.height = 240
  const art = film.getContext('2d', { alpha: false, willReadFrequently: true })
  function read(source) {
    reader.drawImage(source, 0, 0, 128, 80)
    a.pixels.set(reader.getImageData(0, 0, 128, 80).data)
  }
  function draw(mode, word, variation, t, visible = false) {
    paintFrame(art, mode, word, variation, t, visible)
    read(film)
  }
  function clip(mode, word, variation, frames = 64, visible = false, personal = false) {
    e.begin(mode, personal)
    for (let i = 0; i < frames; i++) {
      const t = i / (frames - 1)
      draw(mode, word, variation, t, visible)
      e.sample(t * 2.6)
    }
    return e.prepare()
  }
  function teach(mode) {
    e.begin(mode, 0)
    if (e.examples(0) >= 2 && e.examples(1) >= 2 && e.examples(2) >= 2) return
    if (mode === 1) e.color(4, 216, 238)
    for (let i = 0; i < 3; i++) e.erase(i)
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 2; j++) {
        const prepared = clip(mode, i, j, 64, false)
        if (prepared !== 0) throw Error('Example motion unavailable (' + prepared + ')')
        const learned = e.learn(i)
        if (learned !== j + 1) throw Error('Example mismatch (' + learned + ')')
      }
    e.begin(mode, 0)
  }
  function clear() {
    reader.clearRect(0, 0, buffer.width, buffer.height)
    art.clearRect(0, 0, film.width, film.height)
    a.pixels.fill(0)
  }
  return { read, draw, clip, teach, clear }
}
