# Web builds and live edits

Run the following commands in the repository root with Node.js 22.18 or newer, installed development dependencies and the Chromium build for Playwright. Setup installs the pinned comparison tools into `.tmp/builder-tools`. Their installation and the generation of inputs are outside every timer.

```sh
npm ci
npx playwright-core install chromium
node bench/builder/setup.mjs
node bench/builder/run.mjs
node bench/builder/verify.mjs
```

Use `--quick` for one round, with its own output under `.tmp/`. The normal run writes [results/builder.json](../../results/builder.json). `node tools/builder-test.mjs` additionally checks the development server and nested production paths in Chromium, WebKit and Firefox. After building the site, `node tools/builder-page.mjs` checks the downloadable editor project in the same engines.

Use `node bench/compile/impact.mjs` before scheduling another run. It identifies changes to the builder implementation, the comparison harness and the compiler files used by the browser example. Pass `--json --check` to require both build-time reports to describe the current sources. See [the impact checker](../compile/README.md#check-the-impact-of-an-edit).

## Scope

All tools receive identical plain JavaScript modules and one HTML document. Each output must contain a working HTML entry and a browser module. We use production builds with no minification or source maps. Veyra Build and Vite handle HTML natively. For the other tools, a small adapter writes the source HTML with the new entry URL. This comparison excludes framework compilation and optional plugins.

- **Checkout total** computes five invoices with three modules.
- **Veyra compiler** takes the browser import closure of `src/index.mjs` at the start of the run. The browser then compiles a Veyra program and checks seven answers outside the build timer. The report stores per-file hashes for the captured sources.
- **256 channels** is a synthetic dependency graph with 274 modules. Sixteen groups apply 256 channel transforms using a shared helper. All 256 answers must survive bundling and match the reference.

The source is in [cases.mjs](cases.mjs). Versions are pinned in [versions.mjs](versions.mjs). The [driver](driver.mjs) uses the [Vite JavaScript API](https://vite.dev/guide/api-javascript.html), [webpack Node interface](https://webpack.js.org/api/node/), [Rspack compiler](https://rspack.rs/api/javascript-api/compiler), [Rolldown build function](https://rolldown.rs/reference/Function.build) and [esbuild API](https://esbuild.github.io/api/). Veyra Build uses esbuild for transpilation and production bundling. Its import planner and development runtime are additional work. The direct esbuild row measures the underlying tool with the same project inputs.

## Clocks

Six rounds rotate the first tool and balance each position. Every tool receives an isolated source directory. The output directory is removed outside the timer before each call. Every result is served under a unique local URL and loaded in Chromium with caching disabled. The browser must return the expected array and render its exact text. This includes all 144 priming calls. `540` is the count of verified pages. The charts use the 396 measured builds.

| Series | Start | End |
| --- | --- | --- |
| New process | Immediately before spawning Node | Successful exit after file writes |
| Repeat | Production API call in a primed worker | API completion after file writes |
| One file changed | Production API call after changing one imported module | Same as repeat |
| Retained context | A rebuild on the existing Veyra Build or esbuild context | Rebuild completion after file writes |

The first three rows compare six tools. The fourth is a separate two-tool experiment. For a repeated one-shot call the process and imported libraries stay alive. Each call creates a new production build. These calls do not measure a development server. Initial operating-system caches are uncontrolled. The median is taken over all six timed rounds, without trimming outliers.

## Verify the HTML and Veyra paths separately

```sh
node tools/builder-kernels.mjs --check
node bench/builder/markup-check.mjs
node tools/builder-markup-test.mjs
node bench/builder/session.mjs --json
```

The first command runs tests written in Veyra and checks the packed graph and HTML scanner against fresh compilation. The next compares every accepted template against parse5 at each tag, attribute, edit span and head insertion point. It also checks that malformed, ambiguous and over-limit cases delegate. The browser check needs Playwright Chromium, WebKit and Firefox. It repeats the accepted cases with each browser’s built-in HTML parser in an offline context. Pass `--quick` for the shorter browser set.

The scanner accepts explicit, balanced documents with quoted attributes, a small vocabulary of tags and no comments or character references. Its limits are 65,536 UTF-16 code units, 32 element levels, 16 attributes per tag and 8,192 words of recorded spans. An unsupported document goes in full to parse5. The same resolver, diagnostic and writer code runs on both paths. The shared benchmark's ordinary HTML template and the starter both fit the scanner. Other projects may pay the cost of loading parse5 during the first build.

The last command checks a separate TypeScript project importing the real `traffic`, `current` and `radar` Veyra examples. A single process uses default minification and retains each output directory. In 12 alternating rounds it compares a new one-shot API call with a retained builder. Both run the same three cases per round. Inputs stay fixed, a TypeScript constant changes, then a burst size in the Veyra traffic model changes its computed answer. Two initial builds are checked and excluded from medians. All 74 builds must have matching file digests within their pair. The harness imports each generated module in Node after the timer and verifies four values. `--json` includes every sample, digest and adapter count. This diagnostic intentionally stays separate from the six-tool browser comparison.

## Live replacement

[The update harness](live.mjs) starts two loopback development servers with their normal file watching. It opens the same two-module counter in Chromium and clicks once. A priming edit verifies that the page is listening. Each timed edit starts immediately before writing the imported rule file. The timer stops at a browser acknowledgement after the text node has changed. This includes the file watcher, server, transport, browser update and automation callback. The next painted frame can come later.

The test requires the same document, one surviving click and the expected new points after every edit. Each tool takes the first position in half of the 24 rounds per cadence. Rapid saves follow the previous acknowledgement. Paced saves wait 250 milliseconds before each timed save. The target tab is brought to the front and checked for visibility before starting the timer.

Live timings are especially sensitive to the host filesystem, watcher defaults and scheduling. Use the complete samples and their spread before generalizing to another machine. The page shows the median and the nearest-rank 90th percentile.
