// Generated from the project starters by tools/mcp-templates.mjs.
export default [
  {
    "id": "game",
    "title": "Wind Courier",
    "purpose": "Hold the sky to climb. Release to glide. Catch all six wind rings in one flight.",
    "source": "// Pass through six wind rings. The browser sends one button 120 times a second.\nstate altitude = 0.5\nstate lift = 0.0\nstate tick = 0\nstate gates = 0\nstate hits = 0\nstate finished = false\n\npub fn goal(index: int) -> real = 0.52 + 0.21 * sin(real(index) * 2.3)\n\npub fn reset() {\n    altitude = 0.5\n    lift = 0.0\n    tick = 0\n    gates = 0\n    hits = 0\n    finished = false\n}\n\npub fn advance(up: bool) {\n    guard !finished else {\n        return\n    }\n    let force = up ? 1.65 : -1.65\n    lift = (lift + force / 120.0) * 0.974\n    altitude = clamp(altitude + lift / 120.0, 0.03, 0.97)\n    if altitude <= 0.03 || altitude >= 0.97 {\n        lift = 0.0\n    }\n    tick += 1\n    if tick % 220 == 0 {\n        if abs(altitude - goal(gates)) < 0.16 {\n            hits += 1\n        }\n        gates += 1\n        finished = gates == 6\n    }\n}\n\n// The automated pilot uses the same input as a human.\npub fn main(ticks: int = 1320) -> int {\n    reset()\n    repeat clamp(ticks, 0, 1320) {\n        advance(altitude + lift * 0.23 < goal(gates))\n    }\n    return hits\n}\n\ntest \"all rings\" {\n    assert main() == 6\n    assert finished\n    advance(true)\n    assert tick == 1320\n}\n\ntest \"first flight\" {\n    assert main(219) == 0\n    assert main(220) == 1\n}\n"
  },
  {
    "id": "voxel",
    "title": "Low Tide",
    "purpose": "Select an island, then tap a column to remove its top block.",
    "source": "// One byte per material. The host can read the same columns that the game edits.\nworld Bay[24, 16, 24] chunk 8 { air, rock, grass, snow }\n\npub fn main(seed: int = 42) -> int {\n    for x, z in Bay {\n        let hill = 8.0 - real(sqr(x - 12) + sqr(z - 12)) / 18.0\n        let peak = 6.0 * Bay.noise(real(x) * 0.13, real(z) * 0.13, seed)\n        let h = clamp(int(hill + peak), 0, 14)\n        if h > 0 {\n            Bay.fill(x, 0, z, x + 1, h, z + 1, Bay.rock)\n            Bay[x, h, z] = h > 8 ? Bay.snow : Bay.grass\n        }\n    }\n    return Bay.solid\n}\n\npub fn edit(x: int, z: int) -> int {\n    let h = Bay.top(x, z)\n    guard h >= 0 else {\n        return 0\n    }\n    Bay[x, h, z] = Bay.air\n    return Bay.solid\n}\n\ntest \"remove the top block\" {\n    let before = main()\n    assert before > 0\n    assert edit(12, 12) == before - 1\n}\n"
  },
  {
    "id": "service",
    "title": "Dispatch",
    "purpose": "Eight workers take one job each per round. Try a batch of 64, then add a single job.",
    "source": "// Assign a batch to eight workers. A partial batch still takes one turn.\npub fn main(jobs: int = 65) -> int {\n    guard jobs >= 0 && jobs <= 100_000 else {\n        return -1\n    }\n    return jobs / 8 + int(jobs % 8 != 0)\n}\n\ntest \"round up only when necessary\" {\n    assert main(0) == 0\n    assert main(8) == 1\n    assert main(9) == 2\n    assert main(-1) == -1\n}\n\ntest \"work is covered\" for n in samples(128, seed: 11) {\n    let jobs = (n >>> 1) % 100_001\n    let turns = main(jobs)\n    assert turns * 8 >= jobs\n    assert turns * 8 < jobs + 8\n}\n"
  },
  {
    "id": "model",
    "title": "Greenhouse",
    "purpose": "The model sees two measurements. Pick a day in between and compare its prediction in the browser and the local service.",
    "source": "// A plant grows by two millimetres per day, starting at four.\nnet Sprout[1] { 1 linear }\n\npub fn main(day: int = 6) -> real {\n    Sprout.seed(42)\n    repeat 72 {\n        for i in 0..2 {\n            Sprout.input[0] = real(2 * i - 1)\n            Sprout.target[0] = real(4 + 20 * i) / 24.0\n            Sprout.train(rate: 0.055)\n        }\n    }\n    Sprout.input[0] = real(day - 5) / 5.0\n    Sprout.predict()\n    return Sprout.output[0] * 24.0\n}\n\ntest \"predict an unseen day\" {\n    assert abs(main(6) - 16.0) < 0.01\n}\n"
  },
  {
    "id": "kiln",
    "title": "Kiln",
    "purpose": "Pinch the rim of a spinning clay vessel. Fire it, find the first crack, then shave down the hot spot and try again.",
    "source": "// Eight samples around the rim. Diffuse heat without changing its sum.\nbuffer rim: real[8]\nbuffer after: real[8]\n\nview \"Heat around the rim\" = bars(rim)\n\npub fn main(turns: int = 4) -> real {\n    rim[0] = 800.0\n    repeat turns {\n        for i in 0..8 {\n            let sides = rim[(i + 7) % 8] + rim[(i + 1) % 8]\n            after[i] = 0.5 * rim[i] + 0.25 * sides\n        }\n        for i in 0..8 {\n            rim[i] = after[i]\n        }\n    }\n    return rim[0] - rim[4]\n}\n\ntest \"nothing leaves the ring\" {\n    main(10)\n    var heat = 0.0\n    for i in 0..8 {\n        heat += rim[i]\n    }\n    assert abs(heat - 800.0) < 0.01\n}\n"
  },
  {
    "id": "night-shift",
    "title": "Night Shift",
    "purpose": "Conduct 20,000 warehouse robots from a night dispatch desk. Shutter a loading bay and rescue the orders starting to miss their slots.",
    "source": "// Reserve a unique destination before two robots enter the same cell.\nmask reserved[20_000]\n\nbuffer target: int[20]\n\nview \"Destination for each robot in aisle one\" = bars(target)\n\npub fn main(openBays: int = 12) -> int {\n    guard openBays > 0 && openBays <= 20 else {\n        return -1\n    }\n    var waiting = 0\n    for i in 0..20_000 {\n        let slot = (i / 20) * 20 + i % openBays\n        if i < 20 {\n            target[i] = slot\n        }\n        if reserved[slot] {\n            waiting += 1\n        }\n        reserved[slot] = true\n    }\n    return waiting\n}\n\ntest \"half the gates are blocked\" {\n    assert main(10) == 10_000\n    assert count(reserved) == 10_000\n    assert target[0] == 0 && target[10] == 0\n    assert target[19] == 9\n}\n"
  },
  {
    "id": "lens",
    "title": "Lens Bench",
    "purpose": "Move the glass of a tabletop observatory until one fuzzy dot resolves into a pair of stars. Follow any ray back through the lens.",
    "source": "// Paraxial rays cross the axis 100 mm behind an ideal thin lens.\nbuffer hits: double[33]\n\nview \"Ray heights at the sensor in millimetres\" = plot(hits)\n\npub fn main(sensor: int = 89) -> double {\n    var sum = 0.0f64\n    for ray in 0..=32 {\n        let y = double(ray - 16)\n        let slope = -y / 100.0f64\n        let hit = y + slope * double(sensor)\n        hits[ray] = hit\n        sum += hit * hit\n    }\n    return sqrt(sum / 33.0f64)\n}\n\ntest \"the image plane minimises blur\" {\n    assert main(100) < 1.0e-12\n    assert abs(main(90) - main(110)) < 1.0e-12\n}\n\ntest \"the outer rays swap sides at the focal plane\" {\n    main(75)\n    assert hits[0] == -4.0f64 && hits[32] == 4.0f64\n    main(125)\n    assert hits[0] == 4.0f64 && hits[32] == -4.0f64\n}\n"
  },
  {
    "id": "garden",
    "title": "Glitch Garden",
    "purpose": "A forest keeps growing while you change its rules. Make the next generation bloom in winter and rewind to find the first affected branch.",
    "source": "// Swap the growth rule while keeping ages in one field.\nfield plant[128] { age: int, buds: int }\n\nview \"Buds after both seasons\" = heatmap(plant.buds, 16, 8)\n\npub fn grow(season: int) {\n    each p in plant {\n        p.age += 1\n        if (p.age + p.index) % season == 0 {\n            p.buds += 1\n        }\n    }\n}\n\npub fn main(interval: int = 4) -> int {\n    guard interval > 0 else {\n        return -1\n    }\n    repeat 12 {\n        grow(6)\n    }\n    repeat 12 {\n        grow(interval)\n    }\n    var buds = 0\n    each p in plant {\n        buds += p.buds\n    }\n    return buds\n}\n\ntest \"changing the rule keeps old buds\" {\n    assert main(3) == 768\n    assert plant[0].age == 24\n}\n"
  },
  {
    "id": "last-snow",
    "title": "The Last Snow",
    "purpose": "Two climbers share a rope and different halves of a forecast. One can anchor, the other can descend. A lost connection changes who can move next.",
    "source": "// Replay only commands that arrived after the last acknowledged belay.\npacket Belay[1] { tick: int, pull: byte, anchored: bool }\n\nbuffer stock: int[17]\n\nview \"Metres of rope after each command\" = plot(stock)\n\npub fn main(confirmed: int = 7) -> int {\n    var rope = 120\n    stock[0] = rope\n    for i in 1..=16 {\n        let bytes = Belay.pack(i, 3, i % 4 != 0)\n        if Belay.unpack(bytes) && Belay.tick > confirmed && Belay.anchored {\n            rope -= Belay.pull\n        }\n        stock[i] = rope\n    }\n    return rope\n}\n\ntest \"a repeated acknowledgement consumes no rope\" {\n    assert main(16) == 120\n    assert main(0) == 84\n    assert stock[3] == 111 && stock[4] == 111\n}\n"
  },
  {
    "id": "ink-relay",
    "title": "Ink Relay",
    "purpose": "Draw one poster on two tablets. Disconnect both, draw over the same corner and reconnect while the poster repairs itself.",
    "source": "// An append-only stroke set converges even when delivery repeats.\nmask west[256]\nmask east[256]\nmask shared[256]\n\npub fn main(overlap: int = 32) -> int {\n    for id in 0..256 {\n        west[id] = id < 96\n        east[id] = id >= 96 - overlap && id < 192 - overlap\n    }\n    shared = west | east\n    return count(shared)\n}\n\ntest \"an echo adds no new stroke\" {\n    assert main(96) == 96\n    shared = shared | east\n    assert count(shared) == 96\n}\n"
  },
  {
    "id": "bridge",
    "title": "Paper Bridge",
    "purpose": "Fold beams, build a span and roll a locomotive across it. Stop at the first buckle, rewind one second and change a crease.",
    "source": "// A displacement proxy for a simply supported span with a moving load.\npub fn main(cart: int = 13) -> real {\n    let a = real(cart) / 32.0\n    let b = 1.0 - a\n    return 16.0 * sqr(a * b)\n}\n\ntest \"straddling both supports\" {\n    assert main(0) == 0.0\n    assert main(16) == 1.0\n    assert main(32) == 0.0\n    assert main(7) == main(25)\n}\n"
  },
  {
    "id": "paper",
    "title": "Folded Paper",
    "purpose": "Fold a sheet twice. Cut through the folded corner and unfold an exact lace motif for a window or a plotter.",
    "source": "// Unfold two mirrored cuts into one 32 by 32 stencil.\nmask cut[1024]\n\npub fn main(radius: int = 5) -> int {\n    for y in 0..32 {\n        for x in 0..32 {\n            let u = min(x, 31 - x)\n            let v = min(y, 31 - y)\n            cut[x + 32 * y] = abs(u - 8) + abs(v - 7) <= radius\n        }\n    }\n    return 1024 - count(cut)\n}\n\ntest \"a point cut passes through four layers\" {\n    assert main(0) == 1020\n    for i in 0..1024 {\n        assert cut[i] == cut[1023 - i]\n    }\n}\n"
  },
  {
    "id": "ice-chart",
    "title": "Ice Chart",
    "purpose": "Draw a route through a frozen channel. Your first ship weakens the ice that the next convoy relies on.",
    "source": "// Every wake thins neighbouring cells. Count crossings for the next ship.\nbuffer thickness: int[32]\n\nview \"Ice remaining along the channel\" = bars(thickness)\n\npub fn main(convoy: int = 4) -> int {\n    for i in 0..32 {\n        thickness[i] = 8 + (i * 13) % 17\n    }\n    for k in 0..convoy {\n        for i in 0..32 {\n            thickness[i] -= 2 + int((k + i) % 3 == 0)\n        }\n    }\n    var open = 0\n    for i in 0..32 {\n        if thickness[i] >= 6 {\n            open += 1\n        }\n    }\n    return open\n}\n\ntest \"a closed channel stops the next ship\" {\n    assert main(0) == 32\n    assert main(10) == 0\n}\n"
  },
  {
    "id": "orchestra",
    "title": "Impossible Orchestra",
    "purpose": "Build a silent clockwork orchestra. Move levers and weights until three mechanical bells strike together in a single pool of light.",
    "source": "// All gears start together. Find their next common strike.\nfn divisor(a: int, b: int) -> int {\n    var x = a\n    var y = b\n    while y > 0 {\n        x, y = y, x % y\n    }\n    return x\n}\n\npub fn main(period: int = 7) -> int {\n    guard period >= 1 && period <= 250 else {\n        return -1\n    }\n    let duet = 12 * 20 / divisor(12, 20)\n    return duet * period / divisor(duet, period)\n}\n\ntest \"7 beats against 12 and 20\" {\n    assert main(7) == 420\n    assert main(15) == 60\n}\n"
  },
  {
    "id": "ferry",
    "title": "Two Motors",
    "purpose": "Two people dock a ferry, each with a single propeller. A replay separates poor timing from the push of the current.",
    "source": "// Hold the port motor at 50. Measure the turn during one second.\nbuffer angles: real[121]\n\nview \"Turn over one second\" = plot(angles)\n\npub fn main(starboard: int = 55) -> real {\n    var yaw = 0.0\n    var speed = 0.0\n    angles[0] = 0.0\n    for step in 1..=120 {\n        speed += (real(starboard - 50) - speed * 1.6) / 120.0\n        yaw += speed / 120.0\n        angles[step] = yaw\n    }\n    return yaw\n}\n\ntest \"balanced motors hold a heading\" {\n    assert main(50) == 0.0\n    assert angles[60] == 0.0 && angles[120] == 0.0\n    assert abs(main(70) + main(30)) < 0.001\n}\n"
  },
  {
    "id": "city",
    "title": "Matchbox City",
    "purpose": "Build a district from a short seed. Add a tower and see which neighbours lose their morning light.",
    "source": "// At a 45 degree sun angle, one storey casts one cell of shadow.\nmask dark[48]\n\npub fn main(height: int = 13) -> int {\n    for i in 0..48 {\n        let smallTower = i >= 16 && i < 21\n        dark[i] = smallTower || i < height\n    }\n    return 48 - count(dark)\n}\n\ntest \"overlapping shadows are counted once\" {\n    assert main(18) == 27\n    assert main(0) == 43\n}\n"
  },
  {
    "id": "understudy",
    "title": "The Understudy",
    "purpose": "Show a character how to clear a gap. It tries a new room without you. Interrupt a bad attempt and teach it one exception.",
    "source": "// Teach the jump decision at the two ends of a ledge.\nnet Jump[1] { 1 sigmoid }\n\npub fn main(distance: int = 3) -> real {\n    Jump.seed(71)\n    repeat 120 {\n        for k in 0..2 {\n            Jump.input[0] = real(2 * k - 1)\n            Jump.target[0] = real(1 - k)\n            Jump.train(rate: 0.28)\n        }\n    }\n    Jump.input[0] = real(distance - 4) * 0.25\n    Jump.predict()\n    return Jump.output[0]\n}\n\ntest \"a nearby edge triggers a jump\" {\n    assert main(1) > 0.8\n    assert main(7) < 0.2\n}\n"
  },
  {
    "id": "fog-post",
    "title": "Fog Post",
    "purpose": "Write a postcard in birds. Swipe through the handwriting and watch the flock rebuild the text without a single bird assigned twice.",
    "source": "// Return displaced dots to their original print positions.\nfield dots[2048] { offset: real, velocity: real }\n\nview \"Displacement and velocity\" = scatter(dots.offset, dots.velocity)\n\npub fn main(ticks: int = 20) -> real {\n    each dot in dots {\n        dot.offset = real(dot.index % 31 - 15)\n        dot.velocity = 0.0\n    }\n    repeat ticks {\n        each dot in dots {\n            dot.velocity = (dot.velocity - 0.032 * dot.offset) * 0.82\n            dot.offset += dot.velocity\n        }\n    }\n    var error = 0.0\n    each dot in dots {\n        error += abs(dot.offset)\n    }\n    return error / 2048.0\n}\n\ntest \"the print reforms\" {\n    assert main(70) < 0.02\n}\n"
  },
  {
    "id": "rain",
    "title": "An Hour of Rain",
    "purpose": "A storm floods a tabletop railway. Draw a levee partway through the rain and rewind to see which station it saved.",
    "source": "// One sluice links a flooded tray and a dry tray.\nstate upper = 2048\nstate lower = 0\n\nbuffer collected: int[31]\n\nview \"Water in the lower tray\" = plot(collected)\n\npub fn main(opening: int = 25) -> int {\n    guard opening >= 0 else {\n        return -1\n    }\n    collected[0] = lower\n    for step in 1..=30 {\n        let flow = min(opening, (upper - lower) / 2)\n        upper, lower = upper - flow, lower + flow\n        collected[step] = lower\n    }\n    return lower\n}\n\ntest \"equal levels stop the flow\" {\n    assert main(100) == 1024\n    assert upper + lower == 2048\n    assert collected[10] == 1000 && collected[11] == 1024\n}\n"
  },
  {
    "id": "wild-type",
    "title": "Wild Type",
    "purpose": "Grow an alphabet from one drawn arch. Adjust a handle and watch a word change spacing, stem width and rhythm.",
    "source": "// Fit a lower-case arch with an adjustable quadratic control point.\nfield stroke[65] { x: real, y: real }\n\nview \"Arch segments\" = path(stroke.x, stroke.y)\n\npub fn main(bend: int = 52) -> real {\n    var distance = 0.0\n    var prev = 0.0\n    for i in 1..=64 {\n        let t = real(i) / 64.0\n        let y = 2.0 * t * (1.0 - t) * real(bend)\n        stroke[i].x = real(i)\n        stroke[i].y = y\n        distance += sqrt(1.0 + sqr(y - prev))\n        prev = y\n    }\n    return distance\n}\n\ntest \"a flat arch measures its width\" {\n    assert main(0) == 64.0\n    assert stroke[64].x == 64.0 && stroke[64].y == 0.0\n    assert abs(main(30) - main(-30)) < 0.001\n}\n"
  },
  {
    "id": "shadow",
    "title": "Shadow Theatre",
    "purpose": "Teach a shadow puppet to recognise a hand pose. A new gesture should leave the puppet still until you teach it a name.",
    "source": "// Compare a hand silhouette with a stored pose using bit agreement.\nmask pose[256]\nmask observed[256]\nmask changed[256]\n\npub fn main(shift: int = 2) -> int {\n    for i in 0..256 {\n        let x = i % 16\n        let y = i / 16\n        pose[i] = abs(x - 7) + abs(y - 8) < 6\n        observed[i] = abs(x - 7 - shift) + abs(y - 8) < 6\n    }\n    changed = pose ^ observed\n    return count(changed)\n}\n\ntest \"an aligned pose has no disagreements\" {\n    assert main(0) == 0\n    assert main(1) > 0\n}\n"
  },
  {
    "id": "bus",
    "title": "Yesterday’s Bus",
    "purpose": "Move one bus stop across a square. Replay an entire day and see the first passenger who now misses a connection.",
    "source": "// Board the first bus that leaves after a two-minute transfer.\nbuffer departures: int[64]\nbuffer checked: byte[64]\n\nview \"Departure slots examined\" = bars(checked)\n\npub fn main(arrival: int = 33) -> int {\n    for i in 0..64 {\n        departures[i] = 5 + i * 7\n        checked[i] = 0\n    }\n    var left = 0\n    var right = 64\n    while left < right {\n        let mid = (left + right) / 2\n        checked[mid] = 1\n        if departures[mid] < arrival + 2 {\n            left = mid + 1\n        }\n        else {\n            right = mid\n        }\n    }\n    return left == 64 ? -1 : departures[left] - arrival\n}\n\ntest \"just enough time to change\" {\n    assert main(3) == 2\n    assert checked[0] == 1 && checked[32] == 1\n    assert main(4) == 8\n    assert main(500) == -1\n}\n"
  },
  {
    "id": "print-rescue",
    "title": "Print Rescue",
    "purpose": "Drop in a miniature and scrub through the print layers. Draw a single support and see which unsupported islands disappear.",
    "source": "// Compare the previous and current slice of an overhanging miniature.\nmask bed[1024]\nmask layer[1024]\nmask floating[1024]\n\npub fn main(overhang: int = 5) -> int {\n    for k in 0..1024 {\n        let x = k % 32\n        let y = k / 32\n        bed[k] = x < 16 && y < 16\n        layer[k] = x >= overhang && x < 16 + overhang && y < 16\n    }\n    floating = layer & !bed\n    return count(floating)\n}\n\ntest \"each shifted column uncovers sixteen cells\" {\n    assert main(0) == 0\n    assert main(5) == 80\n}\n"
  },
  {
    "id": "ledger",
    "title": "One Million Receipts",
    "purpose": "Reconcile an offline ledger and locate every disputed cent. Select a total to reveal the original rows and their rounding rules.",
    "source": "// Reconcile single-cent adjustments above the exact range of a JS number.\nbig balance[80] = 9_007_199_254_740_993n\nbig remaining[80]\n\npub fn main(adjustment: int = 7) -> int {\n    balance += adjustment\n    remaining = balance - 9_007_199_254_740_990n\n    return remaining.digit(0)\n}\n\ntest \"carry one exact cent into the tens column\" {\n    assert main(7) == 0\n    assert remaining == 10n\n    assert balance == 9_007_199_254_741_000n\n}\n"
  },
  {
    "id": "hourglass",
    "title": "The Hourglass",
    "purpose": "Blow a glass vessel, pour in sand and flip it halfway through. Make a shape that empties in exactly ten seconds.",
    "source": "// One grain can enter the neck per tick. Reverse gravity halfway.\nmask grains[128]\n\npub fn main(turn: int = 52) -> int {\n    for y in 0..128 {\n        grains[y] = y < 48\n    }\n    for tick in 0..96 {\n        if tick < turn {\n            for j in 1..128 {\n                let y = 127 - j\n                if grains[y] && !grains[y + 1] {\n                    grains[y] = false\n                    grains[y + 1] = true\n                }\n            }\n        } else {\n            for y in 1..128 {\n                if grains[y] && !grains[y - 1] {\n                    grains[y] = false\n                    grains[y - 1] = true\n                }\n            }\n        }\n    }\n    var fallen = 0\n    for y in grains {\n        if y >= 64 {\n            fallen += 1\n        }\n    }\n    return fallen\n}\n\ntest \"turns never lose grains\" {\n    assert main(0) == 0\n    assert count(grains) == 48\n    assert main(96) == 48\n    assert count(grains) == 48\n}\n"
  },
  {
    "id": "booth",
    "title": "Broadcast Booth",
    "purpose": "Prepare a live score graphic in one tab. Close that tab mid-match. A standby display takes ownership without showing an old score.",
    "source": "// The backup joins a 60 Hz feed. Ignore late frames from the former host.\npacket Frame[5] { generation: int, tick: int }\n\nbuffer sender: byte[180]\n\nview \"Sender per frame, zero for missed\" = heatmap(sender, 30, 6)\n\npub fn main(delay: int = 60) -> int {\n    var shown = 0\n    var host = 1\n    for i in 0..180 {\n        sender[i] = 0\n        let live = i >= 60 + delay\n        if i >= 60 && !live {\n            continue\n        }\n        let epoch = live ? 2 : 1\n        let bytes = Frame.pack(epoch, i)\n        if Frame.unpack(bytes) && Frame.generation >= host {\n            host = Frame.generation\n            sender[i] = host\n            shown += 1\n        }\n        if live {\n            let old = Frame.pack(1, i - 1)\n            if Frame.unpack(old) && Frame.generation >= host {\n                shown += 1\n            }\n        }\n    }\n    return 180 - shown\n}\n\ntest \"late frames cannot steal the output\" {\n    assert main(0) == 0\n    assert main(13) == 13\n    assert sender[59] == 1 && sender[60] == 0 && sender[73] == 2\n}\n"
  },
  {
    "id": "needle-map",
    "title": "Needle Map",
    "purpose": "Turn a street map into a continuous line drawing. Route the pen through every street and watch its empty travel shrink.",
    "source": "// An undirected drawing needs at least half the number of odd vertices\n// as independent strokes, even when every street belongs to one component.\nbuffer degree: int[65]\n\nview \"Streets at each junction\" = bars(degree)\n\npub fn main(spokes: int = 14) -> int {\n    guard spokes >= 1 && spokes <= 64 else {\n        return 0\n    }\n    for i in 0..65 {\n        degree[i] = 0\n    }\n    for end in 1..=spokes {\n        degree[0] += 1\n        degree[end] += 1\n    }\n    var odd = 0\n    for i in 0..=spokes {\n        odd += degree[i] & 1\n    }\n    return max(1, odd / 2)\n}\n\ntest \"three spokes take two strokes\" {\n    assert main(3) == 2\n    assert main(4) == 2\n}\n"
  },
  {
    "id": "theatre",
    "title": "Packet Theatre",
    "purpose": "Pass a marble through a machine split across three screens. Remove one screen mid-run and keep exactly one marble at the exit.",
    "source": "// The transport can deliver a request twice. Commit each known ID once.\nmask committed[128]\n\nstate position = 0\n\npub fn move(id: int) {\n    guard id >= 0 && id < 128 && !committed[id] else {\n        return\n    }\n    position += 1\n    committed[id] = true\n}\n\npub fn main(retries: int = 3) -> int {\n    for id in 0..32 {\n        move(id)\n        repeat retries {\n            move(id)\n        }\n    }\n    return 32 * (retries + 1) - position\n}\n\ntest \"a repeated move leaves the marble in the same socket\" {\n    assert main(9) == 288\n    assert position == 32\n}\n"
  },
  {
    "id": "pantry",
    "title": "House Rules",
    "purpose": "Invent a board game at the kitchen table. Change the dice and inspect the exact number of ways to win.",
    "source": "// Count the exact outcomes in which at least one six appears.\nbig total[256]\nbig missed[256]\nbig winning[256]\n\npub fn main(dice: int = 40) -> int {\n    guard dice >= 1 && dice <= 300 else {\n        return -1\n    }\n    total = 1\n    missed = 1\n    repeat dice {\n        total *= 6\n        missed *= 5\n    }\n    winning = total - missed\n    return winning.digits\n}\n\ntest \"eleven winning pairs out of thirty-six\" {\n    main(2)\n    assert total == 36n\n    assert winning == 11n\n}\n"
  },
  {
    "id": "council",
    "title": "The Council",
    "purpose": "Run a thousand tiny councils at once. Change one preference and find the ballot that turned a tie into a decision.",
    "source": "// Replay 1,000 toy votes. Decide ties separately from a majority.\nrng voter = 621\n\nstate ties = 0\n\nbuffer counts: int[21]\n\nview \"Votes for each outcome from zero to twenty\" = bars(counts)\n\npub fn main(preference: int = 50) -> int {\n    voter.seed(621)\n    ties = 0\n    for i in 0..21 {\n        counts[i] = 0\n    }\n    var seats = 0\n    repeat 1000 {\n        var votes = 0\n        repeat 20 {\n            if voter.int(0, 100) < preference {\n                votes += 1\n            }\n        }\n        counts[votes] += 1\n        if votes == 10 {\n            ties += 1\n        }\n        if votes > 10 {\n            seats += 1\n        }\n    }\n    return seats\n}\n\ntest \"unanimous votes are deterministic\" {\n    assert main(0) == 0\n    assert counts[0] == 1000\n    assert main(100) == 1000\n    assert counts[0] == 0 && counts[20] == 1000\n    assert ties == 0\n}\n"
  },
  {
    "id": "harbour",
    "title": "Quiet Harbour",
    "purpose": "Guide a port through its busiest hour. Pull the time handle backwards to find the exact moment the queue became unavoidable.",
    "source": "// A tug arrives every three minutes. A berth serves one tug at a time.\nbuffer waits: int[60]\n\nview \"Minutes in line per boat\" = bars(waits)\n\npub fn main(service: int = 5) -> int {\n    var free = 0\n    var longest = 0\n    for boat in 0..60 {\n        let arrival = boat * 3\n        let start = max(arrival, free)\n        waits[boat] = start - arrival\n        longest = max(longest, waits[boat])\n        free = start + service\n    }\n    return longest\n}\n\ntest \"a matching service interval never causes a queue\" {\n    assert main(3) == 0\n    assert main(4) == 59\n    assert waits[0] == 0 && waits[1] == 1\n}\n"
  },
  {
    "id": "calendar",
    "title": "Orbit Printer",
    "purpose": "Design a mechanical calendar and spin its gears through centuries. Mark the first date when a printed dial becomes a day late.",
    "source": "// Compare a 365.25 day mechanism with a 365.2425 day target.\n// Work in ten-thousandths of a day, including the fractional remainder.\nbig cycles[32]\nbig drift[32]\nbig days[32]\n\npub fn main(years: int = 400) -> int {\n    guard years >= 0 else {\n        return -1\n    }\n    cycles = years\n    drift = cycles * 75\n    days = drift / 10_000\n    var exact = 0\n    for i in 0..days.digits {\n        exact = exact * 10 + days.digit(days.digits - i - 1)\n    }\n    return exact\n}\n\ntest \"four centuries leave exactly three days\" {\n    assert main(400) == 3\n    assert drift == 30_000n\n    assert main(2_000_000_000) == 15_000_000\n}\n"
  },
  {
    "id": "translation",
    "title": "Lost in Translation",
    "purpose": "Audit the same app in twenty scripts. Find a clipped word and preview the smallest layout adjustment that frees it.",
    "source": "// Use measured glyph advances, including repeated labels.\nbuffer widths: int[512]\n\nview \"Label widths in pixels\" = bars(widths)\n\npub fn main(column: int = 160) -> int {\n    var overflow = 0\n    for label in 0..512 {\n        widths[label] = 40 + ((label * 29) % 192)\n        if widths[label] > column {\n            overflow += 1\n        }\n    }\n    return overflow\n}\n\ntest \"a full-width label fits\" {\n    assert main(231) == 0\n    assert main(39) == 512\n}\n"
  },
  {
    "id": "fireflies",
    "title": "Fireflies",
    "purpose": "Give each firefly a private clock. Change the radius of influence until one flash travels across the entire meadow.",
    "source": "// Average the phases of two crowds through sine coupling.\nbuffer gap: real[49]\n\nview \"Phase gap in radians\" = plot(gap)\n\npub fn main(coupling: int = 12) -> real {\n    var a = 0.0\n    var b = 2.4\n    gap[0] = b - a\n    for tick in 1..=48 {\n        let change = real(coupling) * 0.001 * sin(b - a)\n        a, b = a + change, b - change\n        gap[tick] = b - a\n    }\n    return (1.0 + cos(b - a)) * 0.5\n}\n\ntest \"positive coupling closes the phase gap\" {\n    assert main(0) < 0.2\n    assert gap[0] == gap[48]\n    assert main(60) > 0.99\n    assert gap[48] < gap[1]\n}\n"
  }
]
