# Find the right source file

Start with [the pilot](https://github.com/veyra-lang/labs/blob/main/examples/pilot.vey). It records a flight, trains the controller’s model and runs the race. A second [Veyra program](https://github.com/veyra-lang/labs/blob/main/web/site/pilot-art.vey) constructs the islands, gates and planes. The [browser adapter](https://github.com/veyra-lang/labs/blob/main/web/site/pilot.mjs) connects user input and the canvas. The [browser test](https://github.com/veyra-lang/labs/blob/main/tools/mill-test.mjs) replays the same inputs in the playground.

Change the learning rule and the test in one commit. A reader can then check out that revision and get the matching compiler, program, renderer and test.

## Map of the source tree

| If you want to change… | Start here | Check your change with |
| --- | --- | --- |
| The meaning of an expression | [Expression analysis](https://github.com/veyra-lang/veyra/blob/main/compiler/engine/expressions.vey) | `make test` in the language repository |
| The standalone compiler | [Veyra compiler sources](https://github.com/veyra-lang/veyra/tree/main/compiler/engine) | `make verify` in the language repository |
| The visual game editor | [Studio](https://github.com/veyra-lang/engine/tree/main/web/studio) and [the engine](https://github.com/veyra-lang/engine/tree/main/packages/engine) | `npm run build:studio` and `npm test` in Engine |
| A build target | [WebAssembly](https://github.com/veyra-lang/veyra/blob/main/compiler/engine/wasm.vey), [native](https://github.com/veyra-lang/veyra/blob/main/compiler/engine/c.vey) or [WebGPU](https://github.com/veyra-lang/veyra/blob/main/compiler/engine/wgsl.vey) | `make verify`, `make test` and an example on that target in the language repository |
| Integration with another tool | [Installable packages](https://github.com/veyra-lang/labs/tree/main/packages) and [manifests](https://github.com/veyra-lang/labs/blob/main/tools/npm/manifests.mjs) | `npm run check:layout` and `npm run test:packages -- --online` |
| Editing support | [Extension](https://github.com/veyra-lang/labs/tree/main/editor) and [language service](https://github.com/veyra-lang/labs/blob/main/src/language-service.mjs) | `npm test` |
| A small standalone program | [Examples](https://github.com/veyra-lang/labs/tree/main/examples) | `node src/cli.mjs test examples/mill.vey --both` |
| Game rules, drawing or input | [Demos](https://github.com/veyra-lang/labs/tree/main/gallery) or [flight game](https://github.com/veyra-lang/labs/tree/main/game) | `npm run build` and the browser tests |
| A performance claim | [Workloads](https://github.com/veyra-lang/labs/tree/main/bench) and [recorded inputs and results](https://github.com/veyra-lang/labs/tree/main/results) | `npm run test:atlas` |
| A chapter or a code listing | [English source](https://github.com/veyra-lang/labs/tree/main/manual) and [site](https://github.com/veyra-lang/labs/tree/main/web) | `npm run test:docs` and `npm run test:links` after a build |

## Where a change belongs

Start a compiler change in [veyra-lang/veyra](https://github.com/veyra-lang/veyra). The repository builds from a C11 starting compiler without Node.js, npm or an internet connection. Tests use the language's own command. Keep new syntax, diagnostics, a runnable example and a failing regression test together. Follow the [compiler contribution guide](https://github.com/veyra-lang/veyra/blob/main/CONTRIBUTING.md).

Use [veyra-lang/engine](https://github.com/veyra-lang/engine) for the renderer, character systems, game export and Studio. Follow the [Engine contribution guide](https://github.com/veyra-lang/engine/blob/main/CONTRIBUTING.md). The [Engine snapshot](https://github.com/veyra-lang/labs/blob/main/engine.lock.json) lets Labs package that exact version. Check a local release with `python3 -B tools/engine.py --from ../engine` from the Labs directory.

Use [veyra-lang/labs](https://github.com/veyra-lang/labs) for the language website, VS Code extension, benchmark drivers and npm integrations. These projects have browser dependencies. A pinned copy of the compiler lets a Labs checkout and the packaged developer tools work offline. The archive of earlier optimisations lives in the test fixtures.

`npm run check:language` verifies the source snapshot and the packaged compiler against [language.lock.json](https://github.com/veyra-lang/labs/blob/main/language.lock.json). To check a specific checkout compare from the Labs directory with `python3 tools/language.py --from ../veyra`. The script compares the files stored by Git, including the C starting compiler, host drivers, Veyra modules, library and notices. Only a library path and a verification comment use different directory names. After a deliberate source upgrade, adding `--pin` repeats the native bootstrap, checks the WebAssembly bytes against Labs and records the reviewed revision.

## Package boundaries

Use `npm run check:layout` to inspect imports and package versions. The checker rejects cycles and imports across private package boundaries. A React application can install the bindings independently from the TypeScript tools. The Vite plugin uses both the TypeScript package and the compiler. Package tests also exercise files loaded at run time.

## How a page gets published

The [main branch](https://github.com/veyra-lang/labs/tree/main) contains sources and build inputs. Recorded footage, cover images, extension binaries and previously published package kits are under `web/static`. This keeps local builds independent of the production server. The build writes to an ignored `docs/` directory. The [gh-pages branch](https://github.com/veyra-lang/veyra/tree/gh-pages) contains just the published site.

Run the following checks after committing a candidate.

```sh
npm run check:pages
git remote add language https://github.com/veyra-lang/veyra.git
git fetch language gh-pages
python3 tools/pages.py --prepare
```

Add the language remote only on the first run. The first command builds the latest local commit in a temporary directory. Add `-- --offline` when the npm cache is warm. The last command builds and checks the site again and prepares a local Pages commit. Its parent is the last published revision. The script compares the old versioned downloads by Git object ID. If any of those bytes changed, the release stops. An unchanged build produces no commit.

Review the reported diff, then push the prepared commit using the printed command. Publishing never needs a force push. If another release won the race, fetch it and rebuild. Verify the [deployment](https://github.com/veyra-lang/veyra/actions) and test the public URLs before announcing a release. See the [GitHub Pages publishing guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) for the branch and root-folder settings.
