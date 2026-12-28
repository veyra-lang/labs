// Public descriptions of the shipping tools. The measure line names exactly
// what the shared demo runner exercises. The UI has separate end-to-end checks.
export const toolNotes = {
  rows: {
    heading: 'lasso · from a patch of colour to the original records',
    pitch:
      'Circle a cluster in a million orders. Inspect the matching records, combine two ranges and export just those rows.',
    ru: 'Обведи группу на карте миллиона заказов. Добавь фильтры, проверь исходные строки и сохрани выборку.',
    design:
      'Veyra stores both numeric columns as doubles. The histograms and density map use 64 bins per axis. The outline test works on the original coordinates. It checks just the polygon edges that cross the current horizontal strip. A point on a segment counts as inside. The mask intersection supplies both the visible totals and a list of source record numbers.',
    alternative:
      'Keeping only the density map saves space but merges nearby records. A scan of every polygon edge for every row is exact and easy to implement. Indexing the edges by strip saves work on long outlines while retaining the source values. Histograms remain a convenient way to filter by a coarse range.',
    experiment:
      'Draw around the upper cluster of slow journeys. Brush the order values and open View rows. Compare a source record number with the CSV. For a smaller test, import columns x and y with four pairs (0, 0), (49, 50), (49.99, 50.2) and (100, 100). The middle pair shares a density cell. A vertical boundary between their X coordinates can select only one.',
    limit:
      'At most 1,048,576 records, 1,024 columns and 32 MiB per local file. The outline retains up to 128 vertices. Missing or nonnumeric pairs and magnitudes of 10¹⁵⁰ or more are excluded. Export prefixes formula-like text with an apostrophe. Parsing, drawing and downloading are outside the displayed filter time.',
    measure:
      'Apply two histogram ranges to 1,048,576 synthetic orders, intersect the masks and rebuild sums, counts, density and selected indices. Sample generation and the optional outline are outside this timing.',
    operations:
      'prepare bins valid X and Y pairs. filterX and filterY set range masks. lasso scans candidate edges per strip. aggregate collects the matching source indices in order.',
    build: 'node tools/gallery.mjs rows',
  },
  routes: {
    heading: 'solve · change a plan halfway across town',
    pitch:
      'Dispatch two couriers, close a bridge mid-route and see who can still make the deadline. Keep the actual route beside the new plan.',
    ru: 'Отправь двух курьеров и закрой мост посреди смены. Сравни пройденный путь с новым планом и узнай, кто ещё успеет.',
    design:
      'Each rider searches from the current street corner and minute. For every set of stops and last address, Veyra keeps the earliest feasible handoff. The solver pairs disjoint sets to maximise deliveries, then minimises the latest finish and the sum of finish times. A rider already on a closing bridge completes the crossing. Completed jobs keep their courier, rank, arrival and handoff times.',
    alternative:
      'Restarting from the depot answers a different question about a fresh shift. The live solver preserves each travelled street. Nine stops give 512 subsets per rider. For a large fleet the number of subsets grows too quickly, so decomposition or a specialised routing solver becomes useful.',
    experiment:
      'Advance twice by five minutes and twice by one minute. At 09:12 four orders are delivered. Close Centre, then North. Eight of nine can still finish on time. Compare Trace with CSV. At minute 12 the riders are at (3, 2) and (13, 6). Stop D was reached at minute 3 and completed at minute 4. Use the 09:00 button to try the same map from the depot.',
    limit:
      'Each city block takes one minute and each handoff takes another. Changes take effect at integer minutes. A second rider taken off duty waits in place after leaving any bridge. Traffic, capacity, loading and return trips are outside the model.',
    measure:
      'Plan nine stops, advance twelve minutes, then close the centre and north bridges in succession. Eight stops remain feasible, including four deliveries already completed.',
    operations:
      'advance commits positions and completed jobs. search computes each rider’s feasible subsets. solve partitions unfinished stops. itinerary writes one coordinate per minute for the map and trace export.',
    build: 'node tools/gallery.mjs routes',
  },
  attention: {
    heading: 'run · why masking a key changes the answer',
    pitch:
      'Edit one attention head. Give two words equal weight, then compare hiding the first key with setting its value to zero.',
    ru: 'Измени запрос и ключи в одной голове внимания. Сравни, что произойдёт при исключении слова и при обнулении его значения.',
    design:
      'A query describes what a row seeks. Keys describe what each word offers. A score comes from their dot product divided by two and the temperature. Softmax turns visible scores into weights. With an identity value matrix, the attention operation exposes those weights. With three colour channels it produces the mixed output. Arbitrary hidden keys use a separate stable softmax over the remaining scores.',
    alternative:
      'A production kernel can avoid storing every coefficient. Here eight words fit on one screen. Inspecting all scores makes it possible to recompute each channel and see which rows a change can affect. Zeroing a value preserves that key’s share of the denominator. Hiding it redistributes the share.',
    experiment:
      'Open Edit Q K V and choose Try 2 and 6. With equal scores the first output is 4. Mask key A and it becomes 6. Choose Zero value for A and it becomes 3. Keep both, then set the first query feature to 2 and the first feature of key A to 1. Compare the output before and after raising the temperature. Download the matrices as JSON.',
    limit:
      'The features are hand-written. The demonstration uses eight positions, four query and key components and three value channels. An entirely hidden row returns zeros by convention. The model has no learned vocabulary or next-word prediction.',
    measure:
      'Compute scores, weights and all three output channels of an eight-token causal head at temperature 0.85. Read the final blue channel.',
    operations:
      'token sets the feature defaults. edit modifies an individual component. source masks one key or zeroes its values. run evaluates the head, using sparse for arbitrary holes.',
    build: 'node tools/gallery.mjs attention',
  },
  draw: {
    heading: 'inspectFlow · follow a diagram to its end',
    pitch:
      'Sketch a flowchart. Find a loop with no exit, attach an end and save the editable diagram with your trained classifier.',
    ru: 'Нарисуй схему. Найди цикл без выхода, добавь завершение и сохрани проект вместе с обученной моделью.',
    design:
      'Fourteen measurements describe the pen path after normalising its size. A local neural network predicts four shape scores. The diagram router compresses the sheet to margin and centre lines, then runs A* with separate costs for horizontal and vertical arrivals. The same integer coordinates drive the drawing and SVG. Each arrow stays attached while blocks move. Breadth-first searches find shortest directed paths, cycles and branches without an exit.',
    alternative:
      'Straight connectors are simpler until another block gets in the way. Routing on a compressed grid avoids searching every image pixel. A turn costs 34 sheet units, so a modest detour can remove an extra bend. A template classifier would be smaller, while this model can learn from a user correction.',
    experiment:
      'Open Paths on the example. Three blocks belong to a cycle and all four lack a route to an end. Attach an end to Ready? and inspect the new three-arrow path. The revision loop remains. Save the marked SVG. Use Project to save and reopen the model and editable diagram together.',
    limit:
      'One sheet holds 96 non-overlapping shapes and 192 arrows. Connectors avoid block margins and may cross one another. The classifier learns from generated strokes. Its four sigmoid scores need not sum to one. A path counts arrows. The model cannot infer the truth of a decision label. The project JSON includes pen gestures, labels and the local model. Keep it private.',
    measure:
      'Train on 2,800 generated strokes and classify a fresh distorted diamond. This timing excludes drawing, connector routing, graph analysis and file export.',
    operations:
      'features measures the path. correct updates the local classifier. place reserves a clear margin around each block. route returns the corners of an attached arrow. inspectFlow follows arrow directions. suggestExit looks for free sheet space.',
    build: 'node tools/gallery.mjs draw',
  },
  loom: {
    heading: 'draft · turn a pattern into a lift plan',
    pitch:
      'Draw a weave, find the minimum shaft count and try your loom’s threading. Resolve conflicting lifts and save a weaving draft.',
    ru: 'Нарисуй переплетение, узнай минимальное число рам и проверь заправку. Устрани конфликты и сохрани план подъёма.',
    design:
      'A shaft lifts every warp end threaded through it at once. Two columns can share a shaft exactly when their 16 crossings agree. Counting distinct columns gives the minimum shaft count. For a fixed threading the program reports each impossible shaft and row pair. A repair follows the majority for that pair, changing the fewest crossings on that threading. Ties stay down.',
    alternative:
      'A swatch shows the visual repeat. The lift plan also answers whether the selected loom can reproduce every crossing. A different threading may require fewer changes than a proposed repair. Fit to pattern gives enough shafts for an exact mapping, while the manual selectors model an existing setup.',
    experiment:
      'Choose Plain, turn off the top-left crossing and open Lift plan. Select two shafts. One shaft and row conflict, and only one crossing needs to change. Restore it with Change crossings. Step through the lifts, save the WIF and compare it to the CSV. In each row a 1 means that the assigned shaft is raised.',
    limit:
      'The draft has one shaft per warp end, 16 ends and 16 picks. Export uses a rising-shed WIF lift plan with two colours. Conflicts or an unbound thread prevent draft export. Float warnings include runs crossing the repeat boundary. Yarn strength, tension and machine control require separate checks.',
    measure:
      'Create the diamond repeat and make a four-way mirrored edit. Recompute the threading, lift conflicts and longest repeated float.',
    operations:
      'draft groups column signatures and computes proposed lifts. rethread changes the assignment of one end. repair resolves conflicts on that threading. inspect also checks both axes for long floats.',
    build: 'node tools/gallery.mjs loom',
  },
  link: {
    heading: 'receive · follow a late echo and recover a lost input',
    pitch:
      'Compare a real in-tab connection with a repeatable packet trace. Step through late echoes, then recover a missing steering command.',
    ru: 'Проследи путь сообщения между двумя узлами в браузере. Разбери запоздалый ответ и повторно отправь потерянную команду.',
    design:
      'Pulse is a 16-byte Veyra packet. Each echo contributes to round-trip statistics at most once. A late echo still has a measured time, while only a fresh sequence advances the signal. The timeline replays up to 256 samples in observed order. The linked flight example uses two independent Veyra instances. The server buffers later inputs until the missing command arrives.',
    alternative:
      'A stale position can be ignored once a newer position arrives. A steering command changes the next state, so skipping it could corrupt every later position. The flight example retransmits the original 18 bytes and drains the buffered commands in order. A cumulative snapshot can then confirm several inputs at once.',
    experiment:
      'Open Echo timeline and choose Reorder. Ten echoes advance the signal and two are stale. In order accepts all twelve. Save the trace, reopen it and step through the replies. Follow Lose a command. Resend input 4, advance fifteen ticks and verify the recording. The two positions match even though the delayed reply for input 4 is stale.',
    limit:
      'WebRTC uses two peers inside one tab and can fail to negotiate. MessageChannel stays local and has its own label. The reorder presets and kite clock are simulated. A missing echo in a recording may still be in flight. Recorded timings cover only the selected machine, transport and artificial delay.',
    measure:
      'Pack, decode and account for 512 pulse echoes in memory. This measures codec and state updates. It excludes transport setup, network latency, playback and rendering.',
    operations:
      'commit records each accepted send. receive updates latency, rejects duplicate echoes and keeps the newest signal. demonstration generates two reproducible delivery orders. The linked host handles retransmission and replay.',
    build: 'node tools/gallery.mjs link',
  },
}
