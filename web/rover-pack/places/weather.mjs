// Places in the game for weather: rain, fog, storms that come and go during a race: [name, before, after].
// The seed and the laps for the weather, and its voices, are handed over in core.mjs.
export const places = [
  // Rain wets the rovers from above, snow stays on what looks up.
  [
    'weather on a rover: numbers',
    'incident:{value:i}',
    'incident:{value:i},skySkin:RP.weather.skin',
  ],
  [
    'weather on a rover: names',
    'uniform vec4 incident',
    'uniform vec2 skySkin;uniform vec4 incident',
  ],
  [
    'weather on a rover: water and snow',
    'if(max(max(soil.r,soil.g),soil.b)>0.001) {',
    `if(skySkin.x+skySkin.y>0.003) {
    float skyUp = dot(normalize(vNormal),viewMatrix[1].xyz);
    if(wheel || drive) soil.b = max(soil.b,0.5*skySkin.x);
    else {
      soil.b = max(soil.b,skySkin.x*(0.62+0.38*smoothstep(-0.2,0.8,skyUp)));
      soil.g = max(soil.g,skySkin.y*smoothstep(0.35,0.92,skyUp));
    }
  }
  if(max(max(soil.r,soil.g),soil.b)>0.001) {`,
  ],
  // Fog that lies in hollows: a layer over a floor, thinner with height, added
  // to the even fog of three.js. Its two numbers travel in fogNear and fogFar,
  // which exponential fog does not use.
  [
    'fog: height of a point',
    'vFogDepth = - mvPosition.z;',
    'vFogDepth = - mvPosition.z;\n\tvFogHeight = dot( viewMatrix[ 1 ].xyz, mvPosition.xyz - viewMatrix[ 3 ].xyz );',
  ],
  [
    'fog: what the vertices tell',
    '=`#ifdef USE_FOG\n\tvarying float vFogDepth;\n#endif`',
    '=`#ifdef USE_FOG\n\tvarying float vFogDepth;\n\tvarying float vFogHeight;\n#endif`',
  ],
  [
    'fog: its numbers',
    '\tvarying float vFogDepth;\n\t#ifdef FOG_EXP2\n\t\tuniform float fogDensity;\n',
    '\tvarying float vFogDepth;\n\tvarying float vFogHeight;\n\t#ifdef FOG_EXP2\n\t\tuniform float fogDensity;\n\t\tuniform float fogNear;\n\t\tuniform float fogFar;\n',
  ],
  [
    'fog: the layer',
    'float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );',
    `float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		if ( fogFar > 0.0 ) {
			float fogA = max( 0.0, cameraPosition.y - fogNear ) * 0.8, fogB = max( 0.0, vFogHeight - fogNear ) * 0.8;
			float fogEa = exp( - fogA ), fogEb = exp( - fogB ), fogD = fogB - fogA;
			float fogMean = abs( fogD ) < 0.02 ? 0.5 * ( fogEa + fogEb ) : ( fogEa - fogEb ) / fogD;
			fogFactor = 1.0 - ( 1.0 - fogFactor ) * exp( - fogFar * vFogDepth * fogMean );
		}`,
  ],
  [
    'fog: hand the layer over',
    'm.isFogExp2&&(g.fogDensity.value=m.density)',
    'm.isFogExp2&&(g.fogDensity.value=m.density,g.fogNear&&(g.fogNear.value=m.floor||0,g.fogFar.value=m.bank||0))',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = ''
