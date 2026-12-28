# @veyra-lang/typescript

Use a Veyra module from JavaScript or TypeScript, check an existing project with its installed TypeScript compiler, or compile selected array loops to WebAssembly.

[Try the browser compiler](https://veyra-lang.github.io/veyra/lab/#ts-simple) to inspect a file and run its JavaScript locally. For a CLI module with the same compact layout, use `npx tsv fast input.ts --readable -o output.mjs`. With the JavaScript API, `checkSource(text, 'input.ts', { readable: true })` returns the compact `code` and the byte-aligned `positioned` text on success.

The playground keeps edits to separate examples in the open page. Switching languages or following another example in that page preserves them. Choose **Download source** before reloading or leaving. **Reset** returns to the original and **Undo reset** recovers the latest reset draft.

```sh
npm install @veyra-lang/veyra @veyra-lang/typescript typescript
```

```veyra
// energy.vey
pub fn energy(mass: real, speed: real = 4.0) -> real = mass * speed * speed / 2.0
```

```ts
// index.ts
import energy, { create } from './energy.vey'

console.log(energy.energy(3)) // 24
console.log(create().energy(4, 2)) // 8, isolated instance
```

```sh
npx tsv types energy.vey
npx tsv run index.ts
npx tsv build index.ts --browser -o dist/app.mjs
```

`tsv types` writes `energy.vey.d.ts` for bundlers. For NodeNext, turn on `allowArbitraryExtensions` and use `npx tsv types --node energy.vey` to write `energy.d.vey.ts`. Regenerate declarations after interface changes. The default export shares one lazy instance. `create()` starts a fresh instance with its own buffers and globals.

## Choose a checker

| Command | What runs |
| --- | --- |
| `npx tsv check -p tsconfig.json` | The current project's official TypeScript compiler with `--noEmit` |
| `npx veyra-tsc -p tsconfig.json` | The same compiler with the supplied arguments and exit status |
| `npx tsv fast scan.ts -o scan.mjs` | A standalone checker and type eraser written in Veyra |
| `npx veyra-tsc --engine=veyra scan.ts --noEmit --json` | That same standalone checker with machine-readable output |

The standalone checker supports primitive annotations, homogeneous arrays, nine numeric typed arrays, simple aliases, calls and structured loops. `checkSource` reports a supported error with `ok: false`, `unsupported: false` and a diagnostic. When `unsupported` is true, TSV90001 asks for the project compiler. Keep using `tsv check` for imports, generics, JSX, declaration files and full project semantics. A successful subset check can miss errors.

## Choose loop precision

```ts
// @veyra size=65536 precision=js
export function drift(x: Float32Array, vx: Float32Array, dt: number): void {
  for (let i = 0; i < x.length; i++) {
    x[i] += vx[i] * dt
  }
}
```

`precision=js` keeps double-precision arithmetic and rounds on each Float32Array store. It also accepts Float64Array. `precision=f32` and the short annotation `// @veyra size=65536` explicitly permit single-precision intermediates. An unmarked loop keeps ordinary JavaScript arithmetic. Run `tsv inspect file.ts` to see the generated Veyra, bytes, parameters, copies and any skipped marker. Use `--strict-kernels` with `inspect` or `build` to fail on a skipped marker.

The first eligible call creates the Wasm instance. The wrapper copies required inputs and written outputs on each call. If the engine cannot create that instance, the lengths differ, the views share storage or the inputs violate the contract, the original loop runs. For repeated simulation steps, keeping data in a `.vey` module can avoid those copies.

## TSX and Node

`tsv run` and `tsv build` use esbuild. In a trusted ESM project, `node --import @veyra-lang/typescript/register app.tsx` supports local `.vey` imports, marked `.ts`, `.mts` and `.tsx` functions, and JSX through esbuild with the nearest `tsconfig.json`. Configure `"jsx": "react-jsx"` for the automatic React runtime. Ordinary `.ts` and `.mts` imports still follow Node's native TypeScript constraints.

[Guide with a React example](https://veyra-lang.github.io/veyra/guide/typescript.html) · [MITNC-1.0](https://github.com/veyra-lang/veyra/blob/main/LICENSE)
