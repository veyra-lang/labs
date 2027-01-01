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

/**
 * Run `edit(shader, world)` after everything else that changes the shader of a material.
 * A material may come twice: under two names, or again with the next circuit. It is
 * changed once. A new `world` (another quality) replaces the old one.
 */
const known = new WeakMap()
export function after(material, name, world, edit) {
  const old = known.get(material)
  if (old) {
    if (old.world !== world) material.needsUpdate = true
    old.world = world
    return
  }
  const state = { world }
  known.set(material, state)
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () =>
    `${key}+${name}${state.world.count}${state.world.precise ? 'u' : ''}`
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer)
    edit(shader, state.world)
  }
}
export const put = (text, mark, code) => {
  if (!text.includes(mark)) return text
  return text.replace(mark, () => code)
}

const WORLD = `
  #include <project_vertex>
  #ifdef USE_INSTANCING
    vLtAt=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
  #else
    vLtAt=(modelMatrix*vec4(transformed,1.)).xyz;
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
 * `world` holds the uniforms. The rest is code for the shader: `gloss` the sharpness of
 * highlights, `share` how much of them is seen, `beam` how a surface answers to
 * headlights, `fill` to the moon. `seen` = beams that it looks at.
 */
function lit(s, world, o = {}) {
  const { gloss = '0.', share = '0.', lamp = '', beam = 'diffuseColor.rgb*1.05', fill = '.6' } = o
  const seen = o.seen ?? BESIDE[world.quality] ?? 1
  // Frost Fair already supplies its own light map. The regular lamp map
  // would bind an empty 17th sampler and fail to link on 16-unit GPUs.
  const fair = !!s.uniforms.fairMap
  const bulbs = fair ? '' : '+diffuseColor.rgb*ltLampLight(vLtAt,face)' + lamp
  Object.assign(s.uniforms, world.uniforms)
  s.vertexShader = 'varying vec3 vLtAt;\n' + put(s.vertexShader, '#include <project_vertex>', WORLD)
  const f = put(
    s.fragmentShader,
    'void main() {',
    `varying vec3 vLtAt;\nuniform vec3 beamGlow;\nuniform vec3 moonFill;\nuniform float headGlow;\n${SWITCH}${fair ? '' : GLOW}${beams(world.count, seen)}\nvoid main() {`,
  )
  s.fragmentShader = put(
    f,
    '#include <opaque_fragment>',
    `if(headGlow${fair ? '' : '+ltLampHigh.z'}>.004){
      vec3 shine;
      vec3 face=transformDirectionByInverseViewMatrix(normal,viewMatrix);
      vec3 beam=headlights(vLtAt,face,normalize(cameraPosition-vLtAt),${gloss},shine);
      ${
        o.road
          ? `
      // Overlapping headlights should leave detail in snow and white paint.
      float glare=max(beam.r,max(beam.g,beam.b));
      beam/=1.+max(0.,glare-.37)*(.085+.52*snow);
      `
          : ''
      }
      outgoingLight+=${beam}*beam${bulbs}+shine*(${share});
    }
    outgoingLight+=diffuseColor.rgb*moonFill*${fill};
    #include <opaque_fragment>`,
  )
}

/** Ground that rovers stand on. */
export function ground(material, stand, world) {
  after(material, 'ground', world, (s, world) => {
    Object.assign(s.uniforms, stand.uniforms)
    lit(s, world, {
      road: true,
      gloss: 'mix(24.,700.,liquid)',
      share: '.03+.55*clamp(.24*film+.88*liquid,0.,1.)',
      lamp: '*(1.-.55*min(1.,streetLights))',
      // Wet asphalt gives almost nothing back. Drivers must still see where the beam lies.
      beam: '(.05+diffuseColor.rgb*.8)*3.6',
      seen: world.count,
      fill: '1.',
    })
    s.vertexShader = put(s.vertexShader, '#include <shadowmap_vertex>', TOUCH)
    calm(s)
    let f = put(s.fragmentShader, 'void main() {', `${STANDING}${TAILS}\nvoid main() {`)
    f = put(
      f,
      '#include <lights_fragment_end>',
      `vec2 stood=standing(vLtAt);
      #include <lights_fragment_end>
      float shade=max(.15,pow(stood.x,.9));
      reflectedLight.indirectDiffuse*=sqrt(stood.x);
      // Asphalt in the shade is about five times darker than in the sun, not twenty.
      #ifndef SNOWY
        reflectedLight.indirectDiffuse*=1.9;
      #endif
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
        outgoingLight+=diffuseColor.rgb*tails(vLtAt,face,glowing)*14.;
      }
      // Wet mud is nearly black. In the shade it still shows its form.
      outgoingLight+=max(vec3(0.),vec3(.085,.075,.062)-diffuseColor.rgb)*lightSky*.42;
      outgoingLight*=shade*(1.-.8*smoothstep(.15,.8,stood.y));
      outgoingLight+=glowing*(.12+diffuseColor.rgb*2.);
      #include <opaque_fragment>`,
    )
    s.fragmentShader = f
  })
}

/** Walls, posts, trunks, stones: only calmer highlights. */
export function calmer(material, world) {
  after(material, 'calm', world, (s, world) => {
    lit(s, world)
    // Windows: one room after another.
    s.fragmentShader = put(
      s.fragmentShader,
      'totalEmissiveRadiance=clouds*.24+vColor.rgb*light*',
      'totalEmissiveRadiance=clouds*.24+ltSwitched(vSite)*vColor.rgb*light*',
    )
    const f = put(s.fragmentShader, '#include <lights_physical_fragment>', ROUGH)
    s.fragmentShader = put(f, '#include <opaque_fragment>', SANE)
  })
}

/** Plants, gravel and small things: headlights reach them. */
export function near(material, world) {
  after(material, 'near', world, (s, world) => lit(s, world))
}

/** Strips of lamps: far away they are thinner than a pixel, so they must not be brighter than white. */
export function lamps(material, world) {
  after(material, 'lamps', world, (s, world) => {
    Object.assign(s.uniforms, world.uniforms)
    s.vertexShader =
      'varying vec3 vLtAt;\n' + put(s.vertexShader, '#include <project_vertex>', WORLD)
    s.fragmentShader = put(
      put(s.fragmentShader, 'void main() {', `varying vec3 vLtAt;\n${SWITCH}\nvoid main() {`),
      '#include <opaque_fragment>',
      `outgoingLight*=mix(.42,1.,ltSwitched(vLtAt));
      float most=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
      outgoingLight*=mix(1.,min(1.,1.1/max(.0001,most)),smoothstep(3.,16.,1./gl_FragCoord.w));
      #include <opaque_fragment>`,
    )
  })
}

// Close-up materials in Ultra, using the existing wear map. A droplet is
// anchored to the lacquer and vanishes as the sheet dries. The relief feeds
// the same normals as the body, including lamps, wet reflections and shadows.
const FINISH = `
  float detail=1.-smoothstep(.0016,.0075,max(length(dFdx(p)),length(dFdy(p))));
  if(detail>.001 && (body || cover || wheel || drive || region==8)) {
    float intact=(1.-dirt)*(1.-snow)*(1.-clamp(vHurt.x+vHurt.y,0.,1.));
    float glaze=(body||cover)?intact:0.;
    vec4 grain2=texture2D(roadGrain,texel*6.42);
    layerRoughness=clamp(layerRoughness+detail*((grain2.a-.5)*.11-.044*glaze),.07,.96);
    relief+=detail*tooth*.00010*(1.-.61*glaze);
    float beads=soil.b*glaze;
    if(beads>.025) {
      vec2 cells=texel*vec2(65.,55.);
      vec2 id=floor(cells);
      vec3 jitter=fract(vec3(id.xyx)*vec3(.1013,.1136,.1271));
      jitter+=dot(jitter,jitter.yzx+31.32);
      jitter=fract((jitter.xxy+jitter.yzz)*jitter.zyx);
      vec2 point=fract(cells)-.5-(jitter.xy-.5)*.57;
      point.y*=cover?1.:.82;
      float radius=.06+.122*jitter.z;
      float shape=1.-smoothstep(.0,radius,length(point));
      float drop=shape*detail*smoothstep(.08,.66,beads+.22*jitter.x);
      relief+=.00135*drop;
      diffuseColor.rgb*=1.-drop*.22;
      layerRoughness=mix(layerRoughness,.065,drop);
    }
    float packedLayer=max(dirt,snow);
    if(packedLayer>.02) {
      float grit=(grain2.a-.5)*.42+(grain2.r-.5)*.16;
      float dry=1.-.7*soil.b;
      diffuseColor.rgb*=1.+grit*detail*packedLayer*dry;
      relief+=detail*packedLayer*(grit*.0019+snow*grain2.b*.00045);
      layerRoughness=clamp(layerRoughness+.1*detail*grit*packedLayer,.08,.99);
    }
  }
`

/** The rover itself: tires get darker towards the ground, the belly sees little sky. */
export function skin(material, world) {
  after(material, 'skin', world, (s, world) => {
    if (world.precise) {
      const mark = 'float roughnessFactor = layerRoughness;'
      s.fragmentShader = put(s.fragmentShader, mark, FINISH + mark)
    }
    lit(s, world, { gloss: 'mix(220.,12.,roughnessFactor)', share: '.5*(1.-roughnessFactor)' })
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
