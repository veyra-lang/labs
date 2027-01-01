// The number that players see in the menu and in the settings. Raise it with
// every published change, also a small one.
export const VERSION = '2.8.0'

// The CDN and the browser may still have the last deployment cached.
// Version both halves of the audio processor and all replaced photographs
// together. Keep the public path stable for the offline cache.
const changed =
  /^(?:assets\/(?:scout\/\d+|pit\/(?:24-bay|27-mobile-bay|bay-[\w-]+))\.jpg|pack\/(?:motors\.(?:js|wasm)|things\.js|room\.js|rover\.wasm|scout-50\.jpg|online\.jpg|parts\.webp)|index\.html|offline\.json)$/
export const releasePath = name => (changed.test(name) ? name + '?v=' + VERSION : name)
