# Build a web app without losing your place

Try [the live scorekeeper](https://veyra-lang.github.io/veyra/builder/). Click twice to get six points. Change `units * 3` to `units * 7` in `score.vey` and apply the edit. The score stays at six. One more click brings it to thirteen.

That small experiment uses hot module replacement, often shortened to HMR. A module is one piece of a program, usually a file. When you save a file, Veyra Build tries to replace the affected pieces while the rest of the page keeps running.

## Run the same project locally

In an npm project with Node.js 22.18 or newer, add the development server and bundler. npm installs the matching compiler automatically.

```sh
npm install -D @veyra-lang/build
```

Install on each target system so npm can select the right esbuild binary. Copy the project sources between macOS, Linux and Windows and reinstall dependencies there. Use forward slashes in browser imports such as `./score.vey`. The local web workflow does not use a C compiler or the POSIX `veyrac` driver.

```sh
npx veyra-build init scorekeeper
npx veyra-build dev scorekeeper
```

Open the address printed by the server, usually `http://127.0.0.1:5173/`. Use `--port 0` to request a free port. Leave the command running while editing. If you downloaded the project from the editor, unpack the archive and skip the initialization step.

From the [source checkout](https://github.com/veyra-lang/veyra), install dependencies with `npm ci`. The equivalent commands are available directly.

```sh
node packages/build/cli.mjs init scorekeeper
node packages/build/cli.mjs dev scorekeeper
```

## Where does the score live?

Look in `scorekeeper/score.vey`.

```veyra
state points = 0

pub fn add(units: int) -> int {
    points += units * 3
    return points
}

pub fn current() -> int = points
```

The mutable variable `points` lives in the WebAssembly instance. The number of clicks lives in `main.ts`. The two numbers change independently. Open `settings.ts` to change the title or the number of units per click. Change `--accent` in `style.css` to try another colour.

A Veyra import gives the application a default instance. The optional `create` helper gives each player a separate one.

```ts
import first, { create } from './score.vey'

const second = create()
first.add(2)
console.log(first.current()) // 6
console.log(second.current()) // 0
```

These functions use [raw WebAssembly exports](wasm.md). Pass every argument, including parameters that have default values in Veyra. Booleans cross the boundary as numbers. A zero argument reads as `false`, and any other 32-bit integer reads as `true`. A boolean result is always `0` or `1`.

## Decide how a change reaches the page

A dependency is a file another module imports. The graph records imports in both directions. The server can follow the reverse links from a changed dependency back to every file that needs its results. The browser uses the same [graph written in Veyra](https://github.com/veyra-lang/labs/blob/main/packages/build/graph.vey) to decide where the update can stop.

The example below accepts the new score module, then redraws with its current value.

```js
import initial from './score.vey'

let score = initial
const label = document.querySelector('#score')
function render() {
  label.textContent = String(score.current())
}

if (import.meta.hot) {
  import.meta.hot.accept('./score.vey', next => {
    score = next.default
    render()
  })
}
render()
```

Write the path exactly as it appears in the import. The handler gets the newly loaded module. For an array of accepted paths, the callback receives an array in the same order. Entries that did not change are `undefined`.

Use `accept()` without a path on a module that can safely run again. Save just the data you want to retain. Remove old listeners before the replacement registers its own.

```js
const button = document.querySelector('#add')
let taps = import.meta.hot?.data.taps ?? 0

function count() {
  taps += 1
}
button.addEventListener('click', count)

if (import.meta.hot) {
  import.meta.hot.accept()
  import.meta.hot.dispose(data => {
    data.taps = taps
    button.removeEventListener('click', count)
  })
}
```

Use `prune(callback)` to clean up a module that leaves the graph. Use `invalidate(reason)` when a replacement needs a new page. This API follows [Vite’s hot update conventions](https://vite.dev/guide/api-hmr.html). Framework-specific features such as preserving a React component tree require separate integration.

## When a page reloads

The default Veyra instance can keep its linear memory and mutable globals when the storage layout still matches. The development adapter checks the names, types, sizes and offsets in the layout. A growing list can keep its capacity and elements across an edit. A decimal integer retains its live value while its next operation uses the edited code's literals. For example, after `total += 111n` has changed five into 116, replacing that statement with `total += 222n` gives 338 on the next call.

The adapter permits up to 16 MiB of linear memory per hot snapshot. Changing a buffer length, introducing a state variable, switching random stream algorithms or exceeding that limit restarts the page. The application manages extra instances it created itself.

The page reloads when the HTML changes, an update reaches an entry without a handler, or the planner cannot safely order a cycle. The same applies when a different file starts serving an entry URL. For example, a script can request `main.js` and initially use `main.ts`. Adding `main.js` switches to the new file. Removing it brings back the TypeScript file. A save while the page is still connecting triggers a fresh load if the page has missed that revision. A syntax error leaves the previous successful revision available. Read the file, line and column in the error panel, fix the source and save again.

## Make the production files

```sh
npx veyra-build build scorekeeper
```

Serve `scorekeeper/dist/` over HTTP. The HTML refers to the generated scripts, stylesheets and assets with relative paths. You can place the folder under a site prefix. Keep the hidden build record in your local output directory. It tells later builds which files they own. A manually modified output will stop a conflicting write.

For a new `dist` folder next to the source files, the builder prepares the entire site in a private directory. It renames that directory into place after generating all files. In an existing output folder it checks the build record and file contents, writes the assets before switching the HTML, then removes obsolete generated files. These updates replace individual files. Keep one writer per output directory and use a separate deployment step if you need to switch an entire live site at once.

Use `--no-minify` for readable output or `--sourcemap` for source maps. Veyra Build uses [esbuild](https://esbuild.github.io/api/) to transform JavaScript, TypeScript and JSX, bundle CSS and produce the application code. The JSX default uses the automatic React runtime. Install the selected runtime in the project. Run a TypeScript checker separately for type errors. The generated example includes its own type declarations.

The current server handles one HTML entry and literal module paths. Move inline scripts to module files and import local CSS directly. Use trusted code and dependencies. Keep the development server on the local machine and deploy the production output.

## Rebuild several times from a script

Save this as `repeat.mjs` next to the `scorekeeper` folder. Run `node repeat.mjs` in the project where you installed the builder.

```js
import { createBuilder } from '@veyra-lang/build'

const project = createBuilder({ root: 'scorekeeper' })
try {
  const first = await project.rebuild()
  const next = await project.rebuild()
  console.log(first.veyra.compiled, next.veyra.reused)
  console.log(project.affected(['score.vey']))
} finally {
  await project.close()
}
```

With the starter project, the first line prints `1 1`. The first call compiles `score.vey`. The second rereads it and reuses the generated module because the name and the complete source still match. The next line lists `score.vey`, `main.ts` and `index.html`. Editing the score calculation can affect all three.

The project keeps at most 128 compiled Veyra modules and budgets 8 MiB for their strings. `next.veyra.retainedBytes` estimates this part of memory at two bytes per UTF-16 code unit. The compiler, JavaScript objects and esbuild consume additional memory. Every rebuild still resolves imports, checks the graph and validates the output. Closing the project releases its reusable state. A single call to `build()` starts with an empty cache.

## How the builder reads HTML

A small [Veyra program](https://github.com/veyra-lang/labs/blob/main/packages/build/markup.vey) reads simple pages with an explicit document type, `html`, `head` and `body`, balanced tags and quoted attributes. It records the positions of text that the builder may need to change. Comments, HTML entities, unquoted attributes, unusual nesting and pages outside its fixed limits go through [parse5](https://parse5.js.org/) in full. You can use those features without picking a parser. Both paths apply the same file and URL checks.

## What the online editor does

The editor runs the Veyra graph, a WebAssembly compiler and a small TypeScript checker in the tab. It previews the scorekeeper’s fixed interface, with one integer score and two settings. It accepts simple style rules. The download contains the saved project files, including your most recent successful edits. The complete development server runs locally.

For the measured wait between a file change and the browser update, see [the build-time comparison](https://veyra-lang.github.io/veyra/builder/#times). The page also compares production builds. See [Veyra compilation time](compilation.md) to measure the language compiler separately.
