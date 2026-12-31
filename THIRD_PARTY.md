# Third-party notices

The [Veyra licence](LICENSE) covers the original project. Third-party components retain the terms of their own licences.

## Published site

- Rover Rally generates local room and lap QR codes with [uqr](https://github.com/unjs/uqr). The game's HTML includes the MIT notice.

- The in-browser project downloads use [fflate](https://github.com/101arrowz/fflate) for ZIP compression. Its MIT licence is included in the corresponding pages.
- The [Khronos glTF validator](https://github.com/KhronosGroup/glTF-Validator) runs during export checks. The browser does not need it to save a model.

- The 3D scenes use the [Veyra Engine renderer](packages/engine/render/). Game-specific models and assets retain their respective credits.
- The workshop embeds [React and React DOM](https://github.com/facebook/react) and Scheduler. Their [MIT notices](https://veyra-lang.github.io/veyra/workshop/THIRD_PARTY.txt) are included next to the bundle.
- The guide, homepage and benchmarks use Manrope, IBM Plex Mono and Literata. Their font notices are in [fonts.txt](https://veyra-lang.github.io/veyra/assets/fonts.txt). The gallery and game carry their own notices alongside their embedded fonts. Additional families include Caveat, Comfortaa, Cormorant Garamond, Oswald, Press Start 2P, Russo One and Unbounded. The files are supplied by [Fontsource](https://fontsource.org/).
- The [artwork credits](manual/artwork.md) identify the four generated illustrations. The converted warehouse maps are credited below.

The browser playground loads [QuickJS compiled to WebAssembly](https://github.com/justjake/quickjs-emscripten) on Run for TypeScript files. The optional official checker uses [TypeScript 5.9.3](https://github.com/microsoft/TypeScript/tree/v5.9.3) and its ES2024 declarations. [The playground notices](https://veyra-lang.github.io/veyra/lab/THIRD_PARTY.txt) contain the MIT and Apache 2.0 licences, engine attribution and TypeScript third-party notices.

## Ledger

The optional 28-layer order model is adapted from [Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B/tree/c1899de289a04d12100db370d81485cdf75e47ca). The source weights remain under their [Apache 2.0 license](bench/ledger/QWEN-LICENSE.txt). [The change notice](bench/ledger/NOTICE.txt) identifies the reduced vocabulary, projection updates, task head and quantization. The browser includes these notices. It starts with a separate ten-layer transformer trained on generated examples. [The evaluation](bench/ledger/) identifies the other models used as controls.

## Benchmarks and tools

The prebuilt Go comparison includes the Go runtime. See the [Go licence](bench/prebuilt/GO-LICENSE.txt). The Rust comparison uses `no_std` and WebAssembly vector intrinsics. See [Rust's licence and notices](https://github.com/rust-lang/rust/blob/master/COPYRIGHT). The freestanding C++ comparison links without a standard library. The source and build flags for each appear under [bench](bench).

The optional relay for local WebRTC tests depends on [Pion TURN](https://github.com/pion/turn). Dependency versions are listed in [go.mod](tools/rtc/go.mod). No relay executable is shipped. The repository uses esbuild, Marked, resvg, TypeScript, Playwright and axe-core for building or testing. See [the lockfile](package-lock.json) for exact dependency versions and registry integrity data. FFmpeg and VS Code packaging tools are supplied separately by the developer.

## npm packages

The compiler has no npm runtime dependencies. The TypeScript package uses [esbuild](https://github.com/evanw/esbuild) to bundle JavaScript, and the transport lab uses [ws](https://github.com/websockets/ws). The web builder also uses [parse5](https://github.com/inikulin/parse5) and [es-module-lexer](https://github.com/guybedford/es-module-lexer). The terrain adapter writes and reads geometry in Veyra Engine. The React and Vite integrations use the project's installed peer libraries. These libraries are installed separately. Each package includes a licence file, a README and a manifest of its public exports.

## Fizz Riot

The [warehouse geometry](web/goldsrc/README.md) was supplied for conversion and redistribution in Veyra's level format. Rights in third-party level design remain with the corresponding rights holders. The map is distributed separately from the language package. Its original WAD textures and the reference video are absent. The new artwork is computed by [a Veyra program](web/goldsrc/tiles.vey). The game includes the notices for fflate, Manrope, Press Start 2P and Russo One.
