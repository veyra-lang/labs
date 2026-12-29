# Update a project

The release you want to install includes a migration tool. It can check your code even if your current version has no upgrade command. Commit your changes and your lockfile first. Versions before 1.0 may change syntax or storage layouts.

## Preview with npm

Run this in your project directory with Node.js 22.18 or newer. A preview leaves your files untouched.

```sh
npx --package=@veyra-lang/veyra@0.2.1 veyra upgrade --to 0.2.1
```

This preview requests public metadata for your direct Veyra dependencies. By default it selects the highest common stable version at or below each package's `latest` tag. The example pins the tool and the requested version. Deprecated releases and unpublished placeholders are excluded. Use `--json` to return the plan to an editor or coding agent.

The updater recognises archives from the official Veyra downloads directory. When npm contains the matching packages, the proposed dependency changes from a URL to a version number in the same section of `package.json`. Forks, arbitrary URLs and workspace links require an explicit decision.

The preview inspects `dependencies`, `devDependencies` and `optionalDependencies`. It accepts exact stable versions, caret and tilde ranges on full versions, `latest`, `*` and named release archives. A target below an installed version is rejected. Apply a reviewed plan by repeating the same command with `--apply`. Include `--migrate` only when accepting the proposed renames.

## Check the source you actually ship

By default the command checks `main.vey` when present, then falls back to `src/main.vey`. A `veyra.check` list in `package.json` replaces that default. Explicit `--check path/to/game.vey` arguments take precedence over both. Repeat the flag for independent programs. For a multi-file program include the earlier files in declaration order in `package.json`.

```json
{
  "veyra": {
    "check": [
      "examples/score.vey",
      { "entry": "src/game.vey", "with": ["src/rules.vey"] }
    ]
  }
}
```

Choose regular `.vey` files inside the project, outside hidden directories and `node_modules`. The limit is 128 entries and 512 distinct files including dependencies. With no selected files the updater can still update dependencies, but skips source checks.

Automatic source renaming applies when the direct compiler dependency moves from 0.1.x to 0.2.0 or later. The migrator handles `big`, `volume`, `rng` and the internal prefixes `_rnd_` and `_wide_`. In a block world it also accounts for the new generated constants. For example, a world named `Land` now reserves `Land_shift` and `Land_colors`. Conflicting material declarations and matching references are renamed. Ordinary variables called `colors` and `shift` keep their names.

The preview shows each file, line, column and proposed replacement. The migrator preserves comments, strings and LF or CRLF line endings. A rename can change an export. Update corresponding host references and saved data formats separately.

## Apply an update

The installer uses npm with lifecycle scripts disabled. It checks the resulting versions and integrity records, then invokes the new compiler on the selected entry files. Source checks compile the program. They do not execute the game's main function or the project's npm test script. Run your own tests after upgrading.

If installation or source checks fail, the CLI restores the original manifest, lockfile and any files it edited. It also tries to reinstall the previous dependency tree. An unavailable package or cache can prevent that final reinstall. Read the resulting message. Keep the editor and other package managers from writing these files during an update. A process kill or power loss can interrupt recovery.

This installer writes standalone npm projects. For workspaces, Bun, Yarn and pnpm, use the JSON preview to obtain compatible versions and apply them with the package manager that owns the lockfile. Check the affected application after any upgrade. No installer can infer the meaning of your save files or data sent over the network.

On macOS and Linux the installer starts `npm` from the executable search path. On Windows it expects the bundled `node_modules/npm/bin/npm-cli.js` relative to the directory containing `node.exe`. With a different package manager layout, use the preview and make the changes with that package manager.
