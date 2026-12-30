// The shader of the road, seen from the side of light: how bright water may shine,
// and lines that stay calm when they get thinner than a pixel. The shader itself
// belongs to the area `ground`; these are single lines of it.
import { put } from './shade.mjs'

export const CALM = [
  // Two pavings meet: the size of a pixel was measured across the border, so the
  // pixels there read the smallest picture and became a dotted line that jumps.
  [
    'vec2 dy = dFdy(st)*.2421875;',
    `vec2 dy = dFdy(st)*.2421875;
    dx*=min(1.,.26*length(dFdx(vSite))/max(length(dx),1e-7));
    dy*=min(1.,.26*length(dFdy(vSite))/max(length(dy),1e-7));`,
  ],
  // A white line near the edge. Drawn as a share of the pixel, it never blinks.
  [
    'float stripe=1.-smoothstep(.022,.037,abs(edge-.106));',
    `float hair=max(fwidth(edge),.0001);
    float stripe=clamp((.03+.5*hair-abs(edge-.106))/max(hair,.012),0.,1.)*min(1.,.06/hair);`,
  ],
  // Rings of rain that are too small to see.
  [
    'float intensity=(1.-smoothstep(.0,.046,ring))*(1.-age)*.075*liquid;',
    `vec2 drops=fwidth(cellPoint);
    float intensity=(1.-smoothstep(.0,.046,ring))*(1.-age)*.075*liquid*(1.-smoothstep(.03,.12,max(drops.x,drops.y)));`,
  ],
]

/** Waves too small for a pixel make the water rougher instead of blinking. */
export const ROUGH = `
  {
    vec3 across=dFdx(normal),along=dFdy(normal);
    float bend=min(.2,.5*(dot(across,across)+dot(along,along)));
    float wide=roughnessFactor*roughnessFactor;
    roughnessFactor=sqrt(sqrt(min(1.,wide*wide+bend)));
  }
  #include <lights_physical_fragment>`

/**
 * Light that is no number or far too bright, as it happens at the joints of
 * kerbs, where a face has no area. One such pixel spoils its neighbours.
 */
export const SANE = `
  if(!(dot(abs(outgoingLight),vec3(1.))<1e4)) outgoingLight=diffuseColor.rgb*.25;
  outgoingLight=min(outgoingLight,vec3(9.));
  #include <opaque_fragment>`

export function calm(shader) {
  let f = shader.fragmentShader
  for (const [a, b] of CALM) f = put(f, a, b)
  // Sun on damp stones: one soft shine instead of a glitter that boils while driving.
  const DAMP = `
  material.roughness=sqrt(sqrt(min(1.,pow(material.roughness,4.)+(.028*film+.004)*(1.-.92*liquid))));`
  f = put(f, '#include <lights_physical_fragment>', ROUGH + DAMP)
  // The mirror: rough water shows a softer picture. Far away the small waves are averages.
  f = put(
    f,
    'sky=mix(sky,texture2D(reflection,reflUV).rgb,rimFade);',
    `float haze=clamp(roughnessFactor*7.-.9,0.,4.);
    sky=mix(sky,min(textureLod(reflection,reflUV,haze).rgb,vec3(4.)),rimFade);`,
  )
  f = f.replace(/smoothstep\(\.0,\.08,min\(min\(reflUV/, 'smoothstep(.0,.03,min(min(reflUV')
  // The game's light pictures show lamps of a room. On a wet road they became white
  // fields in bends. Water shows the mirror above instead.
  f = put(
    f,
    '#include <lights_fragment_end>',
    `#include <lights_fragment_end>
    float watery=clamp(.3*film+.9*liquid,0.,1.);
    reflectedLight.indirectSpecular*=1.-.9*watery;
    // Sun and moon on water: a streak, not a field. The brightest place keeps its stones.
    vec3 shine=reflectedLight.directSpecular;
    float most=max(shine.r,max(shine.g,shine.b));
    reflectedLight.directSpecular=shine*mix(1.,.8,watery)/(1.+1.15*most);`,
  )
  f = put(f, '#include <opaque_fragment>', SANE)
  shader.fragmentShader = f
}
