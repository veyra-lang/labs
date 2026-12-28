# Rollback multiplayer

[Play Lantern Circuit](https://veyra-lang.github.io/veyra/studio/rollback.html#en). Four paper moths can share a race around a lantern. The game has two controls and a twenty-second clock. The interesting question is what happens when you think you caught a spark and a friend's earlier move arrives late.

## Try it in twenty seconds

1. Choose **See a late move**. Select **Prediction**. Player 1 appears to have a spark on tick 24.
2. Select **After replay**. Player 2 switched lanes and dashed on tick 8. The game learns that on tick 24. It restores the state just before tick 8 and runs ticks 8 through 24 again. The spark changed hands on tick 16.
3. Enable **Try your own dash**. Dash on tick 14 to keep the spark. Move the slider to tick 20 and compare the result. **Save test recording** keeps the inputs for the selected experiment.
4. Close the example and choose **Race for 20 s**. Use **Switch lane** or Space to change orbit. Use **Dash** or Shift to overtake a moth on the same orbit and take one spark. Release the key between presses. Another dash becomes available in 1.4 seconds.

Collect the most sparks to win. Your number is highlighted on the scoreboard and a light ring marks your moth. The practice opponents run their own copies of the game. Practice opens no connections.

Try a delay of 250 milliseconds. At 60 ticks per second this delays the opponents' commands by 15 ticks. A faint moth marks an old prediction. **Pause** and open the late move example again. Choose **See a correction from your race** to inspect a real move before and after the correction. The example uses its own game clocks, so inspecting it leaves your race intact.

At 1,000 milliseconds, the connection is slower than the game's 36-tick prediction window. The clock stops at the limit until enough commands arrive. Reduce the delay to see the race catch up. The time limit counts simulated play. Waiting for input can increase elapsed wall time.

## Play with friends

### Two to four tabs

Open the same page in each tab. Use tabs in the same browser profile and site. The browser's [Broadcast Channel API](https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API) connects contexts sharing an origin and storage partition.

1. Choose **Multiplayer → Tabs** in one tab. Choose the number of players and **Create tab room**.
2. In each other tab, open **Multiplayer**, enter the seven-character room code and choose **Join room**.
3. On the host, check the numbered seats and press **Start together**. Each tab controls its own moth.

The page needs to stay open. Private windows and ordinary windows can be isolated from one another. A downloaded HTML file can always run practice. Use the same locally served site for tabs if the browser isolates files.

### Nearby devices

Each guest needs a separate invitation. Both devices should use a browser that supports WebRTC data channels and a network that permits peers to reach one another.

1. On the host, choose **Multiplayer → Devices**, set the player count and choose **Host a local game**.
2. Choose **Make invitation** and share the displayed text privately with one guest.
3. On the guest device, choose **Multiplayer → Devices**. Paste the invitation into the invitation field and choose **Prepare answer**. Send the answer back to the host.
4. Paste the answer on the host and choose **Connect player**. Repeat for each remaining guest. Start when every seat is ready.

Invitation text includes temporary local connection details. Exchange it only with trusted players. The game uses [WebRTC data channels](https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/createDataChannel) and configures [no external discovery or relay servers](https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/RTCPeerConnection). It requests neither camera nor microphone access. Setup begins only after an explicit room action.

Guest Wi-Fi isolation, local name resolution, browser privacy restrictions or firewalls can prevent a direct link. A host whose connection attempt times out can make a fresh invitation. The tab option and the local practice race remain available.

### What happens if a player disappears?

The host relays accepted inputs from each guest. Every participant predicts and verifies the race locally. A short gap causes a bounded wait. When a guest disconnects, the host keeps the input history it has confirmed. Bring another guest into that seat and choose **Resume together**. The host starts a fresh packet sequence with a new room identifier. Each remaining player checks its shared history before restarting. Predicted moves beyond the restored step are discarded.

If the host closes, a guest can choose **Continue with practice pilots** to finish from the confirmed history against the computer. There is no automatic host election or cloud save. Save a recording before closing the last working tab.

## Inspect or change a race

- **Files → Save confirmed inputs** downloads a JSON recording through the last tick for which all player inputs are known. A partial recording is valid. Guessed inputs never enter the saved file.
- **Open and verify a recording** checks the rules, command lengths, input checksum, intermediate state checks and the final state. Scrub or step through the verified race. The original game retains its own history.
- **Compare another recording** finds the first different command in another verified race with the same rules and player count. The inspector shows the player numbers, the changed buttons and examples of immediate state changes. A different button can have no effect when a dash is still recharging.
- **Take over from here** starts a practice branch with seat 1 at the selected tick. Keep the original file if you want to compare the two endings.
- **Edit rules** lets you change `lantern.vey`. Try changing `sprint` from 42 to 50. Keep the renderer's fields and the two entry points. A successful edit starts a new practice round. Other players must open the same revision. The network never installs code received from a peer.

Choose **Game for offline play** for one self-contained HTML page. **Editable project** includes that page, `lantern.vey`, the web host, the local engine and compiler, plus a confirmed recording if one exists. Unzip it and run these commands with Node.js 22.18 or newer.

```sh
npm test
npm run preview
```

Open `dist/index.html`. The two commands above need no dependency installation. The preview keeps the renderer from the original `index.html`. A full host rebuild with `npm run build` needs the dependencies listed in the archive. If you intentionally change the rules, keep the old recording separately. Its rules fingerprint will no longer match.

## Build a different game

A game can have a single state value. The engine calls `start` once with the number of players. On each tick it calls `advance` with four bytes expanded to ordinary integers. An absent player contributes zero. Your game chooses the meaning of each byte.

```js
import { Rollback, verifyMatch } from '@veyra-lang/engine/rollback'

const rules = `
state points = 0

fn start(players: int) {
    points = 0
}

fn advance(a: int, b: int, c: int, d: int) {
    points += a + b + c + d
}
`
const first = new Rollback(rules, { players: 2, seat: 0, frames: 10 })
const second = new Rollback(rules, { players: 2, seat: 1, frames: 10 })

let late
for (let tick = 1; tick <= 10; tick++) {
  second.receive(first.step(0).packet, 0)
  late = second.step(tick === 4 ? 1 : 0).packet
}
console.log(first.snapshot().values.points) // 0
const fix = first.receive(late, 1)
console.log(fix.rewind, fix.replayed) // 4, 7
console.log(first.snapshot().values.points) // 1

second.receive(first.heartbeat(), 0)
first.receive(second.heartbeat(), 1)
const take = first.recording()
console.log(verifyMatch(rules, take).values.points) // 1
first.dispose()
second.dispose()
```

The example intentionally retains only the last packet sent by the second seat. Each packet repeats local inputs still missing at any peer. The late packet carries the press on tick 4 and its release on tick 5.

Use `new Rollback(source, { players, seat, room, hz, frames, prediction })`. Seats start at zero. The game and all seats must agree on source, player count, clock rate, match length and prediction limit. Choose a new unsigned 32-bit room identifier for each round.

| Operation | How to use it |
| --- | --- |
| `step(input)` | Call once per fixed tick with an integer from 0 to 255. Send its packet to other seats. Consume a queued button press only when `advanced` is true. |
| `receive(bytes, seat)` | Bind the expected seat to a trusted transport. The result gives the first corrected tick, number of replayed ticks, old and new input, and checksums before and after. |
| `heartbeat()` | Send while waiting, after finishing and while the other side still needs confirmation. It carries acknowledgements and missing inputs without advancing time. |
| `snapshot()` | Read copied scalar values, typed arrays, the displayed tick, the confirmed tick and both state checksums. Rendering can inspect the copies safely. |
| `stats` | Inspect corrections, longest rewind, pending input, acknowledgement progress, bytes and history capacity. |
| `recording(tick)` | Export a copy through any confirmed tick. The default is the latest confirmed tick. |
| `Rollback.resume(source, recording, options)` | Verify and rebuild a confirmed prefix for a new seat and room. Have every peer resume from the same prefix before sending live input. |
| `new MatchReplay(source, recording)` | Verify once and inspect any tick with `seek(tick)`. A replay has its own sparse history. Call `dispose()` when done. |
| `compareMatches(source, a, b)` | Compare two verified takes. The first different command includes an immediate state comparison and up to 32 changed fields or array elements. |

The session reports **running**, **waiting**, **verifying**, **finished**, **fault** or **closed**. A confirmed tick has complete local input. A checked tick also has a matching state checksum from every peer. Completion requires all players to agree at the final tick. A conflicting command, simulation trap or state mismatch stops the affected match. `fault` identifies the kind of error and where it occurred. Keep the recordings from both devices to diagnose it.

## Limits and checks

Use fixed-size simulation state. For predictable movement across browsers, prefer integer physics and seeded random generators. Keep drawing, sounds, file writes and network sends outside `advance` because replay can execute it several times. Read `confirmed` before committing a one-time effect.

The input packet has a 36-byte fixed part and at most one byte per unacknowledged local tick. The game permits 36 predicted ticks, so the largest game packet is 72 bytes. The engine permits at most 120 predicted ticks, 36,000 match ticks and 240 ticks per second. It rejects commands outside the negotiated window and never queues an unbounded resend history.

At four seats the example budgets **48,366 bytes per seat** for input, verification arrays and rollback history. This excludes the running WebAssembly instance, browser, transport, artwork and draw buffers. Local practice runs a separate simulation for each seat. Check `stats.capacityBytes` for your game. Increasing simulated state or the prediction window increases the checkpoint budget.

The 32-bit checksums help locate differences in commands and game state. They provide no authentication or protection against a dishonest player. Use this example for trusted games. It does not provide matchmaking, a public internet relay or an authoritative tournament server.

The repository tests exercise two to four players, reordered packets, prolonged disconnection, replay and fresh-room recovery. The WebRTC browser tests use the isolated loopback relay in `tools/rtc` when local host name resolution is unavailable. This tests browser data channels and reconnection on one computer. Actual reachability between two physical devices depends on their browser and network.
