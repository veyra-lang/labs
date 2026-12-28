# @veyra-lang/vite

Build a Veyra module or an annotated TypeScript loop as part of a Vite application.

```sh
npm install -D @veyra-lang/vite typescript vite
```

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import veyra from '@veyra-lang/vite'

export default defineConfig({ plugins: [veyra({ declarations: true })] })
```

```veyra
// price.vey
pub fn total(price: double, units: int) -> double = price * double(units)
```

```ts
import price from './price.vey'
document.body.textContent = String(price.total(7.5, 3)) // 22.5
```

Before the first build, run `npx tsv types price.vey` if your editor needs `price.vey.d.ts`. With `declarations: true` the plugin updates that file when the imported interface changes. Use `declarations: 'node'` for `price.d.vey.ts` with NodeNext and `allowArbitraryExtensions`. The default is `false`. Vite still handles `?raw` and `?url` requests.

## Move a loop into WebAssembly

```ts
// @veyra size=1024 precision=js
export function scale(samples: Float32Array, gain: number) {
  for (let i = 0; i < samples.length; ++i) {
    samples[i] *= gain
  }
}
```

The plugin handles local `.ts`, `.mts` and `.tsx` modules before Vite removes the types. `precision=js` preserves double-precision intermediates. Use `precision=f32` or the short annotation `// @veyra size=1024` only when single-precision intermediates are acceptable. The generated wrapper copies data on each call and runs the original loop when its runtime contract fails. Unmarked code keeps JavaScript arithmetic.

Use `onKernel(info)` to record compiled functions and `onSkip(info)` to collect skipped locations and reasons. `strictKernels: true` rejects unsupported markers during a build. Run `npx tsv check` separately for full TypeScript project checks.

[Compiler guide](https://veyra-lang.github.io/veyra/guide/typescript.html) · [MITNC-1.0](https://github.com/veyra-lang/veyra/blob/main/LICENSE)
