// Rendering budgets. The fourth manual preset shares the High world/model
// tables. Only renderers with their own extra detail use the fourth index.
export const LARGE_FIELD = 12

// three.js RGBFormat and UnsignedInt101111Type. The HDR scene, reflection
// and bloom hold light, and no later pass reads their alpha channel.
export const RGB11 = { format: 1022, type: 35899 }

/** Test the actual float renderbuffer format once per renderer. A card
 * supporting four samples on RGBA8 need not support two on packed HDR. */
export function supportsRGB11(renderer) {
  const gl = renderer?.getContext?.()
  if (!gl?.R11F_G11F_B10F || !gl.getExtension?.('EXT_color_buffer_float')) return false
  const rates = gl.getInternalformatParameter?.(gl.RENDERBUFFER, gl.R11F_G11F_B10F, gl.SAMPLES)
  return !!rates?.includes(2)
}

export function budget({
  quality,
  handheld,
  saver,
  cores,
  memory,
  texture = 8192,
  samples = 4,
  autoDrivers = 0,
  theme,
}) {
  const ultra = quality === 3
  const weak = memory <= 2 || cores <= 2 || texture <= 4096 || samples < 2
  const compact = weak || handheld || saver || memory <= 4 || texture < 16384
  const full = ultra && !compact
  // Only an automatically selected High race can use this budget. Keep
  // the main picture at full resolution while trimming auxiliary passes.
  const highField = quality === 2 && !compact && autoDrivers >= LARGE_FIELD
  // A snowy road shades the walls of every rut and writes its own depth.
  // Keep its full resolution, lighting, reach and tread detail. Spare the
  // bandwidth of the extra samples and broad glow on these tracks.
  const winter = quality > 0 && (theme === 'slush' || theme === 'lights' || theme === 'ice')
  return {
    highField,
    winter,
    ultra,
    full,
    base: ultra ? (weak ? 1 : 2) : quality,
    maximum: texture,
    // Smaller devices keep the same surface and paint shaders. Bound render
    // targets independently of CSS or screen density, also after rotation.
    pixels: weak || saver ? 1.55e6 : compact ? 2.75e6 : 5.15e6,
    shadow: full ? 3072 : weak ? 1024 : (compact && !ultra) || highField ? 1536 : 2048,
    samples: Math.min(samples, compact || highField || winter ? 2 : 4),
    filter: full ? 12 : ultra ? 8 : 4,
  }
}

export function ratio(budget, scene, quality, width, height, density) {
  const dpr = Math.max(0.5, density || 1)
  const pit = scene === 'pit'
  const limit = (pit ? [1740, 2350, 3100] : [1250, 1960, 2550])[quality]
  const high = budget?.ultra
  const area = high ? budget.pixels : (limit * limit) / 1.7778
  const edge = Math.min(budget?.maximum || 8192, high ? 4096 : 3584)
  return Math.min(
    high ? Math.min(2.4, dpr * 1.25) : Math.min(quality === 0 ? 1.5 : 2, dpr),
    Math.sqrt(area / (width * height)),
    edge / Math.max(width, height),
  )
}
