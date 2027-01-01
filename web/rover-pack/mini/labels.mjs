// The normal language pack is deliberately unavailable before authorization.
// Keep that first screen readable without loading a profile or external code.
import { reopen, unavailable, refresh, relaunch } from './session.mjs'

export const loader = 'Opening the garage'
const texts = [loader, reopen, 'Open in Telegram', unavailable, 'Try again', refresh]
const labels = {
  ru: [
    'Открываем гараж',
    'Открой игру заново в Telegram.',
    'Открыть в Telegram',
    'Нет связи.',
    'Повторить',
    'Обнови игру и попробуй ещё раз.',
  ],
  kk: [
    'Гараж ашылуда',
    'Ойынды Telegram арқылы қайта аш.',
    'Telegram арқылы ашу',
    'Байланыс жоқ.',
    'Қайта көру',
    'Ойынды жаңартып, қайтала.',
  ],
  ja: [
    'ガレージを開いています',
    'Telegramからゲームを開き直してください。',
    'Telegramで開く',
    '接続できません。',
    '再試行',
    'ゲームを更新して再試行してください。',
  ],
  zh: [
    '正在打开车库',
    '请在Telegram中重新打开游戏。',
    '在Telegram中打开',
    '网络未连接。',
    '重试',
    '请更新游戏后重试。',
  ],
  de: [
    'Garage wird geöffnet',
    'Öffne das Spiel erneut in Telegram.',
    'In Telegram öffnen',
    'Keine Verbindung.',
    'Erneut versuchen',
    'Aktualisiere das Spiel und versuche es erneut.',
  ],
  fr: [
    'Ouverture du garage',
    'Rouvre le jeu dans Telegram.',
    'Ouvrir dans Telegram',
    'Hors connexion.',
    'Réessayer',
    'Mets à jour le jeu et réessaie.',
  ],
  es: [
    'Abriendo el garaje',
    'Vuelve a abrir el juego en Telegram.',
    'Abrir en Telegram',
    'Sin conexión.',
    'Reintentar',
    'Actualiza el juego e inténtalo de nuevo.',
  ],
  it: [
    'Apertura del garage',
    'Riapri il gioco su Telegram.',
    'Apri in Telegram',
    'Nessuna connessione.',
    'Riprova',
    'Aggiorna il gioco e riprova.',
  ],
  pt: [
    'Abrindo a garagem',
    'Reabra o jogo no Telegram.',
    'Abrir no Telegram',
    'Sem conexão.',
    'Tentar de novo',
    'Atualize o jogo e tente novamente.',
  ],
  tr: [
    'Garaj açılıyor',
    'Oyunu Telegram’da yeniden aç.',
    'Telegram’da aç',
    'Bağlantı yok.',
    'Tekrar dene',
    'Oyunu güncelleyip tekrar dene.',
  ],
  fa: [
    'در حال باز کردن گاراژ',
    'بازی را دوباره در تلگرام باز کن.',
    'باز کردن در تلگرام',
    'ارتباط قطع است.',
    'تلاش دوباره',
    'بازی را به‌روز کن و دوباره تلاش کن.',
  ],
}
const relaunchHint = {
  ru: 'Запусти Rover Rally заново из библиотеки Steam.',
  kk: 'Rover Rally ойынын Steam жинағынан қайта аш.',
  ja: 'SteamライブラリからRover Rallyを起動し直してください。',
  zh: '请从Steam库重新启动Rover Rally。',
  fr: 'Relance Rover Rally depuis ta bibliothèque Steam.',
  de: 'Starte Rover Rally aus deiner Steam-Bibliothek neu.',
  it: 'Riavvia Rover Rally dalla libreria di Steam.',
  es: 'Vuelve a abrir Rover Rally desde tu biblioteca de Steam.',
  pt: 'Reinicie o Rover Rally na sua biblioteca Steam.',
  fa: 'بازی Rover Rally را دوباره از کتابخانهٔ Steam اجرا کن.',
  tr: 'Rover Rally’yi Steam kütüphanenden tekrar başlat.',
}
export function beforeGame(text) {
  const language = navigator.language?.toLowerCase().split('-')[0]
  if (text === relaunch) {
    const lang = globalThis.RoverPack?.locale?.().split('-')[0] ?? language
    return relaunchHint[lang] ?? text
  }
  return globalThis.RoverPack ? text : (labels[language]?.[texts.indexOf(text)] ?? text)
}
