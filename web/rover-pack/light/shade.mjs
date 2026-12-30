// Light that all materials of a circuit share. The materials belong to the game
// and to other areas, so this file does not replace their shaders. It wraps what
// they do before they compile and adds its own lines at the fixed places of
// three.js.
import { STANDING } from './stand.mjs'
import { calm, ROUGH, SANE } from './road.mjs'
import { beams, BESIDE } from './heads.mjs'
import { GLOW } from './glow.mjs'
import { SWITCH } from './hours.mjs'
import { TAILS } from './tails.mjs'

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

/**
 * Give a shader the light of headlights and of what belongs to the time of day.
 * `world` holds the uniforms. `gloss` is code for the sharpness of highlights,
 * `share` for how much of them is seen.
 */
function lit(s, world, gloss = '0.', share = '0.', lamp = '', seen = 0, fill = '.45') {
  Object.assign(s.uniforms, world.uniforms)
  s.vertexShader = 'varying vec3 vAt;\n' + put(s.vertexShader, '#include <project_vertex>', WORLD)
  const f = put(
    s.fragmentShader,
    'void main() {',
    `varying vec3 vAt;\nuniform vec3 beamGlow;\nuniform vec3 moonFill;\nuniform float headGlow;\n${SWITCH}${GLOW}${beams(world.count, seen || (BESIDE[world.quality] ?? 1))}\nvoid main() {`,
  )
  s.fragmentShader = put(
    f,
    '#include <opaque_fragment>',
    `if(headGlow+lampHigh.z>.004){
      vec3 shine;
      vec3 face=transformDirectionByInverseViewMatrix(normal,viewMatrix);
      vec3 beam=headlights(vAt,face,normalize(cameraPosition-vAt),${gloss},shine);
      outgoingLight+=diffuseColor.rgb*(beam+lampLight(vAt,face)${lamp})+shine*(${share});
    }
    outgoingLight+=diffuseColor.rgb*moonFill*${fill};
    #include <opaque_fragment>`,
  )
}

/** Ground that rovers stand on. */
export function ground(material, stand, world) {
  after(material, 'ground' + world.count, s => {
    Object.assign(s.uniforms, stand.uniforms)
    lit(
      s,
      world,
      'mix(24.,700.,liquid)',
      '.03+.55*clamp(.24*film+.88*liquid,0.,1.)',
      '*(1.-.55*min(1.,streetLights))',
      world.count,
      '1.',
    )
    s.vertexShader = put(s.vertexShader, '#include <shadowmap_vertex>', TOUCH)
    calm(s)
    let f = put(s.fragmentShader, 'void main() {', `${STANDING}${TAILS}\nvoid main() {`)
    f = put(
      f,
      '#include <lights_fragment_end>',
      `vec2 stood=standing(vAt);
      #include <lights_fragment_end>
      float shade=max(.15,pow(stood.x,.9));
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
      `vec3 glowing=vec3(0.);
      if(tailOn>.002){
        vec3 face=transformDirectionByInverseViewMatrix(normal,viewMatrix);
        outgoingLight+=diffuseColor.rgb*tails(vAt,face,glowing)*5.;
      }
      outgoingLight*=shade*(1.-.8*smoothstep(.15,.8,stood.y));
      outgoingLight+=glowing*(.12+diffuseColor.rgb*2.);
      #include <opaque_fragment>`,
    )
    s.fragmentShader = f
  })
}

/** Walls, posts, trunks, stones: only calmer highlights. */
export function calmer(material, world) {
  after(material, 'calm' + world.count, s => {
    lit(s, world)
    // Windows: one room after another.
    s.fragmentShader = put(
      s.fragmentShader,
      'totalEmissiveRadiance=clouds*.24+vColor.rgb*light*',
      'totalEmissiveRadiance=clouds*.24+switched(vSite)*vColor.rgb*light*',
    )
    const f = put(s.fragmentShader, '#include <lights_physical_fragment>', ROUGH)
    s.fragmentShader = put(f, '#include <opaque_fragment>', SANE)
  })
}

/** Plants, gravel and small things: headlights reach them. */
export function near(material, world) {
  after(material, 'near' + world.count, s => lit(s, world))
}

/** Strips of lamps: far away they are thinner than a pixel, so they must not be brighter than white. */
export function lamps(material, world) {
  after(material, 'lamps', s => {
    Object.assign(s.uniforms, world.uniforms)
    s.vertexShader = 'varying vec3 vAt;\n' + put(s.vertexShader, '#include <project_vertex>', WORLD)
    s.fragmentShader = put(
      put(s.fragmentShader, 'void main() {', `varying vec3 vAt;\n${SWITCH}\nvoid main() {`),
      '#include <opaque_fragment>',
      `outgoingLight*=mix(.42,1.,switched(vAt));
      float most=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
      outgoingLight*=mix(1.,min(1.,1.1/max(.0001,most)),smoothstep(3.,16.,1./gl_FragCoord.w));
      #include <opaque_fragment>`,
    )
  })
}

/** The rover itself: tires get darker towards the ground, the belly sees little sky. */
export function skin(material, world) {
  after(material, 'skin' + world.count, s => {
    lit(s, world, 'mix(220.,12.,roughnessFactor)', '.5*(1.-roughnessFactor)')
    // In the dark the strips at the front are lamps, and the tail lights are on.
    s.fragmentShader = put(
      s.fragmentShader,
      'totalEmissiveRadiance *= 1.0 - 0.86*max(snow,dirt);',
      `if(vShell.z<-.3 && vFinish.z>0.) totalEmissiveRadiance*=1.+3.*headGlow;
      if(vFinish.z<-.5 && vFinish.z>-1.5) totalEmissiveRadiance+=vec3(1.,.006,.001)*.55*headGlow;
      totalEmissiveRadiance *= 1.0 - 0.6*max(snow,dirt);`,
    )
    let f = put(s.fragmentShader, '#include <lights_physical_fragment>', ROUGH)
    f = put(
      f,
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      {
        float foot=clamp(vShell.y/.15,0.,1.);
        float belly=1.-smoothstep(.13,.22,abs(vShell.x));
        float seen=mix(mix(.72,.42,belly),1.,foot*foot*(3.-2.*foot));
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
