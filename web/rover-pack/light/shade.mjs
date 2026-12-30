// Light that all materials of a circuit share. The materials belong to the game
// and to other areas, so this file does not replace their shaders. It wraps what
// they do before they compile and adds its own lines at the fixed places of
// three.js.
import { STANDING } from './stand.mjs'
import { calm, ROUGH, SANE } from './road.mjs'

/** Run `edit(shader)` after everything else that changes the shader of a material. */
export function after(material, name, edit) {
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '+' + name
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer)
    edit(shader)
  }
}
export const put = (text, mark, code) => {
  if (!text.includes(mark)) return text
  return text.replace(mark, () => code)
}

const WORLD = `
  #include <project_vertex>
  #ifdef USE_INSTANCING
    vAt=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
  #else
    vAt=(modelMatrix*vec4(transformed,1.)).xyz;
  #endif
`
// The ground casts no shadow itself, so it needs no distance from the shadow map.
// Without that distance the shadow of a tire starts where the tire touches.
const TOUCH = `
  #include <shadowmap_vertex>
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*vec4((modelMatrix*vec4(transformed,1.)).xyz,1.);
    vDirectionalShadowCoord[0].z-=directionalLightShadows[0].shadowBias+.00004;
  #endif
`

/** Ground that rovers stand on. */
export function ground(material, stand) {
  after(material, 'ground', s => {
    Object.assign(s.uniforms, stand.uniforms)
    s.vertexShader =
      'varying vec3 vAt;\n' +
      put(
        put(s.vertexShader, '#include <project_vertex>', WORLD),
        '#include <shadowmap_vertex>',
        TOUCH,
      )
    calm(s)
    let f = put(s.fragmentShader, 'void main() {', `varying vec3 vAt;\n${STANDING}\nvoid main() {`)
    f = put(
      f,
      '#include <lights_fragment_end>',
      `vec2 stood=standing(vAt);
      #include <lights_fragment_end>
      float shade=max(.07,pow(stood.x,.9));
      reflectedLight.indirectDiffuse*=sqrt(stood.x);
      reflectedLight.indirectSpecular*=stood.x;
      float under=1.-smoothstep(.2,.85,stood.y);
      reflectedLight.directDiffuse*=under;
      reflectedLight.directSpecular*=under*shade;`,
    )
    // What the shader of the road adds on its own: lamps, wet film, sky.
    f = put(
      f,
      '#include <opaque_fragment>',
      `outgoingLight*=shade*(1.-.8*smoothstep(.15,.8,stood.y));
      #include <opaque_fragment>`,
    )
    s.fragmentShader = f
  })
}

/** Walls, posts, trunks, stones: only calmer highlights. */
export function calmer(material) {
  after(material, 'calm', s => {
    const f = put(s.fragmentShader, '#include <lights_physical_fragment>', ROUGH)
    s.fragmentShader = put(f, '#include <opaque_fragment>', SANE)
  })
}

/** Strips of lamps: far away they are thinner than a pixel, so they must not be brighter than white. */
export function lamps(material) {
  after(material, 'lamps', s => {
    s.fragmentShader = put(
      s.fragmentShader,
      '#include <opaque_fragment>',
      `float most=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
      outgoingLight*=mix(1.,min(1.,1.1/max(.0001,most)),smoothstep(3.,16.,1./gl_FragCoord.w));
      #include <opaque_fragment>`,
    )
  })
}

/** The rover itself: tires get darker towards the ground, the belly sees little sky. */
export function skin(material) {
  after(material, 'skin', s => {
    let f = put(s.fragmentShader, '#include <lights_physical_fragment>', ROUGH)
    f = put(
      f,
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      {
        float foot=clamp(vShell.y/.15,0.,1.);
        float belly=1.-smoothstep(.13,.22,abs(vShell.x));
        float seen=mix(mix(.55,.2,belly),1.,foot*foot*(3.-2.*foot));
        reflectedLight.indirectDiffuse*=seen;
        reflectedLight.indirectSpecular*=seen;
        float touch=smoothstep(-.004,.035,vShell.y);
        reflectedLight.directDiffuse*=mix(.25,1.,touch);
        reflectedLight.directSpecular*=mix(.1,1.,touch);
      }`,
    )
    s.fragmentShader = put(f, '#include <opaque_fragment>', SANE)
  })
}
