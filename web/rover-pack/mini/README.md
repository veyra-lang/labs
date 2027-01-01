# Rover Rally in Telegram

Point the main Mini App for `@rovers_game` at the HTTPS game URL with `?mini=telegram`. Enable the matching Telegram verifier on the game server before distributing links. Browser and installed game URLs stay unchanged.

For invitations use the [main Mini App link format](https://core.telegram.org/bots/webapps#launching-the-main-mini-app). The Mini App copies room and map links in this format and uses them in room QR codes. These are syntax examples, not live invitations.

* `https://t.me/rovers_game?startapp=room_ABCDE` opens the invitation. The player presses Join.
* `https://t.me/rovers_game?startapp=map_1234` opens published map 1234.
* `https://t.me/rovers_game?startapp=map_1234_FACER` also includes the driver's challenge when a verified target is available.

Only the validated launch's start parameter selects the destination. URL fields such as `tgWebAppStartParam`, `room` and `map` cannot override it. Browser map and room links still work in the browser.

## WebView lifecycle

The inline bootstrap waits for the server to authenticate the signed launch before evaluating the game, reading slots or opening collections. It removes the incoming hash from browser history immediately. The credential remains in memory for the authenticated session. Session storage holds a per-WebView random nonce, never launch data. A fresh device needs a fresh launch. A WebView without an authenticated launch cannot select a guest, an offline driver or a cached Telegram profile.

The first choice commits an ordinary factory starter before the game accepts races. An existing career starts behind a sync screen until the verified server identity, save, files, and any device journal agree. The private slot uses the game's numeric player ID and tag. Its name cannot be stored in the browser driver list. Users choose the name and picture they want other racers to see. The Telegram account button opens status and the normal typed-tag deletion confirmation, without transfer or switch controls.

The adapter uses the [official Telegram web events](https://core.telegram.org/api/web-events) and handles native mobile, desktop and web clients. If a [WebApp interface](https://core.telegram.org/bots/webapps#initializing-mini-apps) is already available, it delegates to it. The site needs no cross-origin script or new CSP privilege. Only UI events pass through the visual bridge. No Telegram user identities, messages or launch data are sent to parent frames.

## Local checks

Use Node 22 and the same raw game site as the ordinary builder. The optional release argument checks a minified copy against the same loopback service without modifying release files.

```sh
node --test tests/rover-online-mini-client.test.mjs
node web/rover-pack/build.mjs --from="$VEYRA_SITE" --out=.tmp/mini-release
node tools/rover-telegram-test.mjs --from="$VEYRA_SITE" --release=.tmp/mini-release
node tools/rover-telegram-test.mjs --from="$VEYRA_SITE" --release=.tmp/mini-release --webkit
```

The browser checks use synthetic launch fixtures only. They exercise a real local socket, a browser with two drivers, distinct Mini App profiles, reconnection during the starter purchase, a verified lap, a second device, a real private lobby and QR link, a community challenge, and explicit deletion. They do not test live Telegram configuration or the installed clients themselves.

## Packaged Steam client

The production app uses `rover://app/index.html` with a sandboxed preload. The renderer calls `RoverSteam.login(print, rules)` and accepts only the Steam session format. The game must receive the same platform, public game ID and driver tag in the server handshake. The launcher owns all platform tickets. Neither the Steam ID nor the ticket belongs in this renderer, its user settings, share links, console output or test artifacts.

On a normal URL the game ignores any desktop bridge. A packaged preview needs an explicit `RoverLocalPreview === true` and no Steam bridge. It can drive with an isolated local garage and cannot connect to the game server. Missing, invalid or revoked production grants stop at the launch screen. They cannot silently become a local profile.

The Friends tab opens the native friends list. In a private room, a free place opens the game's invitation picker. Only **Invite via Steam** calls the overlay, where the player chooses whom to invite. The room code is never attached to the public status. A host or guest who leaves the room, starts a race, loses the connection or disables the invitation automatically withdraws private lobby presence. Incoming invitations wait through races, other rooms and modal dialogs and require an explicit Join. The account screen still supports typed-confirmation deletion. Device transfers and switching remain limited to browser profiles.

The six supported achievements are `FIRST_FINISH`, `FIRST_WIN`, `FIRST_MEDAL`, `FIRST_PUBLISH`, `FIRST_RANKED` and `LEVEL_10`. Only identifiers listed in the current server's authenticated `me.steamAchievements` can be passed to the preload. The overlay must handle previously activated achievements idempotently.

### Desktop smoke checks

```sh
node --test tests/rover-online-steam-client.test.mjs tests/rover-online-mini-client.test.mjs
node tools/rover-steam-test.mjs --from="$VEYRA_SITE"
node tools/rover-steam-test.mjs --from="$VEYRA_SITE" --webkit
node tools/rover-telegram-test.mjs --from="$VEYRA_SITE" --layouts
```

These are loopback tests with fictitious identities. To drive the renderer in browsers without custom-scheme support, the harness supplies the desktop origin only to the disposable lab page. It exercises the same authenticated socket, purchases, race verification, rewards, privacy checks and invitations. The shipped page has no query switch for desktop sign-in. Native signed-in Steam operation still requires a registered game and a real staging build.
