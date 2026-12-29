# Remote calls and meetings

[Signal Lab](https://veyra-lang.github.io/veyra/rpc/) and [Veyra Rooms](https://veyra-lang.github.io/veyra/meet/) are self-contained pages. Open them from the website or serve them from your own machine. Both ship with precompiled WebAssembly and embedded fonts.

## Make a call without a camera

1. Open Veyra Rooms, enter a display name and choose **Start meeting**. The first tab starts a dedicated worker with the Veyra room program.
2. Select **Invite**, then **Open a tab**. Use another display name in the new tab. Pick a different landscape with the arrow buttons and choose **Request to join**.
3. Return to the first tab. In **People**, approve the guest with the check mark. Until approval, the guest sees neither the roster nor room messages.
4. Choose **Postcard** in either tab. The browser sends the animated canvas through an actual WebRTC video track. The drawing requires no camera permission. Open **Chat** or raise a hand to test the other participant’s view.
5. The host can lock new requests, deny a request, revoke microphone access, restore that permission or remove someone. Restoring permission leaves the microphone off. **Leave** exits one guest. The host confirms **End for all** to close the room.

If the media connection fails, use **Retry**. In the tab and server modes, the roster and chat continue over the control connection. The test postcard also needs a working media connection to reach another participant.

### Choose an invitation

| Method | Where the room program runs | How a guest joins |
| --- | --- | --- |
| Browser tab | WebAssembly inside the host’s dedicated worker | A link in the same browser profile and storage partition |
| Direct invitation | The same worker | Exchange a private link and reply over a separate channel |
| Server | One WebAssembly instance per room in the Node.js process | A link on the operator’s HTTPS site, or on loopback on the same device |

A tab link uses [BroadcastChannel](https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API). It cannot span profiles or devices. Treat the whole origin as trusted. A same-origin script with access to the channel names may observe local traffic.

For a **direct invitation**, the host chooses **Invite → Create invitation** and privately shares the generated link. The guest opens it, enters a display name, chooses **Prepare reply** and privately returns the code. The host pastes the reply and selects **Connect**, then approves the guest in **People**. The invitation is single-use, expires after three minutes and requires the host to keep its dialog open. The exchange carries connection information. Do not publish it. The direct link uses an ordered RTCDataChannel for room messages. A broken direct link needs a fresh exchange.

For a **server invitation**, use the server mode on a page served by the CLI below. The host sends one link and approves each guest. The Node process carries membership, chat and WebRTC negotiation. Media still travels directly between peers. An HTTPS server alone does not solve all peer connectivity problems.

### Media and recovery

The browser opens the selected device only after a participant presses a control. The [microphone and camera](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) require browser permission and a secure context. [Screen capture](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia) requires a user gesture and a new choice each time. The screen track is video only. Use **Play meeting audio** if browser playback policy blocks an incoming track.

A pair of admitted participants can maintain one media connection with separate microphone, camera and screen tracks. The page uses [replaceTrack](https://developer.mozilla.org/en-US/docs/Web/API/RTCRtpSender/replaceTrack) when a source changes. The room grants one presentation at a time. A six-person mesh can involve fifteen pairwise connections. It is intended for small calls and needs sufficient upload capacity.

The shipped pages configure no public STUN or TURN service. Direct connections may fail across networks or even within one browser. An operator can supply its own ICE configuration in `web/relay/meet/rtc.mjs` and rebuild. Keep long-lived credentials out of page bundles. The test-only loopback TURN fixture described below is separate.

A disconnected participant keeps a seat for 30 seconds after the authority detects the disconnect. A silent connection expires after 45 seconds. The client tries to restore its control connection and keeps capture off during recovery. On browser reload, use **Return to meeting**. A short-lived seat ticket is associated with that tab’s history entry, separate from the shared URL. A server keeps its roster while the host reconnects. A restarted browser worker starts with a fresh access list. Other tabs must request admission again. Reloading or restarting a server erases its in-memory rooms.

Display names are self-selected. Access controls apply to this application’s room messages and cooperative clients. They do not authenticate a person, prevent local recording or control an independently established media connection. Chat is visible to the authority and to admitted recipients. The page retains at most 100 messages in memory and clears them on exit. Use a trusted origin, an authenticated gateway and your own operating controls before considering sensitive conversations.

## Run a separate local server

Use Node.js 22.18 or newer. In your project folder install `@veyra-lang/relay`, then run its command in that same folder. The package includes the compiled kernels and both pages. Installation also needs its only runtime dependency, `ws`.

```sh
npm install @veyra-lang/relay
npx --offline veyra-relay serve --port 4178
```

The `--offline` option on `npx` prevents fetching a command from the registry.

If you are developing the relay from a source checkout with the project dependencies installed, these commands run the development version from the repository root.

```sh
node web/relay/build.mjs
node packages/relay/cli.mjs serve --port 4178
```

Open `http://127.0.0.1:4178/meet/` for meetings and `http://127.0.0.1:4178/rpc/` for signal processing. Use the exact printed origin. The server checks the HTTP host and WebSocket origin. A local address on a second device refers to that second device. Stop the process with Ctrl+C. Port zero requests a free port.

The CLI binds to 127.0.0.1 by default. To expose this preview to a trusted group on different devices, put an authenticated HTTPS reverse proxy in front of it. Pick an origin you control. Forward HTTP and WebSocket upgrades, preserve the original Host and Origin headers, and protect all routes including WebSockets. The backend accepts one exact HTTPS origin without a trailing slash. The example uses a reserved placeholder domain.

```sh
npx --offline veyra-relay serve --port 4178 --origin https://meet.example.org
```

A minimal [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy) route behind your access gateway looks like this.

```text
meet.example.org {
    reverse_proxy 127.0.0.1:4178
}
```

Open `https://meet.example.org/meet/` on the configured site. Choose **On the server** and create a meeting. A guest can open the shared link on another device. Set up DNS, TLS and authentication separately. The preview has no user accounts or durable database.

### Docker

Place this Dockerfile in an empty directory. Building the image resolves the `ws` dependency with npm.

```dockerfile
FROM node:24-alpine
WORKDIR /app

RUN npm install --ignore-scripts --omit=dev --no-fund --no-audit @veyra-lang/relay@0.2.1
USER node
ENTRYPOINT ["./node_modules/.bin/veyra-relay", "serve", "--container", "--port", "4178"]
```

```sh
docker build -t veyra-relay .
docker run --rm --publish 127.0.0.1:4178:4178 veyra-relay
```

The `--container` switch listens on all interfaces *inside* the container. Keep the host-side [published port](https://docs.docker.com/engine/network/port-publishing/) on loopback and use a current Docker release. With an HTTPS proxy, append `--origin https://meet.example.org` after the image name. Use the same URLs as in the direct Node.js setup.

### Embed the server

```js
import { startServer } from '@veyra-lang/relay/server'

const server = await startServer({ port: 0, roomLimit: 8, clientLimit: 32 })
console.log(server.origin + '/meet/')
process.once('SIGINT', () => void server.close())
```

The defaults allow 32 rooms and 128 simultaneous WebSocket clients across both applications. Meeting signaling rejects messages above 64 KiB and limits each connection to 80 messages and 1 MiB per one-second window. A separate 256 KiB output limit drops a stalled signaling connection. The server serves only the two built-in pages and their WebSocket endpoints.

## Use the RPC library

The RPC layer carries request/reply calls over a reliable ordered WebSocket, RTCDataChannel or MessagePort. Give each direction its own client/server pair if both sides must initiate requests. Use one fresh pair per transport session.

```js
import { createClient, serve } from '@veyra-lang/relay'

const { port1, port2 } = new MessageChannel()
const server = serve(port1)
const client = createClient(port2)
try {
  const reply = await client.call(1, Uint8Array.of(10, 20, 30, 40), {
    count: 2,
    timeout: 1000,
    retries: 1,
    retryAfter: 80,
  })
  const rows = new DataView(
    reply.data.buffer,
    reply.data.byteOffset,
    reply.data.length,
  )
  console.log(rows.getInt32(0, true), rows.getInt32(4, true)) // 30 70
} finally {
  client.close()
  server.close()
  port1.close()
  port2.close()
}
```

Each call carries one or more equal-width records. The library infers the input width from the data length and count. The default service runs three independent copies of [signals.vey](https://github.com/veyra-lang/labs/blob/main/packages/relay/kernels/signals.vey) as needed. Service 1 sums unsigned byte samples. Service 2 returns the range from minimum to maximum. Service 3 counts rising crossings through 128. Each result is one little-endian 32-bit integer per record.

A custom handler receives the complete batch and returns bytes synchronously or in a promise. Keep the result count unchanged. Use the handler’s abort signal to stop work that outlives a request. For example, replace the server declaration above with this handler for service 7.

```js
import { RelayError, serve } from '@veyra-lang/relay'

const server = serve(
  port1,
  ({ service, data, signal }) => {
    if (service !== 7) throw new RelayError('unavailable')
    signal.throwIfAborted()
    return data.map(value => Math.min(255, value + 1))
  },
  { maxInFlight: 16, replayLimit: 64 },
)
```

On the client, call `client.call(7, bytes, {count, signal})`. Aborting the signal rejects the pending call and attempts to send a cancellation. A synchronous handler that has already started can finish before cancellation arrives. Cancellation cannot undo committed side effects. An unresolved asynchronous handler occupies its server slot until it settles, including after cancellation.

| Setting | Default | Scope |
| --- | --- | --- |
| `maxInFlight` | 32 | Per endpoint, 1–256 calls |
| `maxBuffered` | 262,144 | Per transport write queue in bytes, checked before each send |
| `replayLimit` | 128 | Completed calls kept by one server binding |
| `replayBytes` | 2,097,152 | Combined cached request and response frame bytes |
| `timeout` | 5,000 | Local milliseconds per call, 1–120,000 |
| `includeQueueTime` | false | Enable on both ends of a local MessagePort to include waiting in the port queue |
| `retries` | 0 | At most three retries on the same connection |
| `retryAfter` | 100 | Milliseconds to the first retry, then twice the interval |

The client refuses excess work with `RelayError('busy')` instead of growing an application queue. The transport’s [buffered amount](https://developer.mozilla.org/en-US/docs/Web/API/RTCDataChannel/bufferedAmount) limits WebSocket and RTC writes. A MessagePort exposes no equivalent byte count. Its cooperative sender uses the outstanding-call window. Closing a binding removes its listeners. The application owns the underlying transport.

Retries resend the identical request with the same sequence. While the handler runs, duplicates do not dispatch it again. A cached reply can be replayed. A changed request using the same sequence or a replay after eviction receives a duplicate error. Sequences only increase within a session. Open a new connection before exhausting 2,147,483,647 sequence numbers. No replay state survives reconnects or process restarts. A business operation that must survive those events needs its own durable idempotency key.

### Timeouts and side effects

By default, the caller stops waiting after its local timeout. The server starts its own timer on arrival. If a port holds five requests while a worker is starting, all five handlers may run even after the caller has given up. A cancellation queued behind a call cannot retract a completed write. The in-flight limit counts pending client promises. It cannot count messages waiting inside the port.

For a pair of local workers, include the time spent waiting for the worker. Use the same option on both bindings.

```js
import { createClient, serve } from '@veyra-lang/relay'

const { port1, port2 } = new MessageChannel()
const options = { includeQueueTime: true, maxInFlight: 1 }
const client = createClient(port1, options)
const server = serve(
  port2,
  ({ data, signal, deadline }) => {
    if (signal.aborted || performance.now() >= deadline) {
      throw new Error('No time left')
    }
    return data
  },
  options,
)
try {
  const reply = await client.call(1, Uint8Array.of(7), { timeout: 500 })
  console.log(reply.data[0]) // 7
} finally {
  client.close()
  server.close()
  port1.close()
  port2.close()
}
```

With this option the port sends a structured clone `{startedAt, frame}` for calls. The inner VY1 bytes stay the same. The sender records `performance.timeOrigin + performance.now()` once before encoding. The receiver translates it to its own monotonic clock and caps the remaining budget at the original timeout. A queued call whose time has run out never enters the handler. Retries reuse the original timestamp. Both ends must opt in. A mismatched receiver counts the call as invalid. Replies and cancellation still use bare frames.

This requires a shared clock on one device. Use the default mode for WebSockets and RTCDataChannels. A network deadline belongs in the application contract when the endpoints have separate clocks. Check `signal.aborted` and the local `deadline` again after each wait and immediately before committing a change. Use a storage deadline and a durable idempotency key for writes. A blocked event loop, a suspended device or an external database can outlive a timeout.

### Handler completion and delivery

A handler can finish successfully even if the answer never reaches the caller. An oversized result that cannot fit the permanent `maxBuffered` ceiling becomes a compact `unavailable` failure when that fits. The reply cache preserves this outcome for the same sequence. A server-side `busy` rejection at admission happens before the handler runs. An `unavailable` failure or a timeout leaves the outcome of a write uncertain. Check the original operation key before attempting another write.

| Counter | What it counts |
| --- | --- |
| `server.stats.completed` | Successful handler results that passed encoding |
| `server.stats.expiredBeforeDispatch` | Local calls refused because the queue exhausted their budget |
| `server.stats.repliesLimited` | Successful results larger than the fixed output ceiling |
| `server.stats.repliesDropped` | Reply sends refused by the transport or its current write limit |
| `server.stats.sent` | Frames accepted by the local send API, including cached replies and failures |
| `client.stats.completed` | Calls whose valid results reached the client in time |
| `client.stats.late` | Frames received after the call left the pending map |

For example, 100 bytes of binary result plus the 24-byte header exceed a 90-byte limit. The handler completes, the server records one limited result, and the 24-byte failure still fits. If even a failure is too large, the dropped counter increases and the client eventually times out. Temporary socket pressure keeps the original response available for a same-sequence retry within the replay window.

## Wire layout

A VY1 header with packet number 73 occupies 24 bytes. An ordered transport message carries precisely one header followed by its records. See [relay.vey](https://github.com/veyra-lang/labs/blob/main/packages/relay/kernels/relay.vey) for framing, length checks and retry timing.

| Field | Bytes | Meaning |
| --- | --- | --- |
| VY1 prefix | 6 | Signature, format version, packet ID, header length |
| Operation | 1 | Call 1, result 2, failure 3, cancel 4 |
| Service | 1 | Application method number, 1–255 |
| Sequence | 4 | Positive increasing signed integer per connection |
| Budget | 4 | Call timeout in milliseconds, error code for a failure, zero otherwise |
| Count | 4 | Number of rows, 1–1,024 |
| Width | 4 | Bytes in one row |

All multibyte values use little-endian order. A failure or cancellation has zero count and width. A frame accepts at most 32 KiB of data. A result has the original count. Its width may change. Error values in increasing order from 1 through 8 are `busy`, `timeout`, `cancelled`, `unavailable`, `handler`, `duplicate`, `invalid` and `closed`.

With `{format: 'json'}` on both endpoints, the same fields travel as a JSON object with a version field and a Base64 data string. This is one explicit JSON representation of binary records. Results need not generalize to other JSON schemas. Neither encoding authenticates the peer.

## What runs in Veyra

The compiler emits plain WebAssembly. `web/relay/kernels.mjs` compiles the three modules, runs their embedded tests and writes compact reusable JavaScript loaders. The transport host handles browser permissions, WebSockets, timers and media. Veyra determines frame validity, retry times, deadline comparisons, write capacity, signal calculations and room access.

[room.vey](https://github.com/veyra-lang/labs/blob/main/packages/relay/kernels/room.vey) owns sixteen slots, up to six seats and ten waiting requests. Admission, removal, locking, presentation ownership, media permissions, chat rate, signaling targets, liveness and grace windows are evaluated by that instance. A host slot is fixed at creation. The JavaScript adapter binds transport identities to slots and retains display names and seat tickets.

The package exports `createRoom({send, now})` for direct use. Call `room.host(peer, name)` once from a trusted path, `room.join(peer, name)` for a new guest and `room.receive(peer, message)` for subsequent commands. Always obtain `peer` from the transport. Call `room.disconnect(peer)` on loss, `room.resume(newPeer, ticket)` for a returning participant, `room.tick()` periodically and `room.close()` on shutdown. The send callback receives a peer and a typed event. Treat the welcome ticket as private.

## Repeat the measurements

Run these commands in the same project folder where you [installed the relay](#run-a-separate-local-server).

```sh
npx --offline veyra-relay-test --quick
npx --offline veyra-relay-test --json > local-relay.json
```

The tester has no target URL option. It creates three Node worker threads and three temporary WebSocket servers bound to 127.0.0.1. Each client uses a persistent connection during one trial with at most eight outstanding calls. Compression is off. Both formats use the same services, input generator, validation and transport. Five trials per profile alternate the format order. The short smoke run uses one trial.

The timer starts just before encoding a request and stops after decoding its reply. The whole-run throughput includes checking every returned value against an independent JavaScript implementation. Connection setup, warm-up, sample generation and percentile sorting are outside the timing window. The report uses nearest-rank percentiles per batch and the median for each metric across trials. Bytes include application requests and replies, excluding WebSocket framing and network overhead.

The [recorded report](https://github.com/veyra-lang/labs/blob/main/results/relay.json) covers four profiles. The 64 × 32-byte case sends 2,048 input bytes per call. In that case the binary format measured about 78,705 calls per second, or 5.04 million checked records per second. Its median trial p95 and p99 were 564 and 836 microseconds per call. The JSON representation measured about 62,079 calls per second. These are local results on one computer. Single-record calls, larger records, real networks and different hosts have different costs. The page labels recorded references separately from live results. Browser timer resolution can round short intervals to zero.

To rebuild and test in a source checkout, use the commands below.

```sh
node web/relay/build.mjs
node --test tests/relay.test.mjs
node bench/relay/run.mjs
node tools/relay-test.mjs --no-rtc
node tools/meeting-test.mjs --no-rtc
node tools/meeting-test.mjs --only=restore --no-rtc
```

The browser tests use Playwright Core with installed browser binaries. For real WebRTC tests, build the [loopback-only Pion fixture](https://github.com/veyra-lang/labs/blob/main/tools/rtc/main.go). The fixture receives a test credential for one run and only accepts loopback destinations.

```sh
mkdir -p .tmp
(cd tools/rtc && go build -o ../../.tmp/loopback-turn .)
node tools/relay-test.mjs
node tools/relay-test.mjs --webkit
node tools/meeting-test.mjs
node tools/meeting-test.mjs --webkit
```

The recorded Chromium and WebKit runs used synthetic canvas cameras, a silent audio source and a generated display track. They exercised local admission, direct exchange between isolated browser contexts, three participants over WebSocket signaling, host return, mute enforcement, screen presentation and cleanup. No physical camera, microphone, mobile device or public relay was tested. The Docker and public HTTPS recipes describe deployment steps and were not part of those browser runs.
