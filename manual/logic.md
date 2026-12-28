# Schedule a shared wire

Two devices send bytes over one connection. If both transmit in the same tick, both packets fail. On a device you might attach a logic analyser. In [Pocket Circuit](https://veyra-lang.github.io/veyra/d/loop/), the program records the six signals itself.

## Repair the first queue

1. Open **Shared wire**. The first request, A1, occupies ticks 2 through 7. The next one, B2, starts at tick 6. The red pulse covers the two ticks they have in common.
2. Select **B2** and press **+1** twice. A1 and B2 can now finish. Use **Next issue** to inspect the remaining collision.
3. Choose **Preview**. A short gold line under a packet shows its proposed start and duration. The bracket above the selected packet marks its permitted time window.
4. Choose **Apply plan**. The result should read **45 / 45 B**. All eight packets fit. Use **Undo** to recover the previous schedule.

Each tick carries one byte. A packet must start no earlier than its release time and finish by its deadline. A packet starting at 7 and carrying five bytes occupies 7, 8, 9, 10 and 11. The next one can start at 12. The two writers share a single queue, so packet numbers must stay in order.

## Make the problem impossible

Choose **Deadlock**. B1 and A2 are pinned and overlap. Pinning tells the planner that the start time is fixed. The repair button is disabled because no valid schedule exists. Select **A2**, choose **Release** and apply the plan. There is now space for all 63 bytes.

| Starting schedule | Bytes delivered initially | Requested bytes | Smallest total shift |
| --- | ---: | ---: | ---: |
| Shared wire | 22 | 45 | 3 ticks |
| Double write | 24 | 57 | 8 ticks |
| Queue order | 22 | 61 | 14 ticks |
| Deadlock | 0 | 63 | Impossible with both starts pinned |

The cost counts ticks moved. It does not count how many packets changed. Moving one start by three ticks costs as much as moving three starts by one tick each.

## See the calculation

The [planner](https://github.com/veyra-lang/labs/blob/main/gallery/loop/sim.vey) works backwards through the queue. Suppose the line is free at tick 9. The next packet can start now or wait. Starting now costs its movement plus the cheapest schedule after it finishes. Waiting costs the best answer for tick 10. The calculation already has both answers because it visits later packets and later ticks first. Ties go to the earlier start.

There are at most 12 requests and 65 possible times at which the wire becomes free, including the end. That gives the solver at most 780 decisions. Veyra keeps the costs, choices and per-tick observations in fixed arrays. The browser reads the same columns that the native tests check. The algorithm works in other languages too.

From the repository root, run the second queue and save an offline chart.

```sh
npx veyra run gallery/loop/sim.vey main 1
npx veyra view gallery/loop/sim.vey main 1 -o wire.html
npx veyra build gallery/loop/sim.vey --native -o wire
./wire 1
```

Both runs return 8. Open the heatmap in `wire.html`. A row is a request and a column is a possible start tick. A negative value marks an impossible start for that request and the rest of the queue. A low cost here can still conflict with earlier requests.

## Keep the evidence

**Save JSON** keeps the queue, selected request, start times, pins and time scale. **Open** validates all inputs before replacing anything. A file cannot change the compiled packet sizes or their deadlines. The program recalculates the six signals after loading.

**Export VCD** writes a Value Change Dump for a viewer such as [GTKWave](https://gtkwave.github.io/gtkwave/). The tick scale sets the duration of a slot in the file. The scheduling problem stays the same.

| Signal | When it is high |
| --- | --- |
| `writer_a` and `writer_b` | The corresponding device is transmitting |
| `busy` | At least one packet occupies this tick |
| `collision` | Two or more packets occupy this tick, even if they belong to the same writer |
| `valid` | The tick belongs to a packet that met every rule |
| `outside_window` | At least one active packet is too early or too late |

The trace describes a discrete model. There is no physical transceiver, propagation delay or measured link speed. For actual messages between applications, see [remote calls and meetings](relay.md).
