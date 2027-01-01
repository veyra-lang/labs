# Reproducing the measurements

- [Twelve game workloads](heldout/README.md) compare identical Wasm and JavaScript inputs across three compiler revisions. Recheck the original binaries with `node bench/heldout/verify.mjs`.
- [Sixteen further tasks](independent/README.md) compare both Veyra profiles with C++, Rust and JavaScript over three streams on Node 22 and 25. Check all series with `node bench/independent/verify.mjs`.
- [Atlas](atlas/README.md) contains the 120 algorithms and their independent checks. The suite compares native and Wasm targets separately.
- [Bit counting](idioms/README.md) compares one Veyra loop with four Rust implementations. Run `npm run bench:bits` for the Node recording.
- `npm run bench:compiler` measures standalone Veyra and Rust builds. `node bench/compile/corpus.mjs --native` also exercises the language implementation on real standalone and multi-file programs.
- `node bench/builder/verify.mjs` checks the web builder report, including application output, retained state after updates and cold and warm timings.
- `node bench/build.mjs` rebuilds the layout experiments in `prebuilt` from source. Use `npm run bench` for the full input sizes and 25 rounds. Set `PYTHON` to a Python interpreter with NumPy to include that baseline.
- `npm run bench:dom` runs two Veyra JSX versions, Veyra Rows, production React DOM and two direct TypeScript variants. Install Playwright Chromium and WebKit. The previous renderer and compiler are pinned to 0.1.3. The list report is `results/dom-0.2.0.json`. A separate form compares local component updates in `results/dom-editor-0.2.0.json`. Use `node bench/dom/verify.mjs` to check the stored runs. Historical reports remain available. Run `npm run test:dom` for component and focus checks in Chromium, Firefox and WebKit.
- `npm run bench:tools` compares ten workshop operations with independent TypeScript implementations.
- `npm run bench:demos` compares the optimised and reference implementations of one operation per demo. It checks matching scalar returns, final global values and memory bytes.
- `npm run stress` records the Node process and array buffer counters.

Each command replaces the corresponding JSON in `results`. Keep a copy of earlier runs when comparing compiler revisions. The [performance guide](../manual/performance.md) describes the scope and limitations of each experiment.
