// Run browser checks without playing the game through the user's speakers.
// node --import ./tools/rover-quiet.mjs tools/rover-...-test.mjs ...
// Only the last physical output is silent. Offline buffers, analyser taps,
// WebAudio worklets and captured video tracks retain the real samples.
import { isMainThread } from 'node:worker_threads'

function quiet() {
  if (globalThis.__roverTestSilence) return
  const media = globalThis.HTMLMediaElement?.prototype
  if (media) {
    const mute = Object.getOwnPropertyDescriptor(media, 'muted')
    if (mute?.configurable && mute.set) {
      Object.defineProperty(media, 'muted', {
        ...mute,
        set() {
          mute.set.call(this, true)
        },
      })
    }
    const play = media.play
    media.play = function (...args) {
      this.muted = true
      return play.apply(this, args)
    }
    document.addEventListener(
      'play',
      e => {
        if (e.target instanceof HTMLMediaElement) e.target.muted = true
      },
      true,
    )
  }
  const sinks = new WeakMap()
  for (const Context of new Set([globalThis.AudioContext, globalThis.webkitAudioContext])) {
    if (!Context) continue
    let proto = Context.prototype,
      prop
    while (proto && !(prop = Object.getOwnPropertyDescriptor(proto, 'destination')))
      proto = Object.getPrototypeOf(proto)
    // Do not connect a live node at all on a browser that denies interception.
    if (!prop?.get || (proto === Context.prototype && !prop.configurable)) {
      for (const name of ['AudioContext', 'webkitAudioContext'])
        if (globalThis[name] === Context) globalThis[name] = undefined
      continue
    }
    Object.defineProperty(Context.prototype, 'destination', {
      configurable: true,
      get() {
        if (sinks.has(this)) return sinks.get(this)
        const source = this.createGain(),
          mute = this.createGain()
        mute.gain.value = 0
        // Connect exactly once at zero. The extra gain is held privately
        // so even a test of the master gain cannot turn the speakers on.
        source.connect(mute).connect(prop.get.call(this))
        sinks.set(this, source)
        return source
      },
    })
  }
  Object.defineProperty(globalThis, '__roverTestSilence', { value: true })
}
if (isMainThread) {
  const { chromium, webkit, firefox } = await import('playwright-core')
  for (const type of [chromium, webkit, firefox]) {
    const original = type.launch.bind(type)
    type.launch = async function (options = {}) {
      if (type === chromium)
        options = { ...options, args: [...(options.args || []), '--mute-audio'] }
      const browser = await original(options)
      const create = browser.newContext.bind(browser)
      browser.newContext = async function (...args) {
        const context = await create(...args)
        await context.addInitScript(quiet)
        return context
      }
      return browser
    }
  }
}
