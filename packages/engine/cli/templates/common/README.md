# __NAME__

```sh
npm start        # play in the browser, reloads after each save
npm test         # rule tests, test/, replays and page size
npm run build    # dist/index.html, one offline file
```

`rules.vey` holds the rules, `game.json` the level, controls and values.
To share a module, import its local file directly in Veyra. An import such
as `import Motion from "motion.vey" { direction }` includes the module in
the build and the replay. Use a different filename for each source file.
`main.mjs` starts the page. Press F9 while playing to save the run as a
regression test in `replays/`.

Coding agents start with [AGENTS.md](AGENTS.md).
