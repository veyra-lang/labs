// The motors on the audio thread. One processor, eight outputs: one per rover,
// the last one for the garage. All the sound comes from motors.wasm.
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
    this.out = new Float32Array(heap, MAP.out, AT.V * AT.QUANTUM)
    // 0 off, 1 on, more: quanta that are left to fade out.
    this.state = new Int32Array(AT.V)
    this.open = true
    this.port.onmessage = e => this.hear(e.data)
  }
  hear(message) {
    if (message instanceof Float32Array) {
      this.aim.set(message.subarray(0, this.aim.length))
      return
    }
    const v = message.voice
    if (message.close) this.open = false
    else if (message.build) {
      this.spec.set(message.build.spec, v * AT.SPEC)
      message.build.seats.forEach((s, k) => this.lib.seat(v, k, ...s))
      message.build.rings.forEach((r, k) => this.lib.ring(v, k, ...r))
      if (message.aim) this.aim.set(message.aim, v * AT.AIM)
      if (!message.keep) this.lib.clear(v)
      this.state[v] = 1
    } else if (message.bang) {
      if (this.state[v]) this.lib.bang(v, message.bang)
    } else if (message.off) this.state[v] = Math.max(this.state[v], this.state[v] ? 40 : 0)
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
      this.lib.render(v)
      const at = v * AT.QUANTUM
      outputs[v][0].set(this.out.subarray(at, at + AT.QUANTUM))
    }
    return this.open
  }
}
registerProcessor('rover-motors', Motors)
