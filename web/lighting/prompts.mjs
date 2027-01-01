// Shared by the field guide and landing page. Keep every request
// useful on its own when pasted into a coding agent.
export const prompts = Object.freeze({
  noise:
    'Give the blue planet uneven mineral bands with seamless procedural noise. Keep its silhouette round.',
  normal:
    'Add a fine hammered normal map to the brass rings. Break up the highlights without changing the ring outlines.',
  roughness:
    'Polish the raised edges of the dial and leave the tarnished brass matte. Use a roughness map to vary the width of the highlights.',
  occlusion:
    'Add soft contact shading with ambient occlusion under the pedestal and between its stacked rings. Keep the open floor bright.',
  environment:
    'Light the room with a warm HDR sky. Reflect the bright sky behind the arches in the brass without washing out the shadows.',
  shadows:
    'Soften the dial’s shadow across the stone floor. Keep the thin bands of sunlight between the window bars distinct.',
  reflection:
    'Reflect the whole mechanism in the polished floor with a mirrored camera. Keep the reflection aligned as I orbit the dial.',
  scattering:
    'Let sunlight scatter inside the amber sphere. Make its thin rim glow while keeping the mineral veins visible.',
  particles:
    'Float a few bright dust motes through the light by the windows. Give each a slow, repeatable drift and leave the dial easy to read.',
  shafts:
    'Trace soft shafts of sunlight through the arches. Let the columns interrupt the light and keep the air around the dial clear.',
  blur: 'Add a short motion-blur trail to the orbiting moons. Keep the stationary pedestal and Roman numerals sharp.',
  grade:
    'Warm the gold highlights and cool the shadows in the stone arches. Preserve the blue planet’s colour and the amber texture.',
  bloom:
    'Give the brightest edges of the amber sun a subtle halo. Keep the dark enamel and the Roman numerals clear.',
  focus:
    'Focus the lens on the dial. Soften the nearest leaves and the distant arches while keeping the brass markings legible.',
  vignette:
    'Darken the four corners gently to draw attention to the amber sphere. Keep the red berries visible at the edges.',
  grain:
    'Add fine film grain to the smooth shadows on the far wall. Keep the minute marks crisp and freeze the grain when paused.',
})
export function promptFor(id) {
  if (!Object.hasOwn(prompts, id)) throw RangeError('Unknown lighting effect.')
  return prompts[id]
}
