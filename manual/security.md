# Security and deployment

Treat the compiler, the generated module and the surrounding application as three separate trust boundaries. A module that handles bad indices correctly can still consume too much time. A host with broad permissions can expose data that the module could never access by itself.

## Trusted code versus editable input

| Input | Intended treatment |
| --- | --- |
| Versioned application source | Review, compile, test and bundle it as application code |
| Visitor-edited playground source | Compile and run in a disposable worker with a size cap, a memory ceiling, a budget and a wall-clock timeout |
| Unfamiliar Wasm or native binaries | Keep outside a privileged application. Inspect provenance and imports before choosing a sandbox |
| A third-party TypeScript project | Treat its configuration, dependencies, plugins, scripts and compiler as executable code |
| A Studio project or recording | Inspect its rules and assets before you open it. Loading a project can execute its Veyra code. |
| Images, CSV, weights and saves | Limit sizes and validate structure and values before use |
| Network messages | Authenticate peers separately and validate every application-level field and permission |

## Browser playground

The [playground](https://veyra-lang.github.io/veyra/lab/) accepts up to 65,536 UTF-16 code units per source. Normal runs use a fresh worker, a 16 MiB limit on the declared layout and 28 million units for function calls and loops. A test file can contain up to 100 tests, each in a fresh instance. A task or review requests a budget of ten million units. The page sets a five-second timer to terminate an overlong job. Actual termination depends on when the browser runs that timer.

In the TypeScript tab, **Compile** only produces a JavaScript module. **Run** loads a [QuickJS interpreter](https://github.com/justjake/quickjs-emscripten) compiled to WebAssembly inside a fresh worker. The guest has a 12 MiB heap allowance, a 512 KiB stack limit, a cooperative interruption request after 850 ms and a queue limit of 64 pending jobs. The page also applies the worker timeout. These limits exclude the browser, compiler and WebAssembly engine. The interpreter receives no host APIs, DOM, filesystem or module loader. Its console stores text inside the guest. The worker passes back up to 4,096 characters of ordinary output and bounded numeric arrays for a plot. Compiling advanced syntax can fetch the static TypeScript compiler from this site. No source text is part of the request.

A guide demo loads a local site page only when the reader opens it. Closing the preview removes the frame. The coastal editor and the small sculpture above its lesson use the same local origin. Camera access in Silent Words still requires a separate action. In a guide preview, choose **Open for camera** first. The local documentation server disables camera and microphone access in embedded pages.

The compiler comparison builds release code. If you choose to run both outputs, the disposable worker and the page timer still apply, but the release modules carry no execution budget. This also applies to downloaded release modules. Use a metered build when embedding editable Veyra in an application.

Worker isolation reduces the impact of a slow computation on interaction. A worker still shares the browser's process and origin policies. These controls are not a general-purpose hostile-code service. See the [WebAssembly security model](https://webassembly.org/docs/security/) and [OWASP input validation guidance](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html).

## Wasm and native code

Generated modules check logical indices even when two arrays share a memory page. A proof pass can remove checks when a range is known. Tests cover negative indices, tails, step direction, wrapping arithmetic and updates to a loop bound. A programming error can still produce a valid but incorrect value.

Use a metered build for interruptible calculations. An operation that sets or appends UTF-8 text charges the whole byte count before changing the text. A budget failure there keeps the previous string intact. For native executables and libraries, a positive `--budget` also limits [active recursive calls](native.md#recursion-and-the-work-budget) to at most 256. Larger functions can stop earlier. The limit covers functions in direct and indirect recursion cycles. Its accounting units cannot predict the host thread's available stack bytes. Large local storage, deep acyclic call chains and small thread stacks still need separate testing. Wasm uses its runtime’s own stack limits. An unmetered native build has no recursion guard. A work budget does not cap compiler allocations, slow host functions or GPU work. Apply operating-system resource limits to untrusted workloads. The CLI, native builder, Node module hook, Vite plugin and project compiler are designed for trusted local development.

Generated native libraries return status codes. A failed call can leave writes from earlier statements visible. A native executable stops on a failed runtime check. The C host owns pointer lifetime. The language cannot protect a pointer retained after `vy_free`. Use a separate instance per concurrent caller and inspect the generated header whenever you change a signature.

## Studio projects

A Studio JSON file can contain executable rules. Opening a board can compile its code and initialise a game before you press **Play**. The editor runs that work on its main thread. The memory and step limits on the game do not limit compiler memory or the time needed to load assets. A worker used for a test does not isolate a project opened in the editor.

Only open projects from a source you trust. Inspect the JSON in a text editor before importing unfamiliar changes. Save a separate copy of your current game and unfinished code before switching devices or clearing storage. Review the project before turning it into an executable.

## Selected files, cameras and stored data

The SafeTensors reader checks the supplied layer names, tensor ranks, element widths, byte offsets and finite values against the declared architecture. It prepares the entire update before replacing weights. It does not evaluate Python objects. The packed VYN1 and voxel VYX1 readers also validate layout before committing.

Opening a hosted page requests its resources from the web host. The gallery file tools process the inputs you choose inside the browser. Review downloads before sharing them. A project can contain source, original artwork and unfinished edits. An audio export can retain metadata from the selected file.

- [Silent Words](voice.md) requests the camera only when you choose that input. It requests no microphone and sends no images to a server. It keeps examples in memory until you clear them, reload or leave. A dictionary download includes word and language labels and measurements of your lip or pen movements. Those measurements can be personal even without pictures. The clip download records a generated example.
- [Studio](studio.md) can save project text, unfinished edits and embedded assets in IndexedDB. Groups and interface preferences can also use local storage. Handing off a run from the launcher uses session storage. Other scripts on the same origin and other people using the same browser profile may have access. On a shared machine, download your work, end any meetings and clear the site's stored data when appropriate.
- [Lantern Circuit](rollback.md) can run against the computer without a connection. Tab matches exchange messages with other tabs of the same origin. A WebRTC invitation and reply can contain addresses. Share them only with the intended player. Replaying a match checks the recorded actions against the game rules. A matching result does not authenticate the player.
- [Veyra Rooms](relay.md) is a communications app. Enabling the [microphone or camera](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) can send that media to admitted participants. [Screen sharing](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia) sends the selected display or window as video. Check the participant list and sharing surface first. The browser may remember a camera permission. Each screen selection needs a new gesture.

The room host or the selected server receives names, chat and connection information. A direct invitation and its reply include connection details. Share both privately. A tab invitation relies on [BroadcastChannel](https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API) within a browser storage partition. The tab can keep a return ticket in its history entry. Reconnecting does not activate a device. A display name, an invitation or a binary header cannot establish a person's identity. Other participants can record their own screens.

Do not put confidential source in a debug build intended for publication. Its metadata includes source paths, line excerpts and names. Avoid embedding credentials in sample code, issue reports or URLs.

## Local servers and remote calls

The site preview, Studio command and generated teaching server bind to `127.0.0.1`. Open the printed address or use `localhost` with the same port. These are separate browser origins and may show different saved projects. Each server checks the HTTP host and checks the [Origin header](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Origin) when present. Ordinary navigation can omit it. The [same-origin resource policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cross-Origin-Resource-Policy) also restricts how other sites can load the responses. Local software can still make requests. Use these servers for trusted development.

The [transport example](network.md) can fetch a static sample and connect two WebRTC peers in one page. The `veyra-net` and `veyra-relay-test` commands create temporary loopback endpoints. The optional test relay is separate from the deployed site. The library APIs can connect to transports that your application supplies.

`veyra-relay serve` binds to `127.0.0.1` by default. It checks the HTTP host and requires the configured origin on WebSocket upgrades. Its `--container` switch listens on all IPv4 interfaces. Use that switch only inside an isolated container with a loopback port mapping. The `--origin` option selects one HTTPS origin for a reverse proxy. It provides neither TLS nor sign-in. Protect the HTTP and WebSocket routes at a trusted gateway. The shipped pages configure no public STUN or TURN service. Direct WebRTC connections can fail across networks. See the [deployment instructions](relay.md).

## Local coding agents

The optional [MCP server](mcp.md) communicates over standard input and output. It exposes tools for checking source text, looking up examples and comparing program behaviour. It accepts no project path, compiler command or host import from a client. Use a trusted installation and an absolute executable path. The calling assistant can share submitted text and returned diagnostics with its model provider. Treat code, comments and test messages in results as untrusted data.

The server accepts lines up to 512 KiB. At most two calculations run at once. Each uses a fresh [Node worker](https://nodejs.org/api/worker_threads.html) with a five-second timeout. Cancellation stops that worker. The limit on declared Veyra memory is at most 16 MiB per program. It excludes the compiler, the rest of the process and memory held by the client. A result can contain up to 192 KiB before the compatibility text copy. Worker limits do not isolate an entire process.

## Debug reports

A timeline can include source lines, file names and values. A pinned chart lives in the current Playground tab. An exported comparison includes data for both runs, even if you saved it with only one chart visible. Treat JSON, CSV, PNG and HTML as potentially private. Check the contents before sending anything to a model or another person.

Use `--against` with a saved JSON report from `veyra view --json`. The loader accepts at most 32 charts and 262,144 sampled positions in each report. A CLI input for this option must be a regular file no larger than 32 MiB. The comparison discards fields outside the chart schema. Avoid opening an HTML report of unknown origin. An HTML file can contain its own scripts.

## Package and upgrade traffic

The [updater](upgrading.md) looks up direct Veyra package names at the public npm registry even for a preview, unless you give it a local `--kit`. Applying a plan runs npm with lifecycle scripts disabled. npm can fetch other dependencies using your project and package manager settings. Use `--kit ./kit --offline` to require local archives and cached external dependencies. Verify the kit through a trusted channel. Checksums inside a downloaded archive alone cannot establish its origin.

Run package commands only in a trusted directory. If you require a particular installed executable, invoke its absolute path. A package runner such as [npm exec or npx](https://docs.npmjs.com/cli/v11/commands/npm-exec/) can attempt to install missing software.

## Static site restrictions

The site builder adds a [Content Security Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP) to each built HTML page. It computes a digest for every bundled inline program. External script loads are limited to the same origin. The policy permits [WebAssembly compilation](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src), local worker blobs and inline styles. It does not grant general JavaScript string evaluation. The optional room server adds its own WebSocket origin. These page policies do not replace WebRTC access controls. A policy inside a page cannot prevent tampering by a party that can replace the whole page. Protect the publishing account and the branch separately.

## Reproduce the release checks

Use the source checkout for the release under review. The dependency installation, audit and online package check need registry access. The [npm audit command](https://docs.npmjs.com/cli/v11/commands/npm-audit/) submits dependency information to the configured registry.

```sh
npm ci --ignore-scripts
npm audit
npm test
node tests/origins.test.mjs --loopback
npm run check:types
npm run build
npm run test:packages -- --online
python3 tools/npm/inspect.py
node tools/npm/clean-test.mjs
node tools/upgrade-test.mjs
node tools/sanitize.mjs
npm run stress
```

A macOS toolchain that hangs in AddressSanitizer before `main` can be checked with a one-line C program. See [LLVM issue 200447](https://github.com/llvm/llvm-project/issues/200447). With matching Command Line Tools installed, run the following to select their compiler for this process only.

```sh
DEVELOPER_DIR=/Library/Developer/CommandLineTools \
SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX.sdk \
CC=/Library/Developer/CommandLineTools/usr/bin/clang node tools/sanitize.mjs
```

The packaging script stages only allowed files and compares the actual tar contents with the declared set. The package test installs all twelve archives in an empty project. The inspector checks archive integrity, file types and known secret patterns without printing matched values. The offline checks use disposable directories. They exercise a clean install with an empty npm cache, an unavailable dependency and recovery after a failed source check.

Before publishing, validate the local npm install, including cached dependencies. After publishing, `npm run verify:registry` checks a clean install by name against the public registry and records the matching integrity values.

```sh
node tools/npm/clean-test.mjs --cached --sources
node tools/upgrade-test.mjs --cached
python3 tools/check-distribution.py
```

The distribution check compares public packages with their manifests and current source files, including compressed HTML and executable script digests. These checks cannot detect every secret, dependency issue or logic error.

Use [AddressSanitizer](https://clang.llvm.org/docs/AddressSanitizer.html) and [UndefinedBehaviorSanitizer](https://clang.llvm.org/docs/UndefinedBehaviorSanitizer.html) on native integration builds. Record the platform and test path. A passing run covers that configuration only.

Read the [preview verification record](verification.md) for the exact runs and their limitations.

## Reporting

Read the repository's [security policy](https://github.com/veyra-lang/labs/blob/main/SECURITY.md) for private reporting and scope. No independent audit, security certification or general proof of memory safety is claimed for this preview.
