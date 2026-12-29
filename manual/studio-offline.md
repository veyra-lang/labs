# Use Studio offline

Before a trip, save the [project chooser](https://veyra-lang.github.io/engine/studio/start.html) and both editors in the browser you plan to use. You can edit, play and export projects there without a connection.

1. Open **Offline** while online. The panel shows how much space the files need. Choose **Save offline** and wait for **Ready offline**.
2. Bookmark the project chooser, or add an app icon using the steps below.
3. Turn off your connection and reopen the chooser. Pick **Tidepost**, choose **Open in editor** and press **Play**. Select the Studio logo to return. Open a **3D stage** to try the other editor.
4. Choose **My projects** to resume a saved game or an unfinished script.

The download contains the chooser, the [2D editor](game-editor.md), the [stage editor](studio.md), six examples, Lantern Circuit, the app manifest and icons. Open **Network game** to race against the computer offline or play across tabs on one device. For a live WebRTC race with another device you need a working network. Links to the guide and the rest of the website still need a connection.

## Rehearse a trip without a connection with an agent

> In a disposable browser profile, save Studio for offline use, disconnect, open both editors and export a game. Restart the browser and verify the draft still opens. Confirm that removing the offline files leaves the project intact.

## Add an icon

| Device | Steps |
| --- | --- |
| Chrome or Edge | Select **Install Studio** in the Offline panel if offered. You can also use the browser's install menu. |
| iPhone or iPad | In Safari, tap **Share**, then **Add to Home Screen**. Choose **Open as Web App** when offered. [Apple's iPhone instructions](https://support.apple.com/en-euro/guide/iphone/iph42ab2f3a7/ios) |
| Mac with a recent Safari | Open **File**, then **Add to Dock**. [Apple's Mac instructions](https://support.apple.com/en-us/104996) |

Installing an icon is optional. [Browsers choose when to offer installation](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeinstallprompt_event). Dismissing a prompt leaves downloaded files in place.

**Open the installed app once while online.** It may have a separate library from the browser. Check **Offline** in the app and save the files again if needed. If a project is missing, return to the original browser, export a copy, then use **Open file** in the app. A link containing `#draft/` identifies a local project and carries none of the project data.

## Update, remove or recover

- Select **Offline** and **Check for updates**. If an update is available, choose **Save update**. The version and short file identifier help you tell two builds apart. Open a new tab to use the update. Existing editors stay open with their current code and drafts.
- Closing the panel cancels a download in progress. A broken connection, a mix of releases or a storage error leaves a previously completed download in place. Reconnect and retry. If the browser has already cleared the files, save the editors again.
- Choose **Remove offline files** and confirm with **Remove files**. This removes Studio's offline resources for this browser profile. It keeps the project library and any installed app icon. **Keep files** cancels the removal. Already open pages can keep running until closed.
- Before clearing site data, uninstalling an app or changing devices, export the projects you want to keep. In the stage editor use **Export** and **Working copy with draft** to include unfinished code. Browser storage can be [evicted under storage pressure](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria). Private browsing can discard data when you close the window.

## How the web copy works

Saving requires a secure connection or a local development address. Studio registers a [service worker](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/register) only when you choose to save. Its scope is the `studio/` folder. It serves the saved documents and their icons and manifest. Opening the guide, downloading another project or visiting a different page stays outside this file list.

The web build records each file's size and SHA-256 digest in `offline-files.json`. Studio checks all nine downloads before replacing the previous version in one IndexedDB transaction. This detects partial deployments and damaged transfers. Trust in the published file list still comes from the website's HTTPS connection. Browsers can check the worker script for updates separately.

Studio uses a separate database for the editor files. Saving or checking for updates sends no game, script or draft data. This web feature leaves the [macOS application](studio.md#run-studio-locally) and npm's bundled editors unchanged.

## Check a local build

From a repository checkout with dependencies installed, build the website. Run the tests after `docs/studio/` contains the four pages and `offline-files.json`.

```sh
node web/studio/build.mjs
node web/studio/offline/build.mjs
node --test tests/studio-offline.test.mjs
node tools/studio-offline-test.mjs
```

The browser test serves the site under a local subdirectory and uses temporary Chromium and WebKit profiles. It refuses connections during the offline sections and closes and reopens each browser. It checks a broken file, an interrupted transfer, an injected storage quota error and a successful update while an editor is open. It then verifies the draft after removing the offline files.

The test checks Chromium's installability report and uses a simulated dismissal to exercise the button response. The operating system's installation dialog and a physical phone need a separate manual check.
