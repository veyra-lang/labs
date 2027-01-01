// The motors on the audio thread. One processor, two mono outputs per rover,
// the last one for the garage. The exhaust textures follow motors.wasm.
class Motors extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super()
    const { bytes } = processorOptions
    const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes), { math: Math })
    this.lib = wasm.exports
    this.lib.begin(sampleRate)
    const heap = this.lib.memory.buffer
    this.spec = new Float32Array(heap, MAP.spec, AT.V * AT.SPEC)
    this.aim = new Float32Array(heap, MAP.aim, AT.V * AT.AIM)
    // Views are stable for the lifetime of this fixed-size WASM heap.
    // Rebuilding them on each 128-sample callback puts pressure on GC.
    const channels = at =>
      Array.from(
        { length: AT.V },
        (_, v) => new Float32Array(heap, at + v * AT.QUANTUM * 4, AT.QUANTUM),
      )
    this.out = channels(MAP.out)
    this.road = channels(MAP.contact)
    // 0 off, 1 on, more: quanta that are left to fade out.
    this.state = new Int32Array(AT.V)
    this.open = true
    this.startup = null
    this.exhaust = Array.from({ length: AT.V }, () => new Exhaust(sampleRate))
    this.pcm = null
    this.port.onmessage = e => this.hear(e.data)
  }
  hear(message) {
    if (message instanceof Float32Array) {
      if (message.length === this.aim.length) this.aim.set(message)
      return
    }
    if (message.pcm) {
      this.pcm = message.pcm
      return
    }
    const v = message.voice
    if (message.close) this.open = false
    else if (message.build) {
      this.exhaust[v].fit(message.exhaust)
      this.spec.set(message.build.spec, v * AT.SPEC)
      message.build.seats.forEach((s, k) => this.lib.seat(v, k, ...s))
      message.build.rings.forEach((r, k) => this.lib.ring(v, k, ...r))
      if (message.aim) this.aim.set(message.aim, v * AT.AIM)
      if (v === AT.V - 1)
        this.startup = message.curve
          ? { curve: message.curve, frame: 0, pace: message.hz / sampleRate }
          : null
      if (!message.keep) this.lib.clear(v)
      this.state[v] = 1
    } else if (message.bang) {
      if (this.state[v]) this.lib.bang(v, message.bang)
    } else if (message.off) {
      if (v === AT.V - 1) this.startup = null
      this.state[v] = Math.max(this.state[v], this.state[v] ? 40 : 0)
    }
  }
  process(_, outputs) {
    for (let v = 0; v < AT.V; v++) {
      if (!this.state[v] || !outputs[v]?.length) continue
      if (this.state[v] > 1) {
        this.aim[v * AT.AIM + AT.A_GAIN] = 0
        if (--this.state[v] === 1) {
          this.state[v] = 0
          continue
        }
      }
      if (v === AT.V - 1 && this.startup) {
        const s = this.startup
        const offset = Math.min(Math.floor(s.frame * s.pace) * AT.AIM, s.curve.length - AT.AIM)
        for (let j = 0; j < AT.AIM; j++) this.aim[v * AT.AIM + j] = s.curve[offset + j]
        s.frame += AT.QUANTUM
        if (offset + AT.AIM >= s.curve.length) this.startup = null
      }
      this.lib.render(v)
      if (this.pcm && this.exhaust[v].base >= 0)
        this.exhaust[v].mix(
          this.pcm,
          this.out[v],
          0,
          this.aim,
          v * AT.AIM,
          AT,
          this.spec[v * AT.SPEC + AT.P_TOP],
        )
      outputs[v][0].set(this.out[v])
      if (outputs[AT.V + v]?.length) outputs[AT.V + v][0].set(this.road[v])
    }
    return this.open
  }
}
registerProcessor('rover-motors', Motors)

// An optional stereo tap for the lab's own output only. It receives no
// microphone, race master or music bus. No allocation in the audio callback.
class Take extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super()
    const size = Math.min(Math.floor(sampleRate * 8), processorOptions.frames)
    this.left = new Float32Array(size)
    this.right = new Float32Array(size)
    this.at = 0
  }
  process(inputs) {
    const left = inputs[0][0]
    const right = inputs[0][1] ?? left
    if (!left) return true
    const n = Math.min(this.left.length - this.at, left.length)
    for (let k = 0; k < n; k++) {
      this.left[this.at] = left[k]
      this.right[this.at++] = right[k]
    }
    if (this.at < this.left.length) return true
    this.port.postMessage({ left: this.left, right: this.right }, [
      this.left.buffer,
      this.right.buffer,
    ])
    return false
  }
}
registerProcessor('rover-take', Take)
