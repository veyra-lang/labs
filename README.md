# Veyra Labs

Build a game, train a model or test a service with [the Veyra programming language](https://github.com/veyra-lang/veyra). Labs brings together the browser playground, game projects, editor integrations, npm packages and reproducible comparisons.

**The [compiler](https://github.com/veyra-lang/veyra/tree/main/compiler/engine) is written in Veyra.** You can build and use it without JavaScript. The browser and Node.js adapters here host a WebAssembly build of that same compiler. For local builds, [install the native command](tools/native-npm/) or [build it from source](https://github.com/veyra-lang/veyra#try-it).

**Contributions welcome.** [Make your first change](CONTRIBUTING.md) · [Report a bug](https://github.com/veyra-lang/labs/issues/new?template=bug.yml) · [Suggest an improvement](https://github.com/veyra-lang/labs/issues/new?template=feature.yml)

Veyra is open source under the [MIT License](LICENSE).

[Make a game](https://veyra-lang.github.io/veyra/studio/start.html) · [Learn Veyra](https://veyra-lang.github.io/veyra/guide/) · [Install](https://veyra-lang.github.io/veyra/install/) · [Explore the demos](https://veyra-lang.github.io/veyra/#gallery) · [Check the benchmarks](https://veyra-lang.github.io/veyra/benchmarks/) · [Open the cookbook](https://veyra-lang.github.io/veyra/cookbook/)

**Export your first game.** Pick Orchard run in [Studio](https://veyra-lang.github.io/engine/studio/start.html#orchard), choose **Open in editor**, then **Export** and **Play offline**. Open the downloaded `index.html` to play without a server.

## Run the 0.4.0 source build

[Download the main branch](https://github.com/veyra-lang/labs/archive/refs/heads/main.zip) and extract the archive, or clone this repository. Open a terminal inside the extracted folder. With Node.js 22.18 or later, these commands use the checked-in Wasm compiler. They work offline without an npm install.

```sh
node src/cli.mjs --version
node src/cli.mjs run examples/dispatch/run.vey
node src/cli.mjs test examples/dispatch/run.vey
node src/cli.mjs test examples/dispatch/run.vey --update
```

The [delivery route](examples/dispatch/run.vey) moves a bicycle by six and eight units, so its distance from the starting point is `10`. It loads the [depot](examples/dispatch/depot.vey) automatically. Two tests check delivery, empty slots and the counter reset between runs. The last command previews snapshot changes without writing to the source.

Source runs and tests check integer overflow. Use `+%`, `-%` or `*%` where the calculation deliberately wraps. For a compiled module, request the checks with `--checked`. See the [language guide](https://github.com/veyra-lang/veyra/blob/main/docs/language.md), [native build](https://github.com/veyra-lang/veyra#try-it) and [cross-project checks](validation/README.md). This checkout has its own version. The npm registry and the hosted playground have separate release schedules.

## Three things to try

**Turn a missed jump into a test.** Open [Orchard run](https://veyra-lang.github.io/veyra/studio/#orchard/en), choose **Show a run** and take over before the first gap. Pause and rewind. Under **Export**, save a regression test. The browser and the native test can replay the same inputs.

**[Play 40 examples offline](https://github.com/veyra-lang/labs/releases/download/v0.2.1/veyra-collection-0.2.1.zip).** Extract the archive and open `index.html`. Race a wheel of cheese, build an island, guide a flock or query a table. The [larger Ledger model](https://github.com/veyra-lang/labs/releases/download/v0.2.1/veyra-ledger-local-0.2.1.zip) is a separate download for desktops.

**Find an assistant's mistake.** In [the playground](https://veyra-lang.github.io/veyra/lab/#hello), choose **AI review**. Replace the sum of squares with a plain sum and change the expected result to match. The proposal passes its own test. Veyra also runs the original assertion and shows why it failed. Follow the [walkthrough](https://veyra-lang.github.io/veyra/guide/first-project.html) or open a [trace of a failed write](https://veyra-lang.github.io/veyra/lab/#debug/trace) and inspect the last valid value.

**Teach a pilot and race it.** [Fly through six gates](https://veyra-lang.github.io/veyra/#teach). Hold to climb and release to glide. Choose **Watch a lesson** to start with a recorded flight instead. Training uses 180 observations from one flight, or 360 from two. In the new wind, the dashed path repeats the original inputs and the solid path follows the trained controller. Choose **Race the pilot** to fly against it under the same conditions.

Open **How it learns** and set the learning rate to zero. The weights stop changing. In **Edit code**, the [same program](examples/pilot.vey) opens with the flight and wind you selected. The [introductory model](https://veyra-lang.github.io/veyra/lab/#mill) isolates one weight and one bias if you want to start with the arithmetic.

Compare two [landing-zone models](https://veyra-lang.github.io/veyra/lab/#radar). Press **Run**, choose **Pin run**, then enter `67` in **Arguments** and run again. Select **Threshold crossings** to find every point where a different initial weight changed the decision. [Compare your own program](https://veyra-lang.github.io/veyra/guide/views.html) with the same controls.

Connect an assistant through the [local MCP bridge](https://veyra-lang.github.io/veyra/guide/mcp.html) to check a proposed edit and find the first changed score or array element. Coding agents can also read [a compact language guide](https://veyra-lang.github.io/veyra/llms.txt), check a patch against a memory budget and get structured diagnostics from `veyra check --json`. You choose your own assistant. Veyra never sends your source to a model.

## Use the game engine

[Play six editable projects](https://veyra-lang.github.io/veyra/studio/start.html). Take control, try a turn and open that attempt in the editor. The preview and editor run the same inputs.

- [Draw a level](https://veyra-lang.github.io/veyra/studio/index.html#chart/en). Paint a bridge, add lights and watch the pilot try your route. Check the [timing of a jump](https://veyra-lang.github.io/veyra/guide/playtesting.html) before making a harder level.
- [Make a 2D game](https://veyra-lang.github.io/veyra/guide/game-editor.html). Move a reef in Tidepost or design a mirror puzzle in Prism Foundry. Bind layers to Veyra fields and change keyboard and touch controls.
- [Build a 3D stage](https://veyra-lang.github.io/veyra/guide/studio.html). Import a model, draw a motion path, set a camera and change a rule during play.
- [Install Studio](https://veyra-lang.github.io/veyra/install/#studio) in a project directory. On macOS, follow the [Mac app guide](https://veyra-lang.github.io/veyra/guide/studio-app.html) and run `node ./node_modules/@veyra-lang/studio/cli.mjs app -o "Veyra Studio.app"` in that directory. Open the app in Finder. Use Command-B to export the game you are editing.
- [Choose a platform](https://veyra-lang.github.io/engine/guide/ports.html). Build a desktop player, generate a mobile project or prepare a local Steam depot with the same recording.
- [Add a controller](https://veyra-lang.github.io/engine/guide/gamepad.html). Keep a quick jump between frames, adjust stick drift and pause when the controller disconnects.
- [Race another player](https://veyra-lang.github.io/veyra/studio/rollback.html#en). Rewind a late interception and try a different move. Learn how to [handle delayed input](https://veyra-lang.github.io/veyra/guide/rollback.html).
- [Compare two runs](https://veyra-lang.github.io/veyra/guide/compare.html). Replay the same attempt against an edit, find the first difference and save a test that reproduces it.

The [engine](packages/engine) and [Studio](packages/studio) install separately. A published game can be a single HTML file. The editor also exports the complete source project and a headless replay for a native build.

[Find a slow frame](https://veyra-lang.github.io/veyra/benchmarks/frames.html#tidepost). Choose **Jump to peak** and **Play from here** to take the controls at that tick. A game built on macOS from your own recording supports `--capture take`. Open the resulting images and timings on the same page. They stay on your machine.

## Start from a working scene

[![A wooden bridge over the new canal at Cala Luma](web/covers/canal.jpg)](https://veyra-lang.github.io/veyra/cookbook/)

The [cookbook](https://veyra-lang.github.io/veyra/cookbook/) shows the running village beside the function that changes it. Try a canal, a courtyard or a terrace. Each edit comes with the whole program and a short task for an agent.

| Change | Open | What to check |
| --- | --- | --- |
| Make a jump easier | [Replay the landing](https://veyra-lang.github.io/veyra/cookbook/#jump-window) | Which button timings still clear the gap? |
| Keep a shadow under a ring | [Compare two frames](https://veyra-lang.github.io/veyra/cookbook/#lighting-occlusion) | Is the open floor still bright? |
| Train on a flight | [Teach the pilot](https://veyra-lang.github.io/veyra/cookbook/#pilot-learning) | Does it fly through the gates in a new wind? |
| Analyse local orders | [Open Ledger](https://veyra-lang.github.io/veyra/ledger/) | Which rows contributed to the answer? |
| Cap the particle pool | [Check a failed allocation](https://veyra-lang.github.io/veyra/cookbook/#storage-ceiling) | Did the old particles survive? |
| Discard an expired request | [Count queued calls](https://veyra-lang.github.io/veyra/cookbook/#queue-time) | Did an old request reach the handler? |

## Update 65,536 stars

```veyra
field stars[65_536] { x: real, vx: real }

pub kernel fn step(dt: real) {
    each star in stars {
        star.x += star.vx * dt
    }
}
```

The compiler lays out positions and velocities in two contiguous arrays. The WebAssembly loop updates four positions at once. The same source gives a browser a compute shader for the GPU. Use a regular `fn` for loops that depend on the previous row.

## Try it

[Open the playground](https://veyra-lang.github.io/veyra/lab/) to edit a program without installing anything. For a local project, use Node.js 22.18 or newer.

Check [npm availability](https://veyra-lang.github.io/veyra/install/) for your release. To try the examples immediately from a source checkout, use `npm ci --ignore-scripts` and `node src/cli.mjs run examples/pilot.vey`. For a published release these commands create a flight game, a working pilot, tests and a task for a coding assistant.

```sh
npm install @veyra-lang/veyra
npx veyra new courier --template game
cd courier
npm start
```

Open the printed address. Press Space to fly. See [the starter projects](https://veyra-lang.github.io/veyra/guide/first-project.html) for a service, a model and a block world. The [experiment library](https://veyra-lang.github.io/veyra/ideas/) adds 30 runnable studies with a suggested next change and a way to check it.

## Build a standalone executable

In the original project folder, save the following as `quote.vey`.

```veyra
pub fn main(units: int = 3) -> int = units * 14

test "four units" {
    assert main(4) == 56
}
```

```sh
npx veyra check quote.vey
npx veyra test quote.vey --both --coverage
npx veyra run quote.vey main 4
npx veyra build quote.vey -o quote.wasm
npx veyra build quote.vey --native -o quote
./quote 4
```

Both versions print `56`. A native build needs a local C compiler. The executable runs without Node.js or WebAssembly. Use `--lib -o quote.a` to generate an archive and C header.

## Shorten the edit cycle

```sh
npx veyra build quote.vey --size -o quote.wasm
npx veyra build quote.vey --watch --native -o quote
```

Watch mode keeps the Veyra compiler in memory across saves. An invalid edit leaves the previous file intact. [Compare two builds of one file](https://veyra-lang.github.io/veyra/lab/#lift/build) to see how optimisations affect compilation time, file size and the result.

To skip the cost of starting npm and loading the Node.js CLI on each build, create a local compiler once. On macOS or Linux, run these commands from the same directory.

```sh
npx veyra-boot --out build-tools
./build-tools/veyrac build quote.vey --metadata -o quote.wasm
npx veyra run quote.wasm
```

The last command prints `42`. The metadata records the default value of `units`. Pass `main 4` after the filename for `56`. The [compiler guide](https://veyra-lang.github.io/veyra/guide/compilation.html) explains which tasks need the host toolchain.

## Keep memory predictable

A [bounded collection](https://veyra-lang.github.io/veyra/guide/collections.html) has a logical length and a declared capacity. In this example the fourth reading evicts the oldest one. The label uses UTF-8 and stores at most 32 bytes.

```veyra
ring samples: int[3]

text label[32]

pub fn main() -> int {
    samples.clear()
    for n in 1..=4 {
        samples.push(n)
    }
    label.set("Oldest ")
    label.appendInt(samples.first())
    return samples.first()
}

test "sliding window" {
    assert main() == 2
    assert label.equals("Oldest 2")
}
```

Use `list` when dropping an item would be a mistake. `list queue: int[128]` allocates once. `list queue: int[] limit 8192` grows only when needed. `tryPush` reports a full list without changing it. Ask `veyra inspect` for the layout. Code that holds a JavaScript view into a growing buffer must reacquire it after a possible growth call.

## Packages

The [install page](https://veyra-lang.github.io/veyra/install/) builds an npm command and a `package.json` fragment for the modules you select. To change versions, [preview an update](https://veyra-lang.github.io/veyra/guide/upgrading.html) before writing any files.

| Name | What it provides |
| --- | --- |
| [@veyra-lang/veyra](src) | Compiler, runtime, native backend, formatter, test coverage, language server, snapshots, weights and voxel helpers |
| [@veyra-lang/mcp](packages/mcp) | Local [agent tools](https://veyra-lang.github.io/veyra/guide/mcp.html) for syntax, 34 starters, tests, traces, code review and input replay |
| [@veyra-lang/engine](packages/engine) | Fixed-step simulation, replay, physics and a WebGL 2 renderer with editable terrain |
| [@veyra-lang/studio](packages/studio) | Scene editor, playable HTML export and command-line builds |
| [@veyra-lang/build](packages/build) | Web development server, hot updates and static production builds |
| [@veyra-lang/shader](packages/shader) | Emit a GLSL function for WebGL 2 from checked Veyra |
| [@veyra-lang/relay](packages/relay) | Binary RPC, WebRTC rooms, worker hosts and a local WebSocket server |
| [@veyra-lang/typescript](packages/typescript) | `tsv`, `veyra-tsc`, a Veyra frontend for small TS modules, a Node loader and an esbuild plugin |
| [@veyra-lang/vite](packages/vite) | Import `.vey` in Vite and compile annotated numeric loops |
| [@veyra-lang/net](packages/net) | Fixed binary records, connected channels and bounded prediction and replay, and a TCP, UDP, WebSocket and HTTP loopback test |
| [@veyra-lang/react](packages/react) | React hooks, a virtual list, a canvas chart with a data table and an independent experimental JSX renderer |
| [@veyra-lang/tools](packages/tools) | Ten precompiled tools for data, search, graphics and profiling |

The [workshop](https://veyra-lang.github.io/veyra/workshop/) shows how to use each tool. The [TypeScript guide](https://veyra-lang.github.io/veyra/guide/typescript.html) distinguishes the small Veyra checker from the official compiler used for full project semantics. The independent DOM renderer covers a subset of React-style components. Existing React applications can use the bindings with React DOM.

## How this repository is built

The compiler produces WebAssembly directly and generates C11 for native builds. Once linked, a native program runs without a browser or a JavaScript runtime. A browser supplies rendering, input, storage and network access. The old implementation under [tests/reference](tests/reference/) is a differential test fixture. It is absent from both the runtime and the npm package.

| Directory | What to read |
| --- | --- |
| [compiler](compiler) | Pinned compiler sources and the JavaScript adapter for WebAssembly. `npm run check:language` verifies the [source lock](language.lock.json). |
| [src](src) | Runtime bindings, command-line tools, formatting and language services |
| [game](game) and [gallery](gallery) | Veyra simulation code alongside its browser controls and rendering |
| [packages](packages) | The TypeScript frontend in Veyra, kernels and host bindings |
| [manual](manual) and [web](web) | Guides, runnable examples and the site |

GitHub's [language chart](https://github.com/github-linguist/linguist/blob/main/docs/overrides.md) omits extensions outside its language catalogue. Run `node tools/source-count.mjs` to count Veyra, JavaScript and TypeScript bytes per directory, excluding build output, dependencies and generated sources.

## A reproducible preview

The [120-task comparison](https://veyra-lang.github.io/veyra/benchmarks/) records raw samples, inputs, source and both wins and losses. Use the target switch to separate native and WebAssembly timings. [Count bits in this browser](https://veyra-lang.github.io/veyra/benchmarks/bits.html) to see how much the result changes when Rust uses explicit vector instructions. A separate [compilation experiment](https://veyra-lang.github.io/veyra/benchmarks/compile.html) measures how long it takes to produce the code.

To work from the [source checkout](https://github.com/veyra-lang/labs), install dependencies with `npm ci` and run `npm test`. `npm run build` regenerates the playable pages and documentation from the checked-in evidence. `npm start` serves the site on the loopback interface. The full benchmark build additionally needs Rust with the wasm32-unknown-unknown target, Zig, Go, Python 3 and a C/C++ toolchain.

Use [the editor and assistant guide](https://veyra-lang.github.io/veyra/guide/assistants.html) for the VS Code package and machine-readable diagnostics. Read the [security notes](https://veyra-lang.github.io/veyra/guide/security.html) before running user-supplied code. This is a preview release. Archive formats, compiler APIs and language syntax may change.

The [separate renderer comparison](https://veyra-lang.github.io/veyra/benchmarks/dom.html) measures nine list updates in Chromium and WebKit. It records both the cost and the number of moved elements. [Follow a particle burst](https://veyra-lang.github.io/veyra/benchmarks/pools.html) across ten runtimes, then compare how sixteen memory models handle growth, sharing and invalidation. The [memory report](results/memory.json) measures thirteen stress workloads and separates buffer capacity from process memory.

## Design constraints

A browser tab can be a physics engine, an image editor, a recording studio and the place where a model learns from a drawing. It may have to do all four on a phone the user bought five years ago. A faster laptop, a larger server and a permanent connection all cost somebody money.

Veyra starts with three questions. What data has to exist? Which work can run together? What has to cross the boundary between the program and the machine running it?

* **Make storage visible.** A million flags use 125,000 bytes of data. Declared alone, their buffer takes 125,008 bytes after alignment, which fits in two WebAssembly pages (131,072 bytes). A voxel material can fit in one byte. The compiler reports the layout before the program runs.
* **Keep the loop close to the data.** Independent rows can use SIMD. A tensor operation can check its dimensions at build time. An edit to one block should leave distant chunks alone.
* **Let the host choose where to run.** Test the calculation in a browser. Reuse it in a native tool. Send suitable work to WebGPU when the savings cover the transfer.

Those choices have costs. Fixed capacities trade flexibility for predictable allocation. A renderer still needs its own resources. A small input can finish on the CPU before a GPU command reaches the front of the queue. That's why the examples include measurements and competing implementations.

## The wind between the islands

*Veyra* (VAY-rah) is a made-up name. This is the story we gave it.

On the first island, the miller used to send a boy uphill every morning to see which way the weather vane was pointing. One still morning the boy came running back too early.

“West wind,” he said.

“You never made it to the top.”

“I saw the mill on the next island turn. Then the one beyond it. Then all the way down the valley.”

The islanders called that wind *Veyra*. You could tell where it was going by watching a hundred sails turn together.

## Licence

Veyra is open source under the [MIT License](LICENSE). Third-party libraries and fonts keep their own licences.
