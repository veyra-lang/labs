import { channels, looks, qualities } from '../../packages/engine/lighting/presets.mjs'
const aliases = Object.freeze({
  'procedural-noise': 'noise',
  'normal-map': 'normal',
  'normal-maps': 'normal',
  'roughness-map': 'roughness',
  'roughness-maps': 'roughness',
  'ambient-occlusion': 'occlusion',
  ao: 'occlusion',
  ssao: 'occlusion',
  hdri: 'environment',
  'hdri-sky': 'environment',
  'soft-shadows': 'shadows',
  shadow: 'shadows',
  'planar-reflection': 'reflection',
  sss: 'scattering',
  'subsurface-scattering': 'scattering',
  volume: 'shafts',
  'volumetric-light': 'shafts',
  'motion-blur': 'blur',
  'color-grade': 'grade',
  'depth-of-field': 'focus',
  'film-grain': 'grain',
})
export function lightingAddress(search, { mobile = false, reduced = false } = {}) {
  const q = new URLSearchParams(search)
  const number = (id, lo, hi, fallback) => {
    const text = q.get(id)
    const n = Number(text)
    return text?.trim() && Number.isFinite(n) && n >= lo && n <= hi ? n : fallback
  }
  const key = q.get('effect')
  const id = Object.hasOwn(aliases, key) ? aliases[key] : key
  const compare = q.get('compare') === '1'
  return {
    id: channels.includes(id) ? id : 'environment',
    amount: q.has('amount') ? number('amount', 0, 100, null) : null,
    difference: compare && q.get('diff') === '1',
    compare,
    split: number('split', 0, 100, 50),
    seconds: number('t', 0, 24, 0.5),
    preset: Object.hasOwn(looks, q.get('preset')) ? q.get('preset') : 'honey',
    quality: Object.hasOwn(qualities, q.get('quality'))
      ? q.get('quality')
      : mobile
        ? 'economy'
        : 'balanced',
    play: !compare && !q.has('t') && !reduced,
  }
}
export function shareLighting({
  id,
  preset,
  quality,
  compare,
  split,
  seconds,
  amount,
  difference,
}) {
  const q = new URLSearchParams({ effect: id, preset, quality, t: seconds.toFixed(2) })
  if (Number.isFinite(amount)) q.set('amount', String(amount))
  if (compare && difference) q.set('diff', '1')
  if (compare) {
    q.set('compare', '1')
    q.set('split', String(split))
  }
  return '?' + q.toString()
}
