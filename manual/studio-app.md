# Run Studio as a Mac app

You can start with the [browser editor](https://veyra-lang.github.io/veyra/studio/start.html) immediately. To put the editor in Finder, build a local copy with the Studio package. Once built, it opens without a terminal, Node.js or a local server.

## Make the editor

Use macOS 13 or later with the [Apple command line tools](https://developer.apple.com/documentation/xcode/installing-the-command-line-tools/). The build uses the local SDK and C compiler. Check `cc --version`. Install Node.js 22.18 or later, then select **Studio** on the [install page](https://veyra-lang.github.io/veyra/install/#studio). Run the installation command in an empty project directory.

From that directory run one command.

```sh
npx veyra-studio app -o "Veyra Studio.app"
```

Open the app in Finder. You can move it to Applications. Use a new output name when rebuilding the editor. Its storage belongs to the macOS account and the editor's application identifier. Save a project file before removing or replacing the app.

## Turn a level into a game

1. Choose **Orchard run** in the project chooser, then **Open in editor**.
2. Select **Pip**. Set **Jump** to 9.5 in the inspector. Use **Play** to try the jump. Pause while Pip is in the air.
3. Choose **File**, **Save a copy**. This saves an editable scene. Keep this file when sharing your game with another developer.
4. Choose **File**, **Build Mac game**. Select a new name such as `Orchard.app`. Only build projects whose code you trust. If you have an unapplied draft, apply or discard it before building.
5. The finished app appears in Finder. Open it to play. The game has its own icon and window. Someone playing the game needs neither Studio nor npm.

A build from a replayable session includes the inputs through the selected tick. Press the replay button to see that part of your attempt. You can [check the input recording and measure frame times](desktop.md#profile-a-recorded-game) from the game binary. Live edits can end a recording. Restart play after applying the last change if you need a full test.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| Command-1 | Return to the project chooser. |
| Command-2 | Start an empty 2D board. |
| Command-3 | Start an empty stage. |
| Command-O | Open a game, scene, working copy or recording from disk. |
| Command-S | Save a project file. If you have a draft, choose **Working copy with draft** to keep it. |
| Command-E | Open the export choices for the current editor. |
| Command-B | Build a standalone Mac game. |
| Command-P | Play or pause. |
| Command-period | Advance a single tick. |
| Command-R | Stop and return to editing. |

Use **My projects** for local drafts. The app and a browser have separate storage. To move a project between them, export it as a file, then open the file in the other editor. A compact recording contains commands only. Open the corresponding project first. A full recording includes the project.

## How a local build works

The Mac window uses the system [WebKit](https://developer.apple.com/documentation/webkit/wkwebview) renderer for the project chooser, the two editors and [Lantern Circuit](rollback.md). Command-4 opens the race. Its practice mode runs offline. A [custom URL handler](https://developer.apple.com/documentation/webkit/wkurlschemehandler) supplies only those pages. The Veyra compiler and preview run locally. The guide opens in your browser and needs a connection.

Command-B asks the open editor for generated C11 and, for a stage, a baked mesh. The native host writes the data to a new temporary directory. It combines those files with the bundled game player, invokes the system compiler and verifies the local signature. It never runs the game on your behalf. Both the editor and game use local ad-hoc signing. Shipping to other people involves [Developer ID signing and notarisation](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution).

For a browser build choose **Export**, then **Play offline**. For a renderer of your own, choose **Desktop project**. It includes a [C11 frame interface](desktop.md#run-without-a-window) and the portable simulation.

## Reproduce the editor check

In a checkout with the development dependencies installed, run `npm run test:studio-app` on macOS 14 or later. This check creates a separate bundle and a private WebKit data store. It saves a scene and a board, leaves a code edit unapplied, quits and reopens the editor, then retrieves the draft and reimports both files. It builds two games, checks that a second build at either path is rejected, verifies each local signature and replays one recorded tick. The test substitutes temporary destinations for the save panels. It also opens a race from the project chooser and checks two outcomes of a late interception. The test window is hidden, so it replays commands through the step controls. Browser tests exercise the real-time clock.
