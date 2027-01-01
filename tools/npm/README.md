# Veyra for Node.js and the browser

Veyra is a typed language for games, simulations and data processing. This package includes the command-line tools, the JavaScript runtime and the WebAssembly build of the [Veyra compiler](https://github.com/veyra-lang/veyra).

[Open the playground](https://veyra-lang.github.io/veyra/lab/) · [Read the language guide](https://github.com/veyra-lang/veyra/blob/main/docs/language.md) · [Explore Studio](https://veyra-lang.github.io/engine/studio/start.html)

## Run the included example

Use Node.js 22.18 or newer in a new project directory.

```sh
npm install --save-exact @veyra-lang/veyra@0.4.0
npx veyra --version
npx veyra run node_modules/@veyra-lang/veyra/examples/dispatch/run.vey
npx veyra test node_modules/@veyra-lang/veyra/examples/dispatch/run.vey
```

The [delivery example](https://github.com/veyra-lang/labs/tree/main/examples/dispatch) imports a depot from the adjacent file. The bicycle travels six units across and eight units up. Expect a distance of `10` and two passing tests.

## Write a program

Save this code as `main.vey`.

```veyra
pub fn main(units: int = 3) -> int = units * 14

test "four units" {
    assert main(4) == 56
}
```

```sh
npx veyra run main.vey
npx veyra test main.vey
npx veyra build main.vey --checked -o main.wasm
```

The first command prints `42`. Source runs and tests check integer overflow. Use `+%`, `-%` or `*%` for intentional wrapping. Use `--checked` to include integer checks in a compiled module.

## Pick an installation

This package provides the `veyra` command for JavaScript projects. For the standalone native compiler, see the [platform-specific instructions](https://github.com/veyra-lang/labs/tree/main/tools/native-npm). Choose one provider for the command in each npm prefix.

[Start a project](https://veyra-lang.github.io/veyra/guide/first-project.html) · [Install the other packages](https://veyra-lang.github.io/veyra/install/) · [Read the 0.4.0 notes](https://github.com/veyra-lang/veyra/blob/main/releases/0.4.0.md) · [Report a bug](https://github.com/veyra-lang/labs/issues)

MIT license.
