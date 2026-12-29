export const platformMap = {
  'linux-x64': 'x86_64-linux-gnu.2.17',
  'linux-arm64': 'aarch64-linux-gnu.2.17',
  'win32-x64': 'x86_64-windows-gnu',
  'win32-arm64': 'aarch64-windows-gnu',
}
export const desktopTargets = ['macos', ...Object.keys(platformMap)]
export const targets = Object.freeze([
  'web',
  'source',
  'abi',
  ...desktopTargets,
  'android',
  'ios',
  'unreal',
  'steam',
])

function numeric(value) {
  if (!Number.isSafeInteger(value) || value < 1 || value > 4294967295)
    throw Error('Use numeric Steam app and depot IDs assigned in Steamworks.')
  return value
}
export function steamConfig(config) {
  const appId = numeric(config?.appId)
  if (!config?.depots || typeof config.depots !== 'object' || Array.isArray(config.depots))
    throw Error('Map each desktop target to its own Steam depot ID.')
  const names = Object.keys(config.depots).sort()
  if (!names.length || !names.every(name => desktopTargets.includes(name)))
    throw Error('Steam depots must refer to supported desktop targets.')
  const ids = names.map(name => numeric(config.depots[name]))
  if (new Set(ids).size !== names.length) throw Error('Steam depot IDs must be unique.')
  const description = config.description ?? 'Veyra game build'
  if (
    typeof description !== 'string' ||
    !description.trim() ||
    /["\\\x00-\x1f]/.test(description) ||
    description.length > 120
  )
    throw Error('Use a short Steam description without quotes, backslashes or line breaks.')
  return { appId, depots: Object.fromEntries(names.map((name, i) => [name, ids[i]])), description }
}

export function mobileChoice(targets, requested) {
  const hasPhone = targets.includes('ios') || targets.includes('android')
  if (requested !== undefined && !['webview', 'native'].includes(requested))
    throw Error('Choose a mobile runtime of webview or native.')
  if (!hasPhone && requested !== undefined)
    throw Error('Select Android or iOS for a mobile runtime.')
  return hasPhone ? (requested ?? 'webview') : undefined
}
