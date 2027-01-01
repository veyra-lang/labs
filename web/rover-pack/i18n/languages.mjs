// Public autonyms, in menu order. Tags never come from a request URL.
export const languages = [
  ['en', 'English'],
  ['es', 'Español'],
  ['pt-BR', 'Português (Brasil)'],
  ['de', 'Deutsch'],
  ['fr', 'Français'],
  ['it', 'Italiano'],
  ['tr', 'Türkçe'],
  ['zh-Hans', '简体中文'],
  ['ja', '日本語'],
  ['fa', 'فارسی'],
  ['kk', 'Қазақша'],
  ['ru', 'Русский'],
]
const supported = new Map(languages.map(([id]) => [id.split('-')[0], id]))
export function supportedLanguage(input) {
  if (
    typeof input !== 'string' ||
    input.length > 64 ||
    !/^[a-z]{2,3}(?:[-_][a-z0-9]{1,8})*$/i.test(input)
  )
    return ''
  return supported.get(input.toLowerCase().split(/[-_]/)[0]) ?? ''
}
export function resolveLanguage(preferred, telegram, browser = [], steam = '') {
  const choice = supportedLanguage(preferred)
  if (choice) return { language: choice, preferred: choice, source: 'manual' }
  const client = supportedLanguage(steam)
  if (client) return { language: client, preferred: 'auto', source: 'steam' }
  const mini = supportedLanguage(telegram)
  if (mini) return { language: mini, preferred: 'auto', source: 'telegram' }
  for (const tag of browser) {
    const language = supportedLanguage(tag)
    if (language) return { language, preferred: 'auto', source: 'browser' }
  }
  return { language: 'en', preferred: 'auto', source: 'default' }
}
export const dictionaryFile = id => 'pack/i18n-' + id + '.json'
export const preferenceKey = 'rover-rally-language'
