# Send a batch of player positions to a worker

A player moves 20 centimetres left and 513 centimetres forward from a chunk origin. The game stores the two positions as signed 32-bit integers. The network packet needs only five bytes, including one byte of input flags.

| X | Z | Flags | Wire bytes |
| ---: | ---: | ---: | --- |
| −20 | 513 | 165 | `EC FF 01 02 A5` |
| 32,767 | −32,768 | 7 | `FF 7F 00 80 07` |

## Run it

[Try the packet inspector](https://veyra-lang.github.io/veyra/network/positions/) or use Node.js in a Labs checkout. Run `npm ci` at the root and these commands from this folder.

```sh
node build.mjs
node demo.mjs
```

The first command compiles [snapshot.vey](snapshot.vey) with the matching Veyra compiler and keeps its metadata. The second runs two workers and prints the unsigned revision and five bytes.

For a browser, run `node serve.mjs` and open [the local example](http://127.0.0.1:8080/). The [server](serve.mjs) sets the [cross-origin isolation headers](https://developer.mozilla.org/en-US/docs/Web/API/Window/crossOriginIsolated) for shared slots. Open [the same page without isolation](http://127.0.0.1:8080/?plain=1) to try ownership transfer. Stop the server with Ctrl+C.

## The encoding rule

The [complete Veyra function](snapshot.vey) checks the batch length and the range of each coordinate. It writes the low byte first. It returns the number of valid output bytes, or −1 on rejection. A rejected packet never reaches the consumer.

```veyra
        let j = i * 5
        payload[j] = a
        payload[j + 1] = a >>> 8
        payload[j + 2] = b
        payload[j + 3] = b >>> 8
        payload[j + 4] = flags[i]
```

## The host

Each slot holds one snapshot. Reserve it before writing. A successful commit hands it to the worker. Once the reply arrives, consume the bytes and release the slot. This is the [complete host](demo.mjs).

```js
import { readFile } from 'node:fs/promises'
import { openPool, slots } from './pool.mjs'

const bytes = await readFile(new URL('./snapshot.wasm', import.meta.url))
const pool = await openPool(await WebAssembly.compile(bytes), { frames: slots(2), workers: 2 })
try {
  const write = pool.reserve(1, 9007199254740993n)
  if (!write) throw Error('Both snapshots are busy')
  const { x, z, flags } = write.input
  x[0] = -20
  z[0] = 513
  flags[0] = 165
  const result = await write.commit()
  try {
    console.log(result.revision, [...result.bytes]) // 9007199254740993n [236, 255, 1, 2, 165]
  } finally {
    result.release()
  }
} finally {
  await pool.close()
}
```

The revision remains a 64-bit integer in the host. A separate generation identifies each use of a slot. If two workers finish out of order, use the revision to decide whether to display or discard the reply. Release the slot either way.

When all slots are occupied, `reserve` returns `null`. For visual snapshots the producer can skip that frame. A write that must reach a server needs its own delivery policy.

## Use existing shared columns

Pass `openPool(module, { frames, workers: 2 })` an array of at least two frame objects. Every frame has the following four views. They may occupy any disjoint, aligned positions in **one fixed SharedArrayBuffer**. The [layout helper](layout.mjs) checks the spans before creating workers.

| Member | Storage | Elements |
| --- | --- | ---: |
| `x` | `Int32Array` | 4,096 |
| `z` | `Int32Array` | 4,096 |
| `flags` | `Uint8Array` | 4,096 |
| `payload` | `Uint8Array` | 20,480 |

Fill every active input before committing. Validate the original values before writing typed arrays. JavaScript may already have narrowed an oversized value by the time Veyra reads it.

Use one coordinator for the backing store. Stop touching the input views as soon as you commit. Output views expire at release. To retain bytes for a later send, hold the lease until the send no longer needs it or copy `result.bytes.slice()` before releasing. Atomic ownership protects cooperating participants. It cannot revoke a typed array someone has already retained.

The worker still copies nine bytes into Veyra and five bytes back for each valid player. The [C host](host.c) shows the native alternative when the producer can write directly into the state owned by Veyra.
