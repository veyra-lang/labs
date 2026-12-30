// Light that all materials of a circuit share. The materials belong to the game
// and to other areas, so this file does not replace their shaders. It wraps what
// they do before they compile and adds its own lines at the fixed places of
// three.js.
import { STANDING } from './stand.mjs'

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
    let f = put(s.fragmentShader, 'void main() {', `varying vec3 vAt;\n${STANDING}\nvoid main() {`)
    f = put(
      f,
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      vec2 stood=standing(vAt);
      reflectedLight.indirectDiffuse*=stood.x;
      reflectedLight.indirectSpecular*=stood.x*stood.x;
      float under=1.-smoothstep(.3,.95,stood.y);
      reflectedLight.directDiffuse*=under;
      reflectedLight.directSpecular*=under;`,
    )
    // What the shader of the road adds on its own: lamps, wet film, sky.
    f = put(
      f,
      '#include <opaque_fragment>',
      `outgoingLight*=mix(1.,.12,smoothstep(.35,.95,stood.y));
      #include <opaque_fragment>`,
    )
    s.fragmentShader = f
  })
}
