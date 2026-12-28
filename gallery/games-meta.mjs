// Case-study text describes the shipping game. Timing data is measured by
// the common evidence runner, never estimated from the interactive frame rate.
export const gameNotes = {
  chess: {
    measure: 'Initialise the position and count every three-ply line. The expected count is 8,902.',
    build: 'node tools/gallery.mjs chess',
    operations:
      'generate and explain share a rejection test. push and pop support perft and short search. seek restores a packed position including en passant and castling rights.',
    pitch:
      'Try a move that exposes your king. Trace the attack, then turn a losing line around against a local opponent.',
    ru: 'Попробуй открыть своего короля. Проследи линию удара, отмени ход и переиграй партию против компьютера.',
    design:
      'One Veyra move generator drives the board, the opponent and the explanation of a rejected move. A rejected castle supplies the attacked square and the attacker. Six independent perft positions check the generator, including 4,865,609 move paths over five plies from the initial position.',
    alternative:
      'A chess library could supply the legal moves. Keeping the validation in the same module also gives the interface a concrete blocker or attack line. The board and its rights fit in a bounded history with exact comparisons for repetitions.',
    experiment:
      'Open Mate in two. Promote on c8 to a queen and Black has no legal reply. Reset and choose a rook. After the forced king move, play Ra8 for mate. The Pinned rook study shows the attack line on a rejected move.',
    limit:
      'The local opponent searches up to three plies plus two tactical plies. Draws include claims, automatic repetition and move-count rules, stalemate, standard insufficient material and sealed pawn walls. The engine cannot prove every blocked dead position. There is no tournament clock.',
  },
  maze: {
    measure:
      'Generate floor 1987, follow directions through all three changes and count forward steps to the lift. The result is 42.',
    build: 'node tools/gallery.mjs maze',
    operations:
      'fold joins four wings. survey searches the connected graph. step moves the player, while mark and remember preserve the history of the visited rooms.',
    pitch:
      'Recover three tapes on a floor that changes its corridors after every pickup. Your chalk survives. Your map goes out of date.',
    ru: 'Найди три кассеты и вернись к лифту. После каждой находки проходы меняются. Твои метки останутся, а план устареет.',
    design:
      'A recursive Veyra function joins four smaller wings at each scale. At least three of their four seams stay open, keeping the whole floor connected. One four-bit door mask drives movement, the remembered map and the geometry built by the host.',
    alternative:
      'Opening doors at random can strand the player. Here every fold preserves a path by construction. A separate breadth-first search in the tests checks walls in both directions. The in-game search gives one optional direction at a time.',
    experiment:
      'On floor 1987, mark the lift and walk three rooms forward. Picking up the tape changes 42 passages. The notebook keeps your mark and hatches old corridors. Compare your return trip with Route, then try the 16 by 16 complex.',
    limit:
      'Movement uses room centres and quarter turns. There are 10,000 codes at each of two sizes. The test visits all 20,000 combinations with guidance. The analog camera effect comes from a WebGL shader. A simpler ray caster runs when WebGL 2 is unavailable.',
  },
  play: {
    measure:
      'The benchmark flies course 101 for 240 ticks with the scenic autopilot and returns distance. Training, paired play and rendering are separate.',
    build: 'node tools/build.mjs',
    operations:
      'collect gathers 20,832 demonstrations. learn trains 97 parameters. steer evaluates one axis at a time. flyPair and wingCross resolve both lanes.',
    pitch:
      'Teach a wingman to fly. Take the turquoise lane, meet your partner at each gate and unlock a shorter route together.',
    ru: 'Обучи напарника. Проходи бирюзовые кольца, пока он летит сквозь розовые. Совместные попадания откроют короткий путь.',
    design:
      'One fixed 120 Hz Veyra simulation accepts manual steering, the training controller or the learned policy. In the paired course it interpolates both crossings at the gate plane. Two joint hits in three open a gold route. Each successful shortcut shortens all remaining gate depths by 90 metres.',
    alternative:
      'The menu autopilot follows a preset curve. The teacher responds to four live inputs and supplies the demonstrations. Training stays separate from flight. The deployable model holds 97 parameters, and the 244-byte version uses a scale per neuron.',
    experiment:
      'Choose Fly pair and train in the browser. Compare the steering error for the two weight formats. Start a paired flight and select each turquoise marker. Take a gold shortcut, rewind past it and choose the regular gate instead. Replay uses both recorded steering streams.',
    limit:
      'Training and evaluation share a course generator. The paired run puts both ships on one longitudinal clock and tests their lateral steering. It is an arcade model. The sea, camera and aircraft are drawn by the JavaScript host and Three.js.',
  },
  rail: {
    measure:
      'Initialise the morning shift and advance 600 ticks at 60 Hz. Compare the first train’s position.',
    build: 'node tools/gallery.mjs rail',
    operations:
      'sell creates through tickets, unload starts a transfer, board handles waiting passengers, and terminate checks the actual destination.',
    pitch:
      'A late connection is holding up the express. Keep the platform clear and get every passenger home.',
    ru: 'Экспресс ждёт пересадку, за ним уже очередь. Переводи стрелки и помоги всем добраться домой.',
    design:
      'In Veyra a ticket keeps its destination when its owner changes trains. The simulation moves travellers from carriage to platform to a later service and checks their actual terminus. The same tick keeps the points locked until the last coach clears. Open Tickets to inspect the four times for a passenger who changed trains. The exported Veyra test checks every ticket against the actual result.',
    alternative:
      'A train count alone can hide a missed connection. Individual tickets make the choice measurable. A shared track reservation prevents a faster train from overlapping a service held at the platform.',
    experiment:
      'Play Rush hour. Read the next request under each switch. Wait for transfers to get all 195 passengers home, including 50 who change trains. Open Tickets and compare the same routes without braking. Waiting brings home 195 in 86.90 seconds. Leaving on time brings home 186 in 83.65 seconds. Load the JSON to inspect a ticket again.',
    limit:
      'There are 18 services, three towns and one transfer platform. The two alternatives reuse the completed shift’s termini and set the points for each approaching train. They omit braking. This toy model omits real railway signalling, vehicle dynamics and operating procedures.',
  },
  echo: {
    pitch:
      'Record a getaway, rewind and give your past self the diamond before the courier leaves.',
    ru: 'Запиши путь отхода, вернись за алмазом и передай его себе из прошлого до ухода курьера.',
    design:
      'Five takes share 720 clock ticks each. Veyra records two coordinates per sample, so the five routes occupy 28,800 payload bytes. Pressure plates read live and recorded positions at the same tick. The gem has exactly one owner and passes only when both actors meet.',
    alternative:
      'A recording of the whole rendered scene would also store light and paper grain. Position tracks let the same gate tests run in a different viewport. A late handover can be retried while keeping the route of the courier.',
    experiment:
      'Stand on plate one and cut. Choose Wait before walking and the first recording will open the door. In Records, film a trip to the blue clock and back. On the next take fetch the diamond and meet that recording before it leaves. Open Reels, select Handover and move one frame back to see who held the gem. Save the JSON and open it again, or take the Veyra test home.',
    limit:
      'Recorded accomplices repeat their paths even after another decision changes the scene. The clock stops at twelve seconds. Retaking a scene discards its abandoned commands. JSON playback reconstructs the remaining takes from destinations, waits and sampled directions.',
    measure:
      'Act I records three 200-step paths and holds each final position through frame 720. The result is the number of saved takes.',
    build: 'node tools/gallery.mjs echo',
    operations:
      'walk selects a point, waitHere advances a stationary take, replay samples previous actors, relay changes custody, and cut fills the remaining frames.',
  },
  runes: {
    pitch:
      'Teach the forest your handwriting. Raise a ridge, split a stream and send lightning along the wet roots.',
    ru: 'Обучи книгу своему почерку. Подними гору, направь поток к корням и проведи по воде молнию.',
    design:
      'Veyra normalises a stroke into twenty points, then a local classifier checks it against three learned gestures. The recognised summit changes the terrain. Forty-eight falling drops trace the slopes and mark a 41-cell channel. A bolt reaches a root only across a continuous wet path.',
    alternative:
      'A template matcher is a good starting point for three signs. Training on perturbed strokes accepts changes in direction and shape. A separate distance check rejects unfamiliar strokes, and a duplicate template is refused before replacing the old sign.',
    experiment:
      'Trace a summit, tide and bolt. The first stream goes right, the next goes left, and the last splits. Open Journal. In the water study, compare a bare channel, one slope and both slopes. The bolt reaches 0, 21 or 41 wet cells. Choose a new trial, teach a glyph, then compare your actual stroke against its template.',
    limit:
      'This is a fictional miniature landscape with a sampled runoff path. Three local templates and synthetic variants provide no estimate of handwriting accuracy on a population. A recording accepts 64 strokes and 10,240 points. Export the JSON to resume a trial, or a Veyra test to reproduce its matches and water distribution.',
    measure:
      'Initialise the three glyphs, run 1,560 training updates and report the last loss. Drawing and water simulation are separate.',
    build: 'node tools/gallery.mjs runes',
    operations:
      'normalizeStroke and train build the gesture model. custom rejects duplicate templates. rainfall sends drops along the ridge and conductive checks both paths to the roots.',
  },
  deep: {
    pitch:
      'Turn off your lamp, send a short pulse through the dark and catch a wave of living light before the bells scatter.',
    ru: 'Выключи фонарь и дай короткую вспышку. Сними волну свечения, пока медузы не разбежались.',
    design:
      'Nine projected bell centres determine framing, exposure and which animals are actually in the shot. Each flash builds a small graph from their positions. The earliest arrival time sets when a neighbour glows. The score rises only by the improvement over the best photo of that species.',
    alternative:
      'Reading pixels back from the graphics card could identify a visible animal. Keeping the positions, shutter and propagation in Veyra also allows tests to reproduce a close call without loading a renderer. The host still draws tentacles and captures the actual frame.',
    experiment:
      'Photograph the Moon veil and Coral bell, switch off the lamp and find the Phantom. Tap Pulse briefly and photograph two or more glowing animals at once. Try a longer pulse, watch the group scatter and inspect the four-shot album.',
    limit:
      'The creatures and their response distances are fictional. The fourth shot counts simultaneous lights separately from the 300-point species score. The simulation tests projected centres and does not infer a subject from pixels.',
    measure:
      'Project nine bells over 120 steps, switch off the lamp on step 57 and return the dark adaptation level.',
    build: 'node tools/gallery.mjs deep',
    operations:
      'step projects the swimming group, bearing and pan support manual framing, strobe propagates light by distance, and shoot reports both the new rating and the score increase.',
  },
  silk: {
    pitch:
      'Wrap your scarf around a stone peg. The swing tightens. Release from the last spring spar and land on the far ledge.',
    ru: 'Обогни шарфом выступ, чтобы укоротить дугу. Отпусти последнюю ветку вовремя и приземлись на другом берегу.',
    design:
      'Veyra checks a one-sided rope constraint at 120 Hz. When the scarf wraps a peg, the distance from the branch to the peg is subtracted from the free radius. The final spar adds an upward impulse on a timed release. A separate landing test checks foot height at the cliff face.',
    alternative:
      'A full rigid-body solver could handle arbitrary contacts. A single pivot switch is enough for these authored branches. Restoring the pivot, radius, velocities and 21 scarf points together lets you rewind through the wrap and choose a different release.',
    experiment:
      'Choose Hook and release on the cue. On the second branch, watch the scarf bend around the peg. Rewind and release later. The final red pennant marks the spring that clears the far ledge.',
    limit:
      'There are eleven branches per course and four selected pegs. Each swing supports one wrap. Slow cues stretch the time available for input. The arcade spring and scarf are stylised, and rewind stores only the most recent 480 simulation steps.',
    measure:
      'Start the valley, attach to the first branch and run 120 ticks. The reported value is horizontal position.',
    build: 'node tools/gallery.mjs silk',
    operations:
      'grab stores the line length. swing changes the pivot and removes outward velocity at full extension. cloth updates the scarf and landing checks the runner against the same edge drawn on screen.',
  },
  glass: {
    pitch:
      'Turn mirrors to mix stained-glass colours. In the last two chambers, delay the early beams until all their pulses arrive together.',
    ru: 'Поворачивай зеркала и смешивай цвета. В двух последних залах задержи ранние лучи, чтобы все импульсы пришли одновременно.',
    design:
      'Veyra packs the three primary colours into a bit set. Each directed edge accepts a primary at most once, bounding the queue at 588 entries. The two timed chambers also count one beat per cell and one extra beat per reflection. Matching colours alone cannot light the final pane.',
    alternative:
      'A recursive beam tracer needs a way to terminate a reflected cycle. The queue retains only new colours. A second walk through each timed path preserves the arrival time that a union of colours would discard.',
    experiment:
      'In Choir, direct both colours to the pane. Send them immediately and compare the arrival beats. Delay blue by five beats and try again. In Fresco, bring all three arrivals to beat nine. Each completed chamber lights a panel in the exported rose window.',
    limit:
      'The first seven chambers use static colour mixing. Timed chambers have a single path per source and no splitters. Source delays cycle from zero to five beats. The latest 256 turns can be undone and play continues past that limit.',
    measure:
      'Load chamber VII and offer one turn to every cell, including fixed tiles. The result is the final queue length.',
    build: 'node tools/gallery.mjs glass',
    operations:
      'offer and cast propagate new colour bits. trace measures each timed path. synchronise and fire compare arrival beats, while a rolling history keeps undo bounded.',
  },
  frost: {
    pitch:
      'An arctic fox stole the post. Stop it on its way back, then collect the missing letters from the snow.',
    ru: 'Полярный лис похитил почту. Перехвати его на обратном пути и подбери мешок с письмами в снегу.',
    design:
      'Eight letters move between the depot, carriers, dropped bags and the forest. The simulation checks that the counts still sum to eight. A tower targets escaping carriers first. Preview circles and live targeting share one range calculation.',
    alternative:
      'A one-way route could remove a life when a raider enters the depot. A reversible distance along the same path creates a second chance. The post remains recoverable until it reaches the edge of the map.',
    experiment:
      'Compare the archer’s 2.96-cell radius with the other towers’ 2.71. Place a mortar near the first bend and ice inside the next loop. Watch the snow fox take a letter. Stop it on the return lane and click the bag before starting the next wave.',
    limit:
      'The six-wave map has ten building plots and room for 36 active raiders. The tower scans are bounded by that pool. Progress pauses between waves while bags are still on the ground.',
    measure:
      'Build a mortar and an ice tower, start the first wave and simulate 600 ticks. Compare the number of raiders stopped.',
    build: 'node tools/gallery.mjs frost',
    operations:
      'reach supplies preview and targeting radii. tick reverses carriers at the depot. hurt and dropBag release stolen letters. recover returns them once and finishWave checks the ground.',
  },
  cards: {
    pitch:
      'Seal two laws before facing the king, then share a challenge number and try to win the crown in fewer turns.',
    ru: 'Закрепи два закона до встречи с королём. Поделись кодом испытания и попробуй завоевать корону за меньшее число ходов.',
    design:
      'A playable card must be in your hand, affordable and effective. An edict binds both sides. Separate Veyra random streams select cards, shuffle your hand and plan the enemy’s moves. Each audience starts with the same deal for both players, even if one of them won the last fight sooner.',
    alternative:
      'A list of handcrafted exceptions would work for four cards. Here the same predicates drive the move mask, damage preview, enemy intention and gifts. Rewind restores the hand, the charter and the random stream together.',
    experiment:
      'Choose Challenges and enter 1. Open with Steel and Borrow time. Choose the damage gift after the knight, then issue a fresh edict to lift the king’s ward. Win and save your JSON file. Retry with the health gift and compare both runs.',
    limit:
      'Classic has a fixed deal. The 1,000 numbered challenges each have a tested winning path. Compare two wins on the same number by turns, then remaining health. Undo holds 48 actions. A shareable record holds up to 4,096 actions and 96 KiB. Verification replays moves locally and cannot identify the player.',
    measure:
      'Deal three hands, attempt each card in slot order and end each round. The check compares the remaining health of the opponent.',
    build: 'node tools/gallery.mjs cards',
    operations:
      'challenge resets a numbered run. trialHand and trialPlan use independent streams. enact commits an edict and seal carries a law forward. The measured three-round case uses Classic.',
  },
  radio: {
    measure:
      'Tune the three channels in the first case for 48 ticks each. All three station bearings should lock. This timing excludes the moving-vessel solver and chart.',
    build: 'node tools/gallery.mjs radio',
    operations:
      'tune and step decode the carriers. later records the previous bearings. locate solves the two normal equations. predict compares the moving vessel with the cutter range and mark checks both time and position.',
    pitch:
      'Catch three distress signals. Plot the ship, compare two reports six minutes apart and dispatch a cutter to meet it.',
    ru: 'Настройся на три сигнала бедствия. Найди судно по двум сводкам с интервалом шесть минут и выбери время перехвата.',
    design:
      'Veyra stores each station’s frequency, lock and direction together. Two sets of three directions give two positions by least squares. The module derives a velocity and solves for the first time a cutter can reach the moving vessel. The graph and map use that same prediction.',
    alternative:
      'A script could put a rescue marker at a fixed point. Here the navigator still recovers course and speed when a test clears the scripted coordinates after recording the bearings. A separate bisection checks each of the four interception times.',
    experiment:
      'Select Orion. Catch all three peaks and open Report II. Catch the new peaks. Compare the two fixes, then set the time near six minutes. The range circle reaches the marker just as the curves cross. Send the cutter.',
    limit:
      'Five fictional cases use noiseless bearings, constant speed, straight courses and a flat chart. The first is a stationary exercise. The receiver is silent. This is a geometry puzzle, unsuitable for navigation.',
  },
  loop: {
    measure:
      'Load Double write, evaluate all 64 ticks and solve the 11-packet timing problem. The minimum total shift is eight ticks.',
    build: 'node tools/gallery.mjs loop',
    operations:
      'inspect marks overlaps, time-window violations and queue inversions. plan fills a suffix cost table. apply commits a feasible schedule and checks every tick again.',
    pitch:
      'Two devices need the same wire. Fix their timing by hand, pin a deadline and check the smallest possible repair.',
    ru: 'У двух устройств общая линия. Сдвинь передачу вручную, закрепи время старта и проверь минимальную цену исправления.',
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
    ru: 'Разбери гул на карте частот без звука. Для своей записи WAV выдели участок, обработай его и сохрани исходную частоту и каналы.',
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
    ru: 'Преврати фотографию в штрихи. Сравни движения поднятого пера и сохрани тот же рисунок с более короткими переходами в SVG.',
    design:
      'Veyra keeps one list of inked segments and two lists of signed references. Reversing a reference changes direction alone. The stroke count, pen-down distance and colours stay fixed. A browser test reads both SVG files and compares every undirected mark, including duplicates.',
    alternative:
      'A raster preview cannot tell a plotter which endpoint to visit first. Up to ten strokes, a subset search gives the shortest route in ink order. For larger jobs the program tries two nearest-endpoint chains and local reversals. It keeps the original order when neither improves the distance.',
    experiment:
      'Choose Pen travel on the crane. The original gaps add up to 49.31 metres. Shorter reduces them to 3.45 metres while retaining 3,020 marks. Start Plot, pause and drag the progress control backwards. Export each route and compare its path commands.',
    limit:
      'Distance counts straight gaps between consecutive marks, including the gap at an ink change. It excludes home travel and timing. The 150 mm plate uses a square centre crop and up to 150,000 strokes. Large routes have no guarantee of optimality. The SVG contains the inked marks alone.',
  },
  bridge: {
    measure:
      'Build the three folded supports at Mill Brook and run the crossing until the last wheel leaves the bridge. Status 3 means the train arrived. This design takes 483 fixed ticks at 120 Hz.',
    build: 'node tools/bridge-source.mjs && node tools/gallery.mjs bridge',
    operations:
      'p2Step predicts motion, projects links and contacts, then checks sustained strain. add charges for a strip. step drives the train and records the deck. seek reconstructs an earlier tick without erasing the trace.',
    pitch:
      'Fold paper beams, roll a toy mail train over five crossings and rewind a torn rail to find the first weak joint.',
    ru: 'Сложи бумажные балки для почтового поезда. Пройди пять переправ и перемотай испытание до первого прогиба или разрыва.',
    design:
      'The same Veyra physics kernel can be loaded on its own or compiled with the game. Each wheel applies its load to the two ends of the moving rail beneath it. A fold can push or pull. A ribbon only pulls. The first bend and tear remain marked after rewinding.',
    alternative:
      'A puzzle could compare a drawing with a solution. Here the last wheel must physically reach the far bank. One test crosses Gull Sound with five ribbons instead of the six shown in Hints. Separate tests check the contact impulse, the break delay and an exact replay of the damaged deck.',
    experiment:
      'At Mill Brook, send the train before building. Bend jumps to tick 19 and Tear to tick 135. Return to Build and connect F to B, C and D with folds. Run again. Open Plan to save an editable drawing and replay or a self-contained Veyra test.',
    limit:
      'This is a toy model for games. Deformation and failure limits are fictional. Collision tests use discs and moving capsules at discrete substeps, so very fast objects can tunnel. Braces sit behind the train. Crossing strips connect only at shared points.',
  },
}
