// WebSocket runs over an ordered, reliable stream. Count whole gameplay
// packets that missed the authoritative timeline, not TCP retransmissions.
// One sample per sent span, matched to the server's actual input stream.
// Constant storage, no extra messages, and no cost for a spectator.
export function delivery() {
  const slots = 512,
    end = new Int32Array(slots),
    words = new Uint32Array(slots)
  const last = new Uint8Array(128)
  let first = 0,
    next = 0,
    n = 0,
    missed = 0
  function record(dropped) {
    const i = n % last.length
    missed += Number(dropped) - last[i]
    last[i] = Number(dropped)
    n++
  }
  function confirm(line) {
    while (first < next && end[first % slots] <= line.end) {
      const i = first++ % slots
      record(line.at(end[i] - 1) !== words[i])
    }
  }
  return {
    sent(to, word) {
      if (next - first === slots) {
        first++
        record(true)
      }
      const i = next++ % slots
      end[i] = to
      words[i] = word
    },
    confirm,
    resumed(line) {
      confirm(line)
      // Old, unconfirmed packets will be reissued on the new connection.
      while (first < next) {
        first++
        record(true)
      }
    },
    get loss() {
      return n ? Math.round((missed * 1000) / Math.min(n, last.length)) / 10 : null
    },
  }
}
