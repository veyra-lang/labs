# Network records and transports

Separate the bytes from the connection. A Veyra `packet` defines the bytes and creates the encoder and decoder. A browser or Node.js host supplies transport, authentication and permissions.

## A fixed-size message

```veyra
packet Move[7] { seq: int, x: real, y: real, pressed: bool, tool: byte }

pub fn main() -> real {
    let n = Move.pack(82, 12.5, 6.25, true, 3)
    if Move.unpack(n) {
        return Move.x + Move.y
    }
    return -1.0
}

test "truncated input leaves fields unchanged" {
    let n = Move.pack(5, 1.0, 2.0, true, 1)
    assert !Move.unpack(n - 1)
    assert Move.seq == 0
    assert Move.unpack(n)
    assert Move.seq == 5
}
```

This message occupies twenty bytes. Its first six bytes are `56 59 01 07 14 00` in hexadecimal. They encode the two-byte signature, format version 1, packet ID 7 and an unsigned 16-bit length of 20. Numeric fields use little-endian order.

| Field type | Bytes | Check |
| --- | --- | --- |
| `int` | 4 | Signed 32-bit value |
| `real` | 4 | Finite single-precision value |
| `bool` | 1 | Exactly 0 or 1 |
| `byte` | 1 | Between 0 and 255 |

Use distinct packet IDs in the range 1 through 255. A packet has 1 to 128 fields. Give a changed layout a new ID. The format does not include field names, a schema registry, authentication or retransmission.

## Send a batch of player positions to a worker

[Move the player](https://veyra-lang.github.io/veyra/network/positions/) on a small map. Set X to −20 cm and Z to 513 cm. Use 165 for the eight input flags. The result is `EC FF 01 02 A5`. The two coordinates use two bytes each with the low byte first. The flags fit in one byte.

The [Veyra encoder](https://github.com/veyra-lang/labs/blob/main/examples/positions/snapshot.vey) accepts up to 4,096 rows. Its host stores each coordinate as a 32-bit integer and checks the signed 16-bit range before sending. The worker refuses to publish a packet if a row is invalid. The host keeps the full 64-bit revision alongside the packet.

| Who produces the positions? | How to pass a frame |
| --- | --- |
| The worker that runs the encoder | Fill the module's current `x`, `z` and `flags` views. Read only the returned prefix of `payload`. Reacquire views after storage can move. |
| A different worker owns shared data | Reserve a slot, write a complete frame and commit it. The encoder reads one generation. Release the slot when the reader has finished. |
| A browser without shared memory | Transfer a dedicated `ArrayBuffer` and use the new view returned with the reply. The sender's previous view is detached. |
| A native game server | Use one checked state per worker and fill its columns through `vy_buffer`. See the [complete C host](https://github.com/veyra-lang/labs/blob/main/examples/positions/host.c). |

A JavaScript `SharedArrayBuffer` cannot replace this module’s private linear memory. The shared and transferred variants copy nine bytes into Veyra and five back per player. For 4,096 positions that is 57,344 bytes crossing the module boundary. If the producer can write directly into the Veyra instance, both copies can be avoided.

[Run the example](https://github.com/veyra-lang/labs/tree/main/examples/positions) to compare the two worker paths. When all slots are occupied, `reserve` returns `null`. For movement, keep the newest position for the next available frame. A purchase or saved game needs a separate delivery policy.

> Pack positions for 256 players in one worker. Drop a frame when the queue is full. Verify the last byte, then deliver an older reply and show that the displayed revision does not go backwards.

## Browser echo

Install `@veyra-lang/net` alongside the compiler. This example creates two actual RTC peers inside one tab. It never needs a signaling service. The browser may still block host-only candidate negotiation.

```js
import { load, packetCodec } from '@veyra-lang/veyra'
import { peers, channel } from '@veyra-lang/net'

const vm = load('packet Pulse[37] { seq:int, value:real }')
const codec = packetCodec(vm, 'Pulse')
const pair = await peers({ ordered: true, timeout: 5000 })
try {
  const echo = channel(pair.rx, codec, { receive: p => echo.send(p) })
  const answer = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Timeout')), 3000)
    const tx = channel(pair.tx, codec, {
      receive(p) {
        clearTimeout(timer)
        resolve(p)
      },
    })
    if (!tx.send({ seq: 1, value: 0.75 })) {
      clearTimeout(timer)
      reject(Error('Channel is busy'))
    }
  })
  console.log(await answer)
} finally {
  pair.close()
}
```

With `ordered: false` the helper requests [unordered delivery](https://developer.mozilla.org/en-US/docs/Web/API/RTCDataChannel/ordered) and [zero retransmissions](https://developer.mozilla.org/en-US/docs/Web/API/RTCDataChannel/maxRetransmits) on an RTC data channel. An in-tab [MessageChannel](https://developer.mozilla.org/en-US/docs/Web/API/MessageChannel) connects two local ports. Its success tells you only that the tab can exchange messages. A general web page cannot expose arbitrary TCP or UDP sockets. [Direct Sockets](https://developer.chrome.com/docs/iwa/direct-sockets) requires a different browser deployment model.

## Read a late echo

Open [Wire room](https://veyra-lang.github.io/veyra/d/link/) and choose **Echo timeline**. Before the first connection it opens a local simulation. **In order** shows twelve accepted echoes. **Reorder** delays echoes 3 and 7. Use **Rewind** and **Step** to follow the responses in their arrival order. The fourth reply carries sequence 4. When sequence 3 arrives later it can contribute a latency measurement, but it would move the displayed signal backwards. The receiver counts it as stale.

**Current session** reads a window of up to 256 sent pulses. Pending rows have no reply in the recording. The transport might still deliver those echoes. **JSON ↓** saves that window, with times relative to the first send. Opening a file replays its order in a separate WebAssembly instance. The label records whether the data came from WebRTC, local ports or the simulation. An imported file is a user-supplied record, and cannot establish that a connection succeeded on this browser.

To try actual transport, close the timeline, choose WebRTC and press **Connect**. If the handshake fails the application selects MessageChannel and waits for another click. A successful local-port test does not establish a WebRTC connection. **Test HTTP** reads a separate 16-byte file containing sequence 41. The simulated delay slider adds a wait before the echo is sent back, so set it to zero for a transport measurement.

## Bound the queues

`channel(transport, codec, options)` works with a binary WebSocket or RTC data channel. It returns `false` from `send` when the transport is closed or the buffered amount would exceed `maxBuffered`. Decide whether to retry a reliable command or discard an obsolete position. The binding does not grow an invisible retry queue.

`Latest.accept(seq)` treats forward distances smaller than half the 32-bit sequence space as newer. Duplicate and stale samples return false. A gap counts skipped sequence numbers, not proven network loss. A delayed packet can arrive later.

`FrameReader` assembles fixed-length records across TCP chunk boundaries. It retains one partial record. Call `finish()` on end of stream to detect truncation. `fetchPacket` reads a single known-size HTTP response, rejects redirects and omits credentials. It does not validate business rules such as player ownership, allowed coordinates or rate limits.

## Predict a move and reconcile a correction

Steer the kite in [The missing reply](https://veyra-lang.github.io/veyra/network/). A second local instance acts as the authority. Send a gust to that instance alone. The kite splits into a prediction and a true position. When the delayed state arrives, the client restores that state and replays only the inputs the server has yet to confirm. The delay and reordering in this exercise are simulated.

At zero reply delay, with **Reorder** off and replies flowing, even a gust is corrected in the same tick. The two positions never visibly split. Increase the delay to see the prediction continue along its old course.

### Recover one missing command

Open the [lost-input example](https://veyra-lang.github.io/veyra/network/?loss=1). It starts paused at tick 9. There are 60 ticks per simulated second, and the first input has sequence 0.

| Tick | What happens |
| --- | --- |
| 5 | The client predicts input 4 and its 18-byte packet is lost. |
| 9 | The server has received inputs 5 through 8. They wait for input 4. The client can still steer. |
| 9, after **Resend now** | The client finds the missing sequence in its pending queue and sends the same bytes again. The server applies 4 through 8 in order. |
| 24, after **+15 ticks** | An earlier cumulative confirmation has already covered input 4. Its own delayed reply is stale, and both current positions agree. |

Select a row in the timing diagram to see its packet. **Save run** includes up to 3,600 actions from the beginning of a flight and the 128 most recent command records at that point. **Open run** executes the saved steering inputs and settings in fresh client and server instances. **Verify replay** compares the final vectors, counters and packet history. Drag **Rewind** and press **Step** to start a new branch. Recordings use a deterministic local clock. The verification checks consistency, and provides no evidence about the origin of a file.

The automatic retry waits twelve ticks after the loss. Turn it off and withhold the missing input for 90 ticks. Later commands cannot advance the server past the first missing sequence. The bounded client queue fills and refuses further pushes. Releasing delayed replies alone cannot recover that missing command.

The simulation knows which sequence went missing because it controls both endpoints. A deployed protocol also needs loss detection, retry limits and a trusted way to acknowledge progress. To retransmit an identified pending sequence, compute its offset relative to the last cumulative acknowledgement.

```js
function resend(q, missingSequence, send) {
  const offset = (missingSequence - q.confirmed - 1) >>> 0
  if (offset >= q.pending) return false
  return send(q.pendingAt(offset))
}
```

This copies the original encoding. Calling `push` again would create a different sequence and predict the action a second time. [Inspect the transport simulation](https://github.com/veyra-lang/labs/blob/main/web/network/link.mjs).

### A minimal one-dimensional client

Save this program as `motion.vey`.

```veyra
packet Input[1] { seq: int, delta: int }
packet State[2] { seq: int, value: int }

state position = 0

pub fn step(delta: int) {
    assert delta >= -10 && delta <= 10
    position += delta
}

pub fn anchor(value: int) {
    position = value
}
```

```js
import { readFileSync } from 'node:fs'
import { load, instantiate, packetCodec } from '@veyra-lang/veyra'
import { prediction } from '@veyra-lang/net'

const client = load(readFileSync('motion.vey', 'utf8'))
const server = instantiate(client.module)
const q = prediction(client, {
  input: 'Input',
  snapshot: 'State',
  capacity: 24,
  maxBytes: 1024,
})

const first = q.push({ delta: 2 })
q.push({ delta: 5 })
console.log(client.exports.position.value) // 7

const command = packetCodec(server, 'Input').unpack(first)
server.call('step', command.delta)
server.call('anchor', 1) // The server stopped the move at a wall.
const reply = packetCodec(server, 'State').pack({
  seq: command.seq,
  value: server.exports.position.value,
})
const result = q.receive(reply)
console.log(result.replayed, client.exports.position.value) // 1, 6
```

The input order is cumulative. A snapshot with sequence 10 means the server has processed every input through 10. Include all state that affects the next tick in the snapshot. The library checks the packet fields against the argument names and types of the public `step` and `anchor` functions. Pass `step`, `apply` and `sequence` in the options to change those names. Each packet needs an integer sequence. Byte fields map to integer parameters.

| Operation | Behaviour |
| --- | --- |
| `push(fields)` | Assign the next sequence, store a private copy and predict with the decoded packet. Return bytes to send or null when the history is full. |
| `pendingAt(i)` | Copy one pending packet for retransmission. Zero means the oldest. |
| `receive(bytes)` | Apply an in-window snapshot or report `stale` or `future`. Sequence comparisons include signed wraparound. |
| `resync(bytes)` | Explicitly trust a new baseline, discard all pending input and resume at its successor. |
| `pending`, `next`, `confirmed` | Pending count, next sequence and last accepted sequence. |
| `bytes` | Reserved packet history plus one reusable state checkpoint. Excludes the VM itself and JavaScript overhead. |

If validation, application or replay throws, the helper restores the original application state and queue. A spent execution budget remains spent. Side effects in the host are outside the checkpoint. Keep the simulation small and deterministic. Keep decorative buffers elsewhere.

Snapshots need a trusted source. The helper does not establish identity, validate game rules or recover a missing input on its own. Implement server-side rules and use an ordered channel or an explicit retransmission policy. Never use `resync` as an automatic response to an arbitrary future packet. Sequence numbers are scoped to one session. Before reusing a sequence range, close the old transport and its listener, drain queued messages, or verify a session identifier in an outer envelope. A delayed packet from an earlier session could otherwise acknowledge a new command. [Read the full simulation](https://github.com/veyra-lang/labs/blob/main/examples/prediction.vey).

## Reproduce the transport tests

```sh
npm install @veyra-lang/net
npx veyra-net --json > local.json
```

The command sends 36 records through each of TCP, UDP, HTTP and WebSocket on 127.0.0.1, comparing the decoded reply with every request. Load the output in [Wire room](https://veyra-lang.github.io/veyra/d/link/). The Node transports use [net](https://nodejs.org/api/net.html) and [dgram](https://nodejs.org/api/dgram.html). Browser HTTP uses a static sample from the same site.

In a source checkout, the optional browser smoke test uses a local [Pion TURN](https://pkg.go.dev/github.com/pion/turn/v4) relay restricted to loopback. It generates an ephemeral credential in the driver and shuts down with the test. The public website runs no TURN service.

```sh
mkdir -p .tmp
(cd tools/rtc && go build -o ../../.tmp/loopback-turn .)
node tools/rtc-test.mjs
node tools/rtc-test.mjs --webkit
```

The recorded machine passed the relay test in Chromium and WebKit. Firefox did not connect in this setup. Direct host-only negotiation also timed out in the test browsers. These are local compatibility results. No public latency or reliability claim follows from them.
