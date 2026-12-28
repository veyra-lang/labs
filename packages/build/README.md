# Veyra Build

A local development server and static web builder for Veyra, JavaScript, TypeScript, JSX, CSS and assets. The Veyra import graph decides which modules can be replaced while a page is running. The server serves the last working revision after a failed edit.

## Start a project

Use Node.js 22.18 or newer. From a project with `@veyra-lang/build` installed, run the following commands. For a source checkout, use `node packages/build/cli.mjs` wherever the examples use `npx veyra-build`.

```sh
npx veyra-build init scorekeeper
npx veyra-build dev scorekeeper
```

Open the displayed loopback address. Click twice to reach six points. In `scorekeeper/score.vey`, change the multiplier from 3 to 7, save and click again. The total should become 13. The count of clicks lives in TypeScript. The total lives in Veyra.

```sh
npx veyra-build build scorekeeper
```

Serve the contents of `scorekeeper/dist/` over HTTP. The output uses relative asset paths, so the folder can sit below a site prefix. The build writes a hidden ownership record to protect unrelated files on subsequent runs. Generated files with local changes require attention before they can be replaced.

## Project format

- Start at `index.html`. Reference local scripts using `<script type="module" src="./main.ts"></script>`. HTML stylesheet links, local icons, image sources and other supported media are fingerprinted for production.
- Import ordinary local JavaScript, TypeScript, JSX, TSX, JSON, CSS, image and font files. Package imports resolve from the project. JSX uses the automatic React runtime unless configured otherwise. Install the selected JSX runtime in the project.
- Import a Veyra file as `import model from './model.vey'`. The default export contains raw WebAssembly exports. Supply all arguments. A function can also be imported by name. Use the named `create` helper to instantiate independent storage. A Veyra function named `create` remains accessible on the default export.
- Transpilation removes TypeScript syntax. Run a TypeScript checker separately for project semantics. The example includes declarations and a `tsconfig.json` file.

## Hot module replacement

```ts
import initial from './score.vey'
let score = initial

if (import.meta.hot) {
  import.meta.hot.accept('./score.vey', next => {
    score = next.default
    render(score.current())
  })
}
```

Accept a dependency using its exact import spelling. Pass an array of names to receive an array of updated namespaces, with `undefined` for unchanged members. Call `accept()` on a module that can re-execute itself. `dispose(data)` saves state and removes listeners before replacement. `prune(data)` cleans up a retired module. `invalidate(reason)` requests a full reload. A changed entry without a handler and an unresolved cycle both reload the page. A different file taking over an HTML entry URL also reloads the document. For example, a new `main.js` takes precedence over its earlier `main.ts` fallback. The page checks the server identity and revision at connection time to catch edits saved during loading.

The Veyra adapter restores the default instance's memory and mutable globals when the declared layout is unchanged. Growable collections retain their capacity and contents. Decimal variables retain their current values while replacement code supplies its own numeric literals. A changed storage layout, different random stream algorithm or more than 16 MiB of live linear memory requests a full reload. Independently created instances remain the application's responsibility. Importing CSS from JavaScript updates a style element. HTML stylesheet links swap after the replacement sheet loads.

## Programmatic interface

```js
import { createBuilder, createServer } from '@veyra-lang/build'

const server = await createServer({ root: 'scorekeeper', port: 0 })
console.log(server.url)
await server.close()

const project = createBuilder({ root: 'scorekeeper', sourcemap: true })
try {
  const result = await project.rebuild()
  console.log(result.files, project.affected(['score.vey']))
  // Reuse the same compiler context after an edit.
  const next = await project.rebuild()
  console.log(next.veyra.compiled, next.veyra.reused, next.veyra.retainedBytes)
} finally {
  await project.close()
}
```

For a single production build, import `build` and call `await build({ root: 'scorekeeper' })`. Each call starts a new build with an empty module cache.

A retained builder rereads every imported Veyra file. It reuses generated JavaScript only for the same project-relative name and identical source. The cache holds at most 128 adapters and an estimated 8 MiB of strings. `retainedBytes` counts two bytes per UTF-16 code unit in file names, sources and generated code. It excludes object overhead, esbuild and the compiler. Closing the builder clears the cache. Use [the types](index.d.mts) for available settings, events and graph operations.

## Boundaries

The first version uses one HTML entry and literal module paths. Move inline modules into files. Use local CSS files and direct image imports. HTML source sets, package CSS imported from JavaScript in development, custom resolution aliases, server rendering, framework-specific state preservation and arbitrary plugin compatibility are outside this preview. A self-accepting React entry still owns its component lifecycle.

The server listens on `127.0.0.1` and serves the project graph. Run trusted projects and dependencies. A development server can execute application code in the browser. Serve the static output for deployment.

[graph.vey](graph.vey) maintains forward imports, reverse edges, reusable slots, update boundaries and dependency ordering. Node.js provides files, watching and HTTP. [esbuild](https://esbuild.github.io/api/) transforms TypeScript and JSX, prepares shared package chunks, bundles CSS and produces the production bundles. [markup.vey](markup.vey) reads positions from simple, balanced HTML documents with quoted attributes. Any uncertain input, including a comment or character reference, goes in full to [parse5](https://parse5.js.org/interfaces/parse5.ParserOptions.html). Both paths use the same URL resolver, diagnostics and output checks. [es-module-lexer](https://github.com/guybedford/es-module-lexer) locates JavaScript imports. The update API follows familiar [Vite conventions](https://vite.dev/guide/api-hmr.html). Veyra Build is an independent preview with a smaller feature set.

## Installed tools

The package includes the Veyra sources and WebAssembly binaries for the graph and HTML scanner. npm installs esbuild and its platform binary, parse5 and es-module-lexer separately. These tools use the MIT licence. The entities library installed by parse5 uses the BSD 2-Clause licence. The installed licence files are `esbuild/LICENSE.md`, `parse5/LICENSE`, `es-module-lexer/LICENSE` and `entities/LICENSE`. The benchmark competitors are separate development installations.
