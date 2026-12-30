// Case-study text describes the shipping game. Timing data is measured by
// the common evidence runner, never estimated from the interactive frame rate.
export const gameNotes = {
  play: {
    measure:
      'The benchmark flies course 101 for 240 ticks with the scenic autopilot and returns distance. Training, paired play and rendering are separate.',
    build: 'node tools/build.mjs',
    heading: 'Wing relay · meet at the same gate',
    pitch:
      'Fly the pink lane and pass your recording to a friend. Clear two gates together in a set of three to open a gold shortcut.',
    operations:
      'sendWing records the first pilot. legPosition measures progress. locate samples the separate relay path while followStep scores both lanes.',
    design:
      'The first pilot records steering commands. A second Veyra instance replays them from the start to verify the result. The returning pilot sees a partner positioned by progress between gates, so flying faster never erases a missed gate.',
    alternative:
      'A recording of the screen would show a fixed pace. Sampling the path by gate lets the second pilot slow down, rewind or take a shortcut and still meet the lead.',
    experiment:
      'Choose Wing relay and try a practice partner. Fly the turquoise lane. Two joint hits in three gates open a gold gate on the next approach. Take it with B. Hold R to rewind and try the other line.',
    limit:
      'Both legs use the stock flight profile. A saved wing holds up to 9,600 input ticks. Replay checks consistency only. A wing does not identify its author.',
  },
  islands: {
    measure: 'Rebuild all chunks in the 160 by 80 by 160 world and count the visible quads.',
    build: 'node tools/gallery.mjs islands',
    heading: 'Cloud Orchard · a garden you can fly',
    pitch:
      'Raise five garden beds to make a wind path. Fly through the flowers and search for the sunseed that leads to Moonwell.',
    operations:
      'plantBlock edits a bed. orchardReady checks the connections. streamSample sets the wind path. The original mesh workload still rebuilds all 2,048,000 cells.',
    design:
      'Each block changes the height of one garden bed in the voxel world. The same five heights determine the turn, lift and width of the wind path. Scout previews the route that the flight solver uses.',
    alternative:
      'A fixed flight path is easier to tune. Here a single block edit can fix a broken connection or make an outside flower harder to catch. Undo the edit and compare the two paths.',
    experiment:
      'Choose Cloud Orchard. Connect both wheels using all five beds. Keep adjacent heights within one block. Scout the line before you fly. Raise the starred bed to three and catch the wider sunseed in each garden to find Moonwell.',
    limit:
      'A missed quota or a long excursion outside the current returns the skiff to the garden. A saved garden restarts at launch after a reload. The full-world mesh measurement covers terrain rather than a flight.',
  },
  rail: {
    measure:
      'Initialise the morning shift and advance 600 ticks at 60 Hz. Compare the first train’s position.',
    build: 'node tools/gallery.mjs rail',
    heading: 'Sky lifts · reserve a seat before departure',
    pitch:
      'Dispatch two trains on a single line, then handle crowded junctions and last-minute repairs across five districts.',
    operations:
      'reroute transfers reservations. warnings reports capacity and timing separately. reachLift decides which riders reach a cable car before departure.',
    design:
      'The dispatch board counts seats separately from walking time. Changing an interchange transfers the whole passenger group between two reservation lists. A rider can still miss a connection in a queue. The ticket ledger follows the actual trip.',
    alternative:
      'Capacity alone cannot reveal a late connection. Compare the predicted walk with the time on a passenger’s ticket to see how a queue or a held train changed the result.',
    experiment:
      'Open Sky lifts. Compare seats with expected riders, then move one train to the other interchange. Watch both rows change. Dispatch the trains and inspect a missed connection in the ticket ledger.',
    limit:
      'A route locks when its train reaches the interchange. Walking estimates exclude queues. The timetable is specific to the selected shift.',
  },
  echo: {
    measure:
      'Act I records three 200-step paths and holds each final position through frame 720. The result is the number of saved takes.',
    build: 'node tools/gallery.mjs echo',
    heading: 'Footsteps · give a guard somewhere else to look',
    pitch:
      'Record a trail of footsteps. Play it back to draw a guard away while another version of you carries the diamond.',
    operations:
      'recordStep stores plate crossings. listen follows the playback. visibleAt and observe check exposure. handoff passes the diamond to the next courier.',
    design:
      'Stepping onto a brass plate records the frame and the courier’s position. The guard follows the recorded sound on the next take. The wall blocks the sight line. A handoff transfers both the diamond and the risk of being seen.',
    alternative:
      'A switch that stays on while a courier stands still would continuously summon the guard. Recording just the crossing lets a short trip set up a much longer getaway.',
    experiment:
      'Choose IV · Footsteps. Cross brass plate A and cut the tape. Send the diamond past the guard while the earlier recording draws the guard away. In VI, hand the diamond to your earlier self by the clock.',
    limit:
      'Each take lasts twelve seconds. The night scenes use a separate recording format. Replaying a night recording checks the timing and position of footsteps.',
  },
  runes: {
    measure:
      'Initialise the three glyphs, run 1,560 training updates and report the last loss. Drawing and water simulation are separate.',
    build: 'node tools/gallery.mjs runes',
    heading: 'Guardian · read the slope before drawing',
    pitch:
      'Raise a ridge with a pen stroke. Draw a tide towards the exposed roots before the guardian turns the slope again.',
    operations:
      'guardTrial starts the moving ridge. reverseCue tests the stroke direction. placeTide chooses the bank and heightAt shapes the runoff.',
    design:
      'The classifier recognizes a wave drawn in either direction. A second comparison against the reversed stroke decides which bank receives the tide. The same height function draws the ground and accelerates each droplet.',
    alternative:
      'A label alone would send every wave the same way. Keeping the original stroke gives the player a second choice without adding another button or a second classifier.',
    experiment:
      'Choose Guardian. Draw Summit, then send Tide towards the dry bank. Watch the slope change. Start the next wave at the gold dot and aim for the newly exposed roots. Check the Journal after the bolt.',
    limit:
      'A symmetric or retraced wave can be ambiguous. Shift the stroke towards the intended bank. Guardian journals and the original rune recordings use separate formats.',
  },
  deep: {
    measure:
      'Project nine bells over 120 steps, switch off the lamp on step 57 and return the dark adaptation level.',
    build: 'node tools/gallery.mjs deep',
    heading: 'Migration · bring the school home',
    pitch:
      'Photograph a ripple of light, then guide nine jellyfish through three habitats. A straggler gets one more chance on the next tide.',
    operations:
      'guide moves the lure. callSchool tightens the group. swim advances one tick and through checks the ring drawn on screen.',
    design:
      'A lure steers the school at 120 updates per second. Close pairs exchange opposite impulses. The ring on screen and the passage test use the same centre, radius and tide. A call changes velocity, so an animal still needs time to turn.',
    alternative:
      'Moving every animal directly to the lure would keep the group together. Steering by acceleration lets a current split the group and makes the timing of the call matter.',
    experiment:
      'Choose Guide school. Keep your light inside the ring. An amber bell missed the last passage. Use a call before the next tide to draw it back. Bring at least six to the vents, then return to Photo dive to check your album.',
    limit:
      'Two consecutive misses lose a swimmer. The best crossing score uses local browser storage when available. Photos last for the current page.',
  },
  silk: {
    measure:
      'Start the valley, attach to the first branch and run 120 ticks. The reported value is horizontal position.',
    build: 'node tools/gallery.mjs silk',
    heading: 'Wind forks · keep a ribbon or a safety net',
    pitch:
      'Swing from moving pines. The high branch earns a ribbon. The low one gives you a net for the next missed catch.',
    operations:
      'forkAhead locates the next unclaimed choice. path changes its height. sway moves the anchors. swing resolves the rope and step checks the net.',
    design:
      'A branch moves while the scarf is taut. The rope removes outward speed relative to that moving anchor. Changing the route affects only unused grips. A silk net catches a missed swing with an impulse at the moment of rescue.',
    alternative:
      'A static anchor makes the release easier to predict. Here the anchor can move with the runner or against them. The same release height can produce two different landings.',
    experiment:
      'Choose Wind forks. Take the lower branch, then miss a grip to use the net. Rewind through the catch. Try the upper route and release while the next branch is coming towards you.',
    limit:
      'Three forks give eight paths. Carry one rescue net at a time. Rewind holds 480 physics steps. A manual run without rewind ranks ribbons before time.',
  },
  glass: {
    measure:
      'Load chamber VII and offer one turn to every cell, including fixed tiles. The result is the final queue length.',
    build: 'node tools/gallery.mjs glass',
    heading: 'Echo rooms · delay a branch of light',
    pitch:
      'Turn mirrors to mix stained glass, then delay a split beam until every window lights up on the same beat.',
    operations:
      'enterRoom builds an echo puzzle. changeEcho adjusts a dial or a mirror. chime traces the split beams. nextBeat advances the display one beat.',
    design:
      'Each pulse carries a colour and an arrival time. A dial before a fork delays both children. A dial after it changes just one branch. The recorded arrivals let you inspect the first disagreement one beat at a time.',
    alternative:
      'A colour-only solver would accept the right mixture at different times. Here arriving one beat late leaves a trace that you can follow back to a single dial.',
    experiment:
      'Enter Echo rooms and open chamber X. Play the pulse. One beam arrives at beat five and the other at six. Delay the early branch by one beat and step through the meeting again.',
    limit:
      'Each dial has six settings. Shared delays affect every downstream branch. The nine original rooms remain playable, with six additional chambers in the second chapter.',
  },
  frost: {
    measure:
      'Build a mortar and an ice tower, start the first wave and simulate 600 ticks. Compare the number of raiders stopped.',
    build: 'node tools/gallery.mjs frost',
    heading: 'River run · move the tower before the thaw',
    pitch:
      'A frozen river opens a second escape route. Pull a tower across the board by sled and recover the stolen mail.',
    operations:
      'frozen checks the river. route commits a carrier at the cabin. canHaul checks for space and relocate transfers the existing tower.',
    design:
      'A carrier chooses a route when it reaches the cabin. The choice persists through a thaw. To cover the new path, move a tower to an empty plot. It keeps its upgrades and cannot fire early just because it moved.',
    alternative:
      'Rebuilding the tower for each wave would lose its history. Transferring its level and cooldown makes a relocation a real choice, especially during a live wave.',
    experiment:
      'Choose River run. Compare the forecast with the cabin crossing. Select a tower, call the sled and choose an empty plot across the river. Watch which carriers take the ice after the freeze.',
    limit:
      'A move needs a sled charge and an empty plot. Moving during a wave costs travel time. A planning move costs a charge even before the first wave starts.',
  },
  cards: {
    measure:
      'Deal three hands, attempt each card in slot order and end each round. The check compares the remaining health of the opponent.',
    build: 'node tools/gallery.mjs cards',
    heading: 'Rival court · answer an earlier law',
    pitch:
      'A rival can use an earlier decree against you. Check the claim before taking a gift, then appeal or strike first.',
    operations:
      'citation chooses the precedent. forecast predicts the opening. appeal spends one action to cancel a response. The opponent keeps the remaining laws.',
    design:
      'The rival weighs the wounds left after a gift, whether a shield is legal and the cost of a two-hit attack. The forecast and the actual opening share a damage function. An appeal stops one response while leaving the sealed laws in force.',
    alternative:
      'A fixed opening would make each gift equally safe in every court. Reusing the actual history means the same offer can be dangerous after a different decree.',
    experiment:
      'Choose Rival court. Issue Retribution, then use Longbow and Steel. Play Borrow time after ending the turn. Choose Disarmament and inspect both gifts before sealing the law. Compare a strike with an appeal.',
    limit:
      'If the court has no prior law, the rival cites the first seal. Rival records compare with other Rival court runs. The 1,000 numbered challenges retain their original rules.',
  },
  radio: {
    measure:
      'Tune the three channels in the first case for 48 ticks each. All three station bearings should lock. This timing excludes the moving-vessel solver and chart.',
    build: 'node tools/gallery.mjs radio',
    heading: 'Course changes · intercept a turning vessel',
    pitch:
      'A third radio report puts the ship off its predicted course. Pick a departure and a final speed that beat the fog without exhausting the cutter.',
    operations:
      'latestFix locates the newest observation. demand computes fuel use. viable checks the deadline and fuel. rewindCourse keeps the third fix.',
    design:
      'Three sets of bearings give three positions. The last two fixes reveal a change of heading. The cutter can wait in port or leave early, then change its final speed. The intercept must fit both fuel and visibility limits.',
    alternative:
      'A straight projection of the first two fixes misses a turn. Keeping the third observation while rewinding the order lets you test a different departure against the same evidence.',
    experiment:
      'Choose Course changes and select Tern. Tune all three peaks for each report. Compare the red cross with fix III. Open Orders, set both legs to Cruise and try 05:15. Rewind to report II to test another order.',
    limit:
      'Four additional watches each have six combinations of orders. Full speed costs 55% more fuel per minute. Playback speed changes only how quickly the crossing is shown.',
  },
  chess: {
    measure: 'Initialise the position and count every three-ply line. The expected count is 8,902.',
    build: 'node tools/gallery.mjs chess',
    heading: 'Missed mates · replay the move you passed up',
    pitch:
      'Play a full game or solve 50 positions. Find checkmate in one, two or three moves, then check every legal reply.',
    operations:
      'missedMate checks alternatives. openLesson restores a position. showReply follows a legal defence and mapNet checks squares around the king.',
    design:
      'The game checks the move actually played against all legal replies. A missed mate creates a local puzzle. The notebook rebuilds the position in its own Veyra instance so an experiment cannot move a piece on the live board.',
    alternative:
      'Saving just a diagram would lose castling rights and en passant. The notebook restores the position needed by the original move generator and checks the move again before showing it.',
    experiment:
      'Open Game, then Missed mates. Choose the example or a saved position. Replay the missed move, try a defence and inspect the squares around the king. Retry to find the mate.',
    limit:
      'A card needs a legal move that passed up immediate mate. Stalemate has no legal reply but does not count as mate. The notebook stores positions on this device when browser storage is available.',
  },
  maze: {
    measure:
      'Generate floor 1987, follow directions through all three changes and count forward steps to the lift. The result is 42.',
    build: 'node tools/gallery.mjs maze',
    heading: 'Side B · reach the lift before the tape runs out',
    pitch:
      'Hold a doorway open on a shifting floor. Flip to Side B and rewind a wrong turn before the rooms behind you disappear.',
    operations:
      'offerSplice compares routes. cut commits one edit. exitSurvey predicts the erase head and rewind restores the last safe fork.',
    design:
      'At each cut, two searches compare the old doors with the new floor. Keep the best shortcut or store a rewind. An erase head consumes rooms in the order you recorded them. Route checks which passages will still be open when you get there.',
    alternative:
      'A shortest path through the current floor can disappear on the next step. Checking the arrival time at each door lets a route avoid a passage that is about to be erased.',
    experiment:
      'Choose Side B on floor 1987. Take the first option at each cut. The second keeps F05 connected to F04, saving six steps. Follow Master for the gold tape. Rewind just after collecting it to see it return to its stand.',
    limit:
      'Only forward steps spend tape. Turns, marks and the map are free. The first three tapes remain safe when you retry the final leg. Only local bests persist after a reload when browser storage is available.',
  },
  bridge: {
    measure:
      'Build the three folded supports at Mill Brook and run the crossing until the last wheel leaves the bridge. Status 3 means the train arrived. This design takes 483 fixed ticks at 120 Hz.',
    build: 'node tools/bridge-source.mjs && node tools/gallery.mjs bridge',
    heading: 'Twin lines · dispatch a second train',
    pitch:
      'Two trains cross the same paper bridge from opposite banks. Time the second departure, then rewind to the joint that tore.',
    operations:
      'twin loads a paired challenge. schedule sets the blue departure. bothLoaded reports simultaneous contact. retime starts another take with the same construction.',
    design:
      'Two tracks share the same simulated supports. Contact impulses from both trains load the deck. A stripe in the history shows each contact period, so the first broken joint can be compared with the moment the loads overlap.',
    alternative:
      'A single heavier train cannot reproduce the timing of two trains meeting over one joint. Here changing the departure alone can save a design that broke on the previous run.',
    experiment:
      'Choose Twin on the first site. Build the span to F. Start red, then use Signal to release blue. Open Peak to find the highest stress. Pause before that point and try another departure.',
    limit:
      'The five paired challenges use a toy solver with fictional units. The outcome depends on the construction and departure time. Original plans and paired plans are checked against separate recording formats.',
  },
  loop: {
    measure:
      'Load Double write, evaluate all 64 ticks and solve the 11-packet timing problem. The minimum total shift is eight ticks.',
    build: 'node tools/gallery.mjs loop',
    operations:
      'inspect marks overlaps, time-window violations and queue inversions. plan fills a suffix cost table. apply commits a feasible schedule and checks every tick again.',
    pitch:
      'Two devices need the same wire. Fix their timing by hand, pin a deadline and check the smallest possible repair.',
    design:
      'A Veyra field stores the 12 request slots in columns. A second field holds the measured state of each tick. The planner walks backwards through the queue. At each free time it chooses between waiting and sending the next packet. Each table entry compares two costs.',
    alternative:
      'Moving the first late request can block the next one. Solving the remaining queue first accounts for both. The fixed-size tables give a predictable bound of 780 decisions. Another language can implement the same recurrence. Here the browser trace, a stand-alone check and a heatmap use the same named columns.',
    experiment:
      'Open Shared wire. Four packets are in conflict. Select Preview to see the proposed moves, then Apply plan. All 45 bytes arrive. Undo and pin A1 to see a different legal schedule. In Deadlock, release A2 before trying to repair the queue. Save JSON to reopen your inputs or export a VCD trace for GTKWave.',
    limit:
      'One byte per tick, first-in first-out order, up to 12 packets on one wire. A packet must fit entirely inside its window. Cost is the sum of absolute changes to start times. The schedule models digital states, without analog delays, arbitration hardware or real network traffic.',
  },
  sound: {
    measure:
      'Predict a filter response over 341 frequency bins, with three notches and four samples per bin. Preparation of the model, recording import, drawing and file I/O are outside the timer.',
    build: 'node tools/gallery.mjs sound',
    operations:
      'calibration sets up a frequency map without a waveform. estimate computes the response. For local files, spectrogram uses 192 overlapping transforms, filterBlock carries state and fadeBlock blends inside the selection.',
    pitch:
      'Find a hum on a silent frequency map. Open a local WAV to isolate a noisy section and keep the original rate and channels.',
    design:
      'A moving ridge shows an accelerating motor. A stationary stripe begins at four seconds. The viewer predicts the effect of a forward and backward filter across the selected band. When a WAV is loaded, the same interface displays measured levels and a moving window.',
    alternative:
      'A whole-file filter can remove useful content outside the repair. The Veyra module processes the selected interval on every channel, carries the filter state through blocks of 8,192 frames and keeps all unaffected frames intact.',
    experiment:
      'Select Late hum. Drag across the 60 Hz stripe from second four to eight. Change the width and save the estimated spectrum. Inspect the 60 Hz row and its neighbours. Open a local WAV to listen, undo, or save the original, filtered or removed samples.',
    limit:
      'The model averages four frequencies per bin and omits the time-domain fades. Real files use a 24 kHz mono preview. WAV downloads preserve original rate, bit depth, channel count, duration and metadata for supported inputs up to 128 MiB.',
  },
  ink: {
    measure:
      'Hatch a generated 600 × 600 plate and plan both ink passes. It yields 27,642 positive-length strokes. The test reconstructs both path lengths and checks a saving above 30 percent on that plate.',
    build: 'node tools/gallery.mjs ink',
    operations:
      'hatch extracts line segments. plan compares routes without changing the drawing. shortest enumerates small subsets. chain indexes both endpoints in spatial buckets. exchange reverses local runs. seek locates the pen by distance.',
    pitch:
      'Turn a photograph into pen strokes. Watch the plotter lift, reverse and retrace its path. Keep the same marks with a shorter journey between them.',
    design:
      'Veyra keeps one list of inked segments and two lists of signed references. Reversing a reference changes direction alone. The stroke count, pen-down distance and colours stay fixed. A browser test reads both SVG files and compares every undirected mark, including duplicates.',
    alternative:
      'A raster preview cannot tell a plotter which endpoint to visit first. Up to ten strokes, a subset search gives the shortest route in ink order. For larger jobs the program tries two nearest-endpoint chains and local reversals. It keeps the original order when neither improves the distance.',
    experiment:
      'Choose Pen travel on the crane. The original gaps add up to 49.31 metres. Shorter reduces them to 3.45 metres while retaining 3,020 marks. Start Plot, pause and drag the progress control backwards. Export each route and compare its path commands.',
    limit:
      'Distance counts straight gaps between consecutive marks, including the gap at an ink change. It excludes home travel and timing. The 150 mm plate uses a square centre crop and up to 150,000 strokes. Large routes have no guarantee of optimality. The SVG contains the inked marks alone.',
  },
}
