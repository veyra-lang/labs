// Test the actual shipping dictionaries. No web service or game account.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, readFile, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  resolveLanguage,
  supportedLanguage,
  languages,
  dictionaryFile,
  preferenceKey,
} from '../web/rover-pack/i18n/languages.mjs'
import { checkedTranslations, translator } from '../web/rover-pack/i18n/phrases.mjs'
import { writeLanguages } from '../web/rover-pack/i18n/build.mjs'
import { releasePath, VERSION } from '../web/rover-pack/version.mjs'
import { what, how } from '../web/rover-pack/advice.mjs'
import { note } from '../web/rover-pack/course/plans.mjs'
import { placeLabel } from '../web/rover-pack/i18n/view.mjs'
import { receipt } from '../web/rover-pack/tally.mjs'
import es from '../web/rover-pack/i18n/messages/es.mjs'
import ru from '../web/rover-pack/i18n/messages/ru.mjs'
import fa from '../web/rover-pack/i18n/messages/fa.mjs'

test('only supported language tags select a file; manual selection wins over verified Telegram and browser suggestions', () => {
  assert.deepEqual(
    languages.map(([code]) => code),
    ['en', 'es', 'pt-BR', 'de', 'fr', 'it', 'tr', 'zh-Hans', 'ja', 'fa', 'kk', 'ru'],
  )
  assert.equal(preferenceKey, 'rover-rally-language')
  assert.deepEqual(resolveLanguage('en', 'fa', ['de']), {
    language: 'en',
    preferred: 'en',
    source: 'manual',
  })
  assert.deepEqual(resolveLanguage('auto', 'pt', ['de']), {
    language: 'pt-BR',
    preferred: 'auto',
    source: 'telegram',
  })
  assert.deepEqual(resolveLanguage(null, 'not-a-language', ['zz', 'fa-IR', 'de']), {
    language: 'fa',
    preferred: 'auto',
    source: 'browser',
  })
  assert.deepEqual(resolveLanguage(null, null), {
    language: 'en',
    preferred: 'auto',
    source: 'default',
  })
  for (const tag of ['zh', 'zh-CN', 'zh-Hans-CN', 'ZH_hant_HK'])
    assert.equal(supportedLanguage(tag), 'zh-Hans')
  assert.equal(supportedLanguage('es-419'), 'es')
  assert.equal(supportedLanguage('kk_Cyrl_KZ'), 'kk')
  for (const tag of [null, {}, 'auto', 'en/', '../fa', 'ru.js', 'fr?site', '    ', ['es']])
    assert.equal(supportedLanguage(tag), '')
})

test('localized values validate every named placeholder, including each plural form', () => {
  for (const input of [
    null,
    [],
    {},
    { Play: '' },
    { '{n} laps': 'laps' },
    { '{n} laps': { one: '{n}', few: 'missing', other: '{n}' } },
    { Lap: null },
  ]) {
    assert.throws(() => checkedTranslations(input))
  }
  assert.deepEqual(checkedTranslations({ Go: 'Vamos' }), { Go: 'Vamos' })
})

test('HUD, weather, rankings and notices use the right order, grammar and unchanged values', () => {
  const { translate: t, format: f } = translator('ru', ru)
  assert.equal(t('1 bot'), '1 бот')
  assert.equal(t('2 bots'), '2 бота')
  assert.equal(t('5 bots'), '5 ботов')
  assert.equal(t('11 bots'), '11 ботов')
  assert.equal(t('21 bots'), '21 бот')
  assert.equal(t('32 bots'), '32 бота')
  assert.equal(t('Sunshade Loop · 200 bots'), 'Sunshade Loop · 200 ботов')
  assert.equal(t('Lap 3 / 5'), 'Круг 3 / 5')
  assert.equal(t('  +12 credits  '), '  +12 монет  ')
  assert.equal(t('20 drivers'), '20 гонщиков')
  assert.equal(t('Sunshade Loop'), 'Sunshade Loop')
  assert.equal(t('Open Back'), f('Open {name}', { name: 'Back' }))
  assert.equal(t('Back beat your time'), f('{name} beat your time', { name: 'Back' }))
  assert.equal(t('25.081'), '25.081')
  assert.equal(t('Кирилл'), 'Кирилл')
  assert.equal(t('Clear → Rain'), ru['Clear weather'] + ' → ' + ru.Rain)
  assert.doesNotMatch(t('Dry, strong wind after about 20 seconds, then it passes'), /[A-Za-z]/)
  assert.ok(t('Dry, strong wind after about 20 seconds').includes('20'))
  assert.equal(t('Sat: not driven'), 'сб: без заезда')
  const text = translator('es', es)
  const first = 'Hold the brake to reverse. Slide up from the gas to use an installed turbo.'
  const last = 'Hold the camera to look back.'
  assert.equal(text.translate(first + ' ' + last), es[first] + ' ' + es[last])
  const bidi = translator('fa', fa)
  assert.ok(
    bidi.translate('Player: Race, level 12, 5 of 9 achievements').includes('\u2068Race\u2069'),
  )
  assert.ok(bidi.format('Open {name}', { name: '$&<script>' }).includes('$&<script>'))
})

test('all shipping languages include the same text and advice for every original route; JSON uses the offline release path', async () => {
  const out = await mkdtemp(path.join(tmpdir(), 'rover-lang-'))
  try {
    await mkdir(path.join(out, 'pack'))
    await writeLanguages(out)
    assert.ok(Object.keys(es).length > 2900)
    for (const [code] of languages.slice(1)) {
      const file = dictionaryFile(code)
      assert.equal(releasePath(file), file + '?v=' + VERSION)
      const raw = await readFile(path.join(out, file), 'utf8')
      assert.ok(Buffer.byteLength(raw) < 350000)
      const dict = checkedTranslations(JSON.parse(raw))
      assert.deepEqual(Object.keys(dict).sort(), Object.keys(es).sort())
      for (const key of [
        'Game language',
        'Solo race',
        'Follow',
        'Race setup',
        'Daily visit',
        'From day 2',
        'Tilt steering',
        'Open in Telegram',
        'World rankings',
        'Sound lab',
        'Track of the day',
        'Map challenge',
        'Open {name}',
        'Room chat',
        'Back',
      ])
        assert.ok(dict[key], code + ' ' + key)
      for (let id = 0; id <= 70; id++)
        for (const s of [what(id).split(' · ').at(-1), how(id, note(id)?.hint)])
          if (s) assert.ok(dict[s], code + ' track ' + id + ' ' + s)
    }
    await assert.rejects(readFile(path.join(out, dictionaryFile('en'))), { code: 'ENOENT' })
  } finally {
    await rm(out, { recursive: true, force: true })
  }
})

test('real earnings and room controls keep their meanings even when a verb also opens a custom map', async () => {
  const normal = { credits: 11, balance: 71, gained: 95, total: 95, items: [] }
  const promoted = {
    credits: 231,
    balance: 11260,
    gained: 380,
    total: 1528,
    items: ['Sunrise underglow', 'First win sticker'],
  }
  const max = { credits: 0, balance: 8502, gained: 1, total: 1000000000, items: [] }
  for (const [code] of languages.slice(1)) {
    const dict = (await import('../web/rover-pack/i18n/messages/' + code + '.mjs')).default
    const t = translator(code, dict)
    for (const row of [normal, promoted, max]) {
      const input = receipt({ receipt: row }).match(/aria-label="([^"]*)"/)[1]
      const spoken = t.translate(input)
      assert.ok(spoken.startsWith(dict['Race earnings']), code + ' ' + spoken)
      assert.ok(spoken.includes(dict.Balance))
      assert.ok(spoken.includes(row.balance.toLocaleString('en-US')))
      assert.ok(spoken.includes(dict['Show details']))
      assert.ok(!/earnings\.|Full breakdown|credits, balance/.test(spoken))
      if (row === promoted) assert.ok(spoken.includes(dict['Sunrise underglow']))
    }
    assert.equal(t.translate('Open place 3'), t.format('Open place {n}', { n: 3 }))
    assert.equal(
      t.translate('Invite a friend · Place 4'),
      t.format('Invite a friend · Place {n}', { n: 4 }),
    )
    assert.equal(
      t.translate('Race. Change the rover'),
      t.format('{name}. Change the rover', { name: 'Race' }),
    )
    assert.equal(
      t.translate('Chase Back on Garage, 12.816'),
      t.format('Chase {name} on {map}, {time}', { name: 'Back', map: 'Garage', time: '12.816' }),
    )
    assert.equal(t.translate('Open Garage'), t.format('Open {name}', { name: 'Garage' }))
  }
})

test('new rewards are announced individually; private names remain data', () => {
  const t = translator('ru', ru)
  assert.equal(
    t.translate('First finish sticker · New best lap sticker'),
    'Наклейка ' + ru['First finish'] + ' · Наклейка ' + ru['New best lap'],
  )
  assert.equal(
    t.translate('Sunrise underglow · Night Driver module'),
    ru['Sunrise underglow'] + ' · Модуль Night Driver',
  )
  assert.equal(
    t.translate('Ember trail · Duck horn'),
    ru['Turbo trail'] + ' · ' + ru.Ember + ' · ' + ru.Horn + ' · ' + ru.Duck,
  )
  assert.equal(
    t.translate('Open First finish sticker'),
    t.format('Open {name}', { name: 'First finish sticker' }),
  )
  const row = {
    credits: 31,
    balance: 91,
    gained: 250,
    total: 250,
    items: ['First finish sticker', 'Ember trail'],
  }
  const label = receipt({ receipt: row }).match(/aria-label="([^"]*)"/)[1]
  const spoken = t.translate(label)
  assert.ok(spoken.includes(ru['First finish']))
  assert.ok(spoken.includes(ru.Ember))
  assert.doesNotMatch(spoken, /Full breakdown|First finish|trail|credits/)
})

test('a finish uses the locale of the surrounding panel for place and medal labels', async () => {
  assert.equal(placeLabel('ru', '1st', null, true), '№1')
  assert.equal(placeLabel('ru', '3rd'), '3-е')
  assert.equal(placeLabel('ru', 'st', '21'), '-е')
  assert.equal(placeLabel('fr', '1st'), '1er')
  assert.equal(placeLabel('fr', 'nd', '2'), 'e')
  assert.equal(placeLabel('ja', '20th'), '20位')
  assert.equal(placeLabel('en', '11th'), '11th')
  for (const [id] of languages.slice(1)) {
    const { default: dict } = await import('../web/rover-pack/i18n/messages/' + id + '.mjs')
    const t = translator(id, dict)
    for (const label of ['Bronze medal', 'Silver medal', 'Gold medal', 'Author medal']) {
      assert.ok(dict[label], id + ' ' + label)
      assert.notEqual(t.translate(label), label, id + ' ' + label)
    }
  }
})
