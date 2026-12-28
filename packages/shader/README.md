# @veyra-lang/shader

Compile a scalar Veyra function into a GLSL ES 3.00 library for WebGL 2. This package runs at build time or in JavaScript. The same source can be built as WebAssembly by `@veyra-lang/veyra`.

```js
import { compileShader } from '@veyra-lang/shader'

const program = compileShader(`
  pub fn sample(x: real, y: real) -> real {
    return sat(1.0 - x * x - y * y)
  }
`)
const fragment = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 size;
out vec4 colour;
${program.source}
void main() {
  vec2 p = (gl_FragCoord.xy / size) * 2.0 - 1.0;
  colour = vec4(vec3(${program.entry}(p.x, p.y)), 1.0);
}`
```

Pass `fragment` to a WebGL 2 fragment shader alongside your own vertex shader. Check the browser’s shader and program logs. The caller owns uniforms, draw calls, precision selection, context lifetime and CPU fallback. The generated library has no standalone `main`.

## Interface

`compileShader(source, {entry, file, allowNarrowing})` accepts a Veyra source string or named source units. The public entry defaults to `sample`. The output contains `source`, a generated `entry` name, parameter descriptions in declaration order, `result`, `glslResult`, `precision`, `narrowed` and the number of reachable Veyra functions. Supply all entry arguments in GLSL. Declared default values are included in the parameter descriptions.

The Veyra checker resolves names, types and calls first. Only reachable scalar functions are emitted. The subset includes local bindings, assignments, paired updates, arithmetic, comparisons, conditional expressions, branching, common math functions, nonrecursive calls and constant ranges up to 4,096 iterations each. To stop earlier, use a conditional break. State, indexed storage, arbitrary loops, assertions and host effects remain on the CPU. Integer division requires a positive constant divisor.

The default mode rejects double precision values. Explicit `allowNarrowing: true` permits conversion to shader floats and reports whether it occurred. Keep precision-sensitive work in WebAssembly. GLSL implementations may contract operations or differ in transcendental results. Stay within finite arithmetic domains and verify the output on target hardware. Per-loop bounds do not limit total GPU work. Use trusted code and modest draw dimensions.

Invalid Veyra source produces the compiler diagnostic. Unsupported checked operations throw `ShaderError` with a file, line, column and function name. See [the fractal examples](https://github.com/veyra-lang/labs/blob/main/manual/fractals.md) for a renderer and comparison methods. The target language is defined in the [GLSL ES 3.00 specification](https://registry.khronos.org/OpenGL/specs/es/3.0/GLSL_ES_Specification_3.00.pdf).
