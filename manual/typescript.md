# TypeScript projects

You can add a Veyra module to an existing application, check a small standalone TypeScript file, or move a numerical loop into WebAssembly. Each job has a different compiler boundary.

| What you need | Command | What runs |
| --- | --- | --- |
| Check your whole project | `tsv check -p tsconfig.json` | Your installed TypeScript compiler with `--noEmit` |
| Emit JavaScript and declarations according to your project | `veyra-tsc -p tsconfig.json` | Your installed TypeScript compiler with the arguments you supplied |
| Check one supported file and remove its types | `tsv fast scan.ts -o scan.mjs` | A checker written in Veyra and compiled to WebAssembly |
| Run a local TS or TSX application | `tsv run app.tsx` | esbuild, the Veyra plugin and Node |
| Build a browser module | `tsv build app.tsx --browser -o dist/app.mjs` | esbuild and the Veyra plugin |

Run `tsv check` in your normal test suite. A successful bundle only establishes that the bundler could produce output.

## Run a single file in the browser

Open [Kinetic energy](https://veyra-lang.github.io/veyra/lab/#ts-simple). The last line calls `energy(4, 3)`.

1. Choose **Compile**. Read the JavaScript on the right. No user code has run. The downloaded module contains that text.
2. Choose **Run**. The first exported value is `joules = 24`. Change the speed from 4 to 8. The previous answer disappears. Choose **Run** again to compile the edit and get 96.
3. Replace the return annotation `number` with `string`. The type mismatch points back to the editor. Fix it or select **Reset**.

Use the **Example** list to switch to **Running totals** and back. The editor keeps a separate draft for each example in the open page, including empty files, your selection, scroll position and choice of compiler. Edited examples have a mark in the list. **Reset** restores the original example. **Undo reset** recovers the most recent reset until you edit that example again or reset another draft.

Use **Download source** before reloading or leaving the page. A shared link opens the original example. The editor keeps drafts in memory and leaves them out of the URL and site storage. If you follow a trace link to an example you already edited in this page, the editor keeps your text and waits for you to start it.

**Auto** tries the single-file checker written in Veyra. On unsupported syntax it loads an in-memory copy of TypeScript 5.9.3 with the ES2024 standard library. An ordinary Veyra type error stops the build. **Veyra only** exposes the boundary. **TypeScript** forces the official checker. Your source stays in this tab. The browser does not read a local project, resolve package imports or execute a build plugin.

The default display removes spaces left by deleted annotations. **Keep source columns** shows the Veyra emitter's original byte offsets. Both layouts keep line breaks between statements. The downloaded file and the next run use the selected layout. At the command line, `tsv fast scan.ts --readable -o scan.mjs` asks for the compact version. The default CLI retains the original byte offsets.

The forty examples include [a trained switch](https://veyra-lang.github.io/veyra/lab/#ts-perceptron), [a generic grouping function](https://veyra-lang.github.io/veyra/lab/#ts-generics), [a particle kernel](https://veyra-lang.github.io/veyra/lab/#ts-drift) and [a loop with a dependency](https://veyra-lang.github.io/veyra/lab/#ts-dependency). In [Side by side](https://veyra-lang.github.io/veyra/#compare), select TypeScript and try **Run TypeScript in playground**. Switching the language tab in the playground pairs these ten programs by task. The charts use values returned or exported by the selected program.

**Run** evaluates the emitted JavaScript in a new QuickJS instance. It reports exported values and console lines. The WebAssembly file offered for a marked loop is a separate build artifact. The browser never silently substitutes that artifact for the JavaScript in your editor. See [the limits](security.md#browser-playground) before pasting code.

## Add a Veyra file

Use Node 22.18 or newer. In your npm project, install the runtime, the TypeScript tools and the official TypeScript compiler.

```sh
npm install @veyra-lang/veyra @veyra-lang/typescript typescript
```

Save `tax.vey`. The input and result are whole cents. The default tax rate is seven percent.

```veyra
pub fn total(cents: int, rate: int = 7) -> int =
    cents + cents * rate / 100
```

Import it from `index.ts`.

```ts
import tax, { create } from './tax.vey'

const subtotal = 1800
console.log(tax.total(subtotal)) // 1926
console.log(create().total(1800, 10)) // 1980
```

```sh
npx tsv types tax.vey
npx tsv run index.ts
npx tsv build index.ts --browser -o dist/app.mjs
```

`tsv types` writes `tax.vey.d.ts` for bundler resolution. It reads names and defaults from the compiled interface. Regenerate it after changes. It leaves an unchanged declaration untouched and refuses to replace a handwritten file.

The default export creates a shared instance on first use. Call `create()` to get an independent instance with new state. Find buffer views under `$arrays`, collection views under `$collections` and mutable WebAssembly globals under `$globals`. The declaration tells the editor which exports exist. The plugin or loader supplies their implementation.

## Run a React project with NodeNext

This example renders a receipt on the server. Keep `tax.vey` from the first example. Set `"type": "module"` in your project's `package.json` and install React and its declarations.

```sh
npm install react react-dom
npm install --save-dev @types/node @types/react @types/react-dom
npx tsv types --node tax.vey
```

The NodeNext declaration is `tax.d.vey.ts`. This follows TypeScript's [arbitrary extension convention](https://www.typescriptlang.org/tsconfig/allowArbitraryExtensions.html). Use this minimal `tsconfig.json` for the example. The [automatic JSX runtime](https://www.typescriptlang.org/tsconfig/jsx.html) supplies the JSX helper imports.

```json
{
  "compilerOptions": {
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "target": "ES2022",
    "jsx": "react-jsx",
    "allowArbitraryExtensions": true,
    "strict": true,
    "noEmit": true,
    "types": ["node", "react", "react-dom"]
  },
  "files": ["app.tsx"]
}
```

Save `app.tsx`.

```tsx
import { renderToStaticMarkup } from 'react-dom/server'
import tax from './tax.vey'

const receipt = <output>{tax.total(1800)}</output>
console.log(renderToStaticMarkup(receipt))
```

```sh
npx tsv check
npx tsv run app.tsx
npx tsv build app.tsx -o dist/server.mjs
node dist/server.mjs
node --import @veyra-lang/typescript/register app.tsx
```

Each way of running the example prints `<output>1926</output>`. Use `tsv build --tsconfig tsconfig.client.json` with an entry and output path if the bundler should use another configuration. `--sourcemap` requests esbuild's source maps. For a transformed loop the mapped input contains the generated wrapper.

`tsv run` makes a temporary bundle and forwards arguments after the entry to the script. Its `import.meta.url` refers to that bundle. For a program that opens files relative to the original module, use the Node loader.

### How the Node loader resolves files

`node --import @veyra-lang/typescript/register` installs [synchronous module hooks](https://nodejs.org/api/module.html#moduleregisterhooksoptions) for a trusted local application.

- A `.vey` import compiles once per loaded module. Each `create()` call produces an independent instance.
- Local ESM `.tsx` files go through esbuild with the nearest `tsconfig.json`, including inherited JSX settings. This step transforms one file at a time.
- For `.ts` and `.mts`, [Node's native TypeScript restrictions](https://nodejs.org/api/typescript.html) still apply. The hook handles marked loops before stripping their types. It leaves ordinary CommonJS and TypeScript dependencies under `node_modules` to Node.
- Node gets the first chance to resolve an import. When a local TypeScript source requests a missing relative `./card.js`, the hook tries `card.ts` or `card.tsx` only if exactly one exists. It also recognises `.mjs` to `.mts` and `.jsx` to `.tsx`. A real JavaScript file always wins. Bare package names and `tsconfig` path aliases keep Node's resolution rules.

Run the loader, bundler and project compiler only in projects you trust. They execute with your process permissions.

## Where the complete TypeScript compiler runs

`veyra-tsc` and `tsv tsc` resolve `typescript/package.json` from the current project, launch its `tsc` command and return the compiler's exit status. `tsv check` adds `--noEmit`. Install `typescript` locally to use them. The [official compiler](https://www.typescriptlang.org/docs/handbook/compiler-options.html) owns module resolution, JSX types, generics, project references, declaration generation and project diagnostics. Its normal emit leaves a `.vey` import in the output, so that import still needs a loader or a bundler.

The executable boundary works across the [TypeScript native port](https://github.com/microsoft/typescript-go). Veyra does not need to emulate a specific internal TypeScript API. To check which version the project selected, compare `npx veyra-tsc --version` and `npx tsc --version`.

## What Veyra checks by itself

Save `scan.ts`.

```ts
export function prefix(xs: number[]): number {
  let sum = 0
  for (let i: number = 0; i < xs.length; ++i) {
    sum += xs[i]
    xs[i] = sum
  }
  return sum
}
export const total = prefix([1, 3, 5, 7])
```

```sh
npx tsv fast scan.ts -o scan.mjs
node --input-type=module -e "import {total} from './scan.mjs'; console.log(total)"
npx veyra-tsc --engine=veyra scan.ts --noEmit --json
```

The second command prints `16`. The third returns the check result as JSON. Without `--noEmit`, `veyra-tsc --engine=veyra scan.ts` also writes `scan.mjs`. This mode accepts one standalone `.ts` or `.mts` file.

The [Veyra frontend](https://github.com/veyra-lang/labs/blob/main/packages/typescript/compiler.vey) reads UTF-8 bytes, resolves lexical bindings, tracks primitive types, checks calls and erases annotations. The supported subset includes homogeneous arrays, nine numeric typed array constructors and indexed reads, simple aliases, some unions, arithmetic, bit operations, common Math calls, basic console output and structured loops. This step leaves the arithmetic in JavaScript.

Try changing the result annotation of `prefix` to `string`. `tsv fast scan.ts --json` exits with an error and reports a code, file, line, column and reason. TSV90001 asks for the project compiler when a construct is unsupported or the frontend reaches its limits. The input buffer holds 256 KiB. Token storage, nesting and execution work are bounded. Mixed array and scalar unions, JSX, imports and generics require the project compiler.

The checker distinguishes ordinary JavaScript conversion from a type assertion. For example, `+"42"` evaluates to the number 42. A TypeScript assertion has no runtime conversion step. A read of an inner `let` or `const` before its declaration is an error, even if an outer binding has the same name. The checker tracks simple assignments to a variable declared as `number | string`. Changes across branches, string keys such as `items["length"]` and shadowed built-ins can require the project compiler.

The [compatibility corpus](https://github.com/veyra-lang/labs/blob/main/results/typescript.json) records 448 focused examples. The Veyra checker agreed on 194 acceptances and 254 rejections with both TypeScript 5.9.3 and 7.1.2. Another 21 examples were identified as outside the subset. These checks compare outcomes. Exact wording, diagnostic numbers and behaviour outside these examples may differ. Run `node tools/tsv-compat.mjs --check` in a checkout with the pinned development dependencies to reproduce the comparison.

For a wider comparison, run `node tools/tsv-semantics.mjs`. It generates standalone modules covering operators, indexing, returns and control flow, then checks each with both TypeScript compilers. It counts delegated cases separately. `node --test tests/typescript-semantics.test.mjs` also executes small known examples in both JavaScript layouts.

## Move a numerical loop into WebAssembly

Save `particles.ts`.

```ts
// @veyra size=65536 precision=js
export function drift(x: Float32Array, vx: Float32Array, dt: number): void {
  for (let i = 0; i < x.length; i++) {
    x[i] += vx[i] * dt
  }
}
```

Run `npx tsv inspect particles.ts`. The JSON lists the generated Veyra source, parameter names, internal slots, copied inputs, written outputs and Wasm size. Here the wrapper reads both arrays and writes only `x`. The first eligible call creates the Wasm instance. Subsequent calls reuse it. Each call still copies the required arrays. A persistent `.vey` instance can avoid those copies when a simulation runs many steps.

### Choose the precision deliberately

Save `precision.ts` and run `npx tsv run precision.ts`.

```ts
// @veyra size=1 precision=js
export function difference(x: Float32Array) {
  for (let i = 0; i < x.length; ++i) {
    x[i] = x[i] + 1 - x[i]
  }
}

const x = new Float32Array([33554432])
difference(x)
console.log(x[0])
```

| Choice | Result on an eligible call | Why |
| --- | ---: | --- |
| Remove the marker | 1 | Ordinary JavaScript keeps the intermediate sum in double precision |
| `precision=js` | 1 | WebAssembly computes the sum and subtraction in double precision, then rounds at the Float32Array store |
| `precision=f32` or the short `// @veyra size=1` | 0 | At this magnitude a single-precision sum loses the extra unit before subtraction |

`precision=js` accepts Float32Array, Float64Array and mixtures of the two. A write to Float32Array rounds immediately, even when the next statement reads the same element. The single-precision mode only accepts Float32Array columns and rounds numeric scalars and intermediates to single precision. Unmarked code keeps normal JavaScript arithmetic.

### What can move

Place the marker on its own line immediately before a named top-level exported function. Use one forward loop from zero to a typed array's length. Each statement must write the current element of an array with `=`, `+=`, `-=`, `*=` or `/=`. Separate writes with semicolons or line breaks. Operands may be `number` arguments, decimal numbers or the current element of a column. Use `+`, `-`, `*`, `/`, parentheses and the standard `Math.abs`, `min`, `max`, `floor`, `ceil`, `trunc`, `fround` and `sqrt` methods. Keep the standard JavaScript built-ins intact.

The transformer keeps the original TypeScript when it cannot establish this shape. Captured variables, neighbouring elements, nested assignments, `Math.round`, a shadowed `Math` and unsupported module syntax can prevent a transformation. `tsv inspect --strict-kernels file.ts` returns the skipped locations and exits unsuccessfully in that case. `tsv build --strict-kernels` fails the build.

At runtime, the original loop also runs if Wasm cannot be instantiated, a length or view type differs, two columns use the same backing buffer, storage is shared between threads, or a scalar is a non-number. This protects JavaScript evaluation order and conversions. That fallback uses JavaScript precision even for a single-precision annotation. `--strict-kernels` concerns build-time decisions only.

## Vite and esbuild integration

Install the Vite adapter in a Vite project that already has the two packages from the first example.

```sh
npm install -D @veyra-lang/vite
```

```ts
import { defineConfig } from 'vite'
import veyra from '@veyra-lang/vite'

export default defineConfig({
  plugins: [veyra({ declarations: true, strictKernels: true })],
})
```

The [Vite plugin](https://vite.dev/guide/api-plugin.html) accepts `declarations: true` for bundlers or `declarations: 'node'` for NodeNext. It leaves `?raw` and `?url` to Vite. In an existing [esbuild pipeline](https://esbuild.github.io/plugins/), import `plugin` from `@veyra-lang/typescript` and add `plugin()` to the plugins array. Both integrations recognise marked local ESM `.ts`, `.mts` and `.tsx` functions. Use `onKernel(info)` and `onSkip(info)` to collect results. The esbuild-only `strictSubset` option also reports recognised standalone subset errors during bundling. For direct use, `transformKernels(source, {strict: true})` rejects unsupported markers and `checkSource(source)` runs the standalone checker.
