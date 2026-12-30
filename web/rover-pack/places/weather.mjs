// Places in the game for weather: rain, fog, storms that come and go during a race: [name, before, after].
export const places = [
  // The wrapper of a race hears the seed and the laps, so it can make the weather.
  [
    'weather: the live race',
    'c=RP.wrap(Ns(n,e,a),e,PL,!0,r)',
    'c=RP.wrap(Ns(n,e,a),e,PL,!0,r,s,i)',
  ],
  [
    'weather: the replayed race',
    'R=RP.wrap(Ns(n,e,a),e,PL,!1,r)',
    'R=RP.wrap(Ns(n,e,a),e,PL,!1,r,s,i)',
  ],
  [
    'weather: its voices',
    'e.setRace(a,c),RP.sound(n)',
    'e.setRace(a,c),RP.sound(n),RP.weather.sound(n)',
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
