# Start with a moving particle

Veyra is an AI-native programming language for browser games and real-time applications. You can [race a pilot trained on your own flight](https://veyra-lang.github.io/veyra/#teach), [train an autopilot](https://veyra-lang.github.io/veyra/games/skyline-rush/?campaign=0) or [build a voxel bridge](https://veyra-lang.github.io/veyra/games/skyloam/) before installing anything.

A Veyra program describes the rules, storage and calculations. The host supplies the window, files and network connections. If you work with a coding agent, give it the [short reference](https://veyra-lang.github.io/veyra/primer.txt) and a test for the behaviour you want. The [assistant guide](assistants.md) explains how to check the code it returns.

This is the 0.2 preview. Start with a function that you can check against the current implementation in your application. Measure the cost of moving its inputs as well as running the function.

For a complete project, start with [a game or a local service](first-project.md). You can also [edit a level in Studio](studio.md) or [inspect a model as it learns](trace.md).

## The first minute

Open the [playground](https://veyra-lang.github.io/veyra/lab/) or use Node.js 22.18 or later. These examples use a local installation. The compiler emits WebAssembly itself. A native executable additionally needs a C compiler and system linker.

```sh
npm install @veyra-lang/veyra
npx veyra --version
```

Before installing, check the [published versions](https://veyra-lang.github.io/veyra/install/). If the preview package is pending, open the Playground above or clone [Veyra Labs](https://github.com/veyra-lang/labs). From the repository root, run `npm ci` and substitute `node src/cli.mjs` for `npx veyra` in the examples. For native builds, the [standalone compiler](https://github.com/veyra-lang/veyra/releases) also works without Node.js.

Choose packages on the [install page](https://veyra-lang.github.io/veyra/install/) to get one npm command or the matching entries for your `package.json`. To move an existing project to a new version, [preview the update](upgrading.md) first.

Save the following program as `flight.vey`. It moves three bodies by a quarter of a second and returns the position of the last one.

```veyra
field bodies[3] { x: real, vx: real }

pub fn advance(dt: real = 250ms) {
    each body in bodies {
        body.x += body.vx * dt
    }
}

pub fn main() -> real {
    bodies[2].vx = 8.0
    advance()
    return bodies[2].x
}

test "distance equals speed times time" {
    assert main() == 2.0
    advance(500ms)
    assert bodies[2].x == 6.0
}
```

```sh
npx veyra check flight.vey
npx veyra test flight.vey
npx veyra run flight.vey
npx veyra build flight.vey -o flight.wasm
npx veyra build flight.vey --native -o flight
./flight
```

Both runs print `2`. A call to `main` on the same live instance a second time returns `4`. The velocity is assigned again, but the position was already two. Use independent instances or an explicit reset when running separate simulations.

## Three decisions worth knowing

**A record reads like a row and occupies columns.** The compiler gives `x` and `vx` separate contiguous storage. JavaScript gets typed views into those columns. A renderer can upload positions without reading velocities. The example uses only three rows. Increase it to 65,539 to see vector groups of four and a tail of three in an eligible loop.

**A declaration can describe a whole data structure.** The declaration `world Land[64,32,64] chunk 16 { air, rock }` defines a byte grid, a dirty set and operations for ray traversal and meshing. The compiler generates ordinary checked Veyra for those operations. The game loop can ask which chunks changed.

**The computer running the program can change.** Build a Wasm module for a browser, a native executable for a batch job or a static library for another engine. Mark a suitable operation `kernel fn` to emit a WebGPU shader as well. Choose a device at the call site and include transfers in measurements.

## Choose a path

| Goal                        | Start here                                                      | Try it                                                     |
| --------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------- |
| Learn the language          | [Expressions and functions](language.md)                        | [Small examples](https://veyra-lang.github.io/veyra/lab/)  |
| Embed a calculation         | [WebAssembly](wasm.md)                                          | [TypeScript](typescript.md)                                |
| Build and replay a 2D game  | [Play in Studio](game-editor.md)                                | [Build a desktop game](desktop.md)                         |
| Ship a command-line tool    | [Native code](native.md)                                        | [Command reference](cli.md)                                |
| Choose a game workflow      | [Compare engines](https://veyra-lang.github.io/engine/compare/) | [Build a game for your platform](ports.md)                 |
| Make a game                 | [Visual editor](studio.md)                                      | [Time and state](games.md)                                 |
| Sculpt terrain              | [Voxel grids](voxels.md)                                        | [Rock surfaces](volume.md)                                 |
| Build a web project         | [Dev server and production builds](builder.md)                  | [Hot updates](https://veyra-lang.github.io/veyra/builder/) |
| Host a meeting              | [Peer connections and RPC](relay.md)                            | [Join a room](https://veyra-lang.github.io/veyra/meet/)    |
| Check an assistant's change | [A first project](first-project.md)                             | [Visual traces](trace.md)                                  |
| Work with precise counts    | [Exact integers](big.md)                                        | [Number formats](numbers.md)                               |
| Train a network             | [Tensors](tensors.md)                                           | [Learning from examples](learning.md)                      |
| Update an interface         | [React](react.md)                                               | [Ten modules](tools.md)                                    |
| Investigate a failure       | [Debugging](debugging.md)                                       | [Editor and AI tools](assistants.md)                       |
| Evaluate adoption           | [Capabilities](capabilities.md)                                 | [Performance](performance.md) and [security](security.md)  |

## Where it fits

A web application benefits when a small, well-defined part of its work dominates an interaction. For example, an image editor can pass decoded pixels into one buffer, register a frame stack and then draw the result. Calling across the language boundary for each pixel would erase much of that benefit.

Use [lists, rings and UTF-8 text](collections.md) with a fixed capacity or reserve additional space on demand up to a limit. Use platform libraries for unbounded storage, TLS, databases and UI controls. Veyra 0.2 has no general object heap, garbage collector, promises, OS thread library or built-in package resolver. A package can supply these services through its host.

## Why now

The device receiving a page might also be the machine training a model, drawing a city and mixing audio. Each copy of a million positions spends memory bandwidth and battery. Each extra server pass spends time and money. A newer device is an expensive default requirement.

Veyra lets the author choose the representation, see its cost before allocation and keep repeated work close to the data. A million Boolean values fit in 125,000 bytes of packed bits before alignment. Ask the compiler for the layout, then measure how much time you spend moving those bytes between the CPU and the GPU.
