# Interface languages

English is the source text. Each file in `messages/` exports an object keyed by that exact text.
Only its JSON output ships. Normal play fetches the selected language from this game’s origin.
English needs no fetch. The optional offline installation includes all languages in its verified asset list.

The Settings selector stores a local preference in `rover-rally-language`. Auto removes the preference.
Automatic resolution tries the verified Telegram language, the browser's ordered preferences and English.
Call `RoverPack.refreshLanguage()` when the verified language becomes available. The `rover-language`
window event reports `{language, preferred, source}` after a successful change. Failed or superseded
requests preserve the current interface and saved choice.

## Adding a label

- Add the English phrase to every translation file. Keep all named placeholders. A plural value can
  map the categories of `Intl.PluralRules` to strings, with a required `other` fallback.
- Use `pack.language.t(key, args)` for formatted text and `pack.language.text.translate(phrase)`
  for composed text. In HTML, escape the final text exactly once. Prefer `textContent`.
- Protect free-form text, chat, driver names and map names with `translate="no"` on their own wrapper.
  Keep localizable verbs and descriptions outside that wrapper. Dropdown options need explicit values.
- Normal menus translate text nodes and accessibility labels in place. Use `pack.language.scan(node)`
  for newly mounted UI inside the racing HUD or replay. A broad observer would be too expensive
  for positions, timing, weather and 200 rival labels. Use `pack.language.hud(node, text)` for a
  reused event label. Never put translated text into wire packets or simulation state.

## Local checks

Run `node --test tests/rover-language.test.mjs` and
`node tools/rover-language-test.mjs --from=/path/to/site --shots=/tmp/rover-lang --offline`
with Node 22. Repeat with `--webkit` for WebKit. The optional offline check saves a disposable
copy, goes offline, reloads and changes language. The test deliberately rejects one text request
to verify fallback. Its preview server runs on loopback and uses a disposable profile.
