# @veyra-lang/relay

A bounded request/reply protocol over an ordered WebSocket, RTCDataChannel or MessagePort. Veyra compiles the header, retry schedule, signal processors and meeting access rules to WebAssembly. A Node.js host can also serve both interactive pages and coordinate meetings without a third-party service.

Use Node.js 22.18 or newer. Check the [registry status](https://veyra-lang.github.io/veyra/install/) before installing a preview. Once the package is published, run these commands from your project folder.

```sh
npm install @veyra-lang/relay
npx --offline veyra-relay serve
```

Open the printed meeting or RPC address. Stop the server with Ctrl+C. Both command-line tools come with the installed package. To try the protocol without a server, save the following as `demo.mjs` next to your `package.json` and run `node demo.mjs`.

```js
import { createClient, serve } from '@veyra-lang/relay'

const { port1, port2 } = new MessageChannel()
const server = serve(port1)
const client = createClient(port2)
try {
  const { data } = await client.call(1, Uint8Array.of(10, 20, 30, 40), {
    count: 2,
  })
  const result = new DataView(data.buffer, data.byteOffset, data.length)
  console.log(result.getInt32(0, true), result.getInt32(4, true)) // 30 70
} finally {
  client.close()
  server.close()
  port1.close()
  port2.close()
}
```

In the same project folder, run `npx --offline veyra-relay-test --quick` to compare binary records and JSON on three temporary local WebSocket servers. The tester never accepts a remote target.

A timeout stops the caller waiting. A write may still finish. For a local MessageChannel, pass `{ includeQueueTime: true }` to both `createClient` and `serve` to skip expired calls before dispatch. Check the handler's `deadline` against `performance.now()` before writing. Use durable request keys when a repeated write would matter. `server.stats.completed` counts valid handler results. The separate `repliesLimited` and `repliesDropped` counters distinguish oversized results and failed sends.

The package is a preview. Its meeting rooms are transient. Access requires a host decision and guests use display names. Bring your own authenticated deployment for private meetings. See the [complete manual](https://github.com/veyra-lang/labs/blob/main/manual/relay.md) for wire layout, bounds, local deployment, reproduction and caveats.
