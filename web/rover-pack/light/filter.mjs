// The edge of shadows. The game takes five samples in a pattern that depends on the
// pixel; in motion one sees the grain of that pattern. Nine samples with weights
// make a soft edge without any pattern. The garage keeps its wide, soft shadow.
export const GRAIN = `vec2 radius = shadowRadius * texelSize;
				float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
				shadow = (
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 1, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 2, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 3, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 4, 5, phi ) * radius, shadowCoord.z ) )
				) * 0.2;`

export const TENT = `if( shadowRadius < 2.5 ) {
					// A soft edge of five texels that has no grain and does not crawl.
					vec2 at = shadowCoord.xy * shadowMapSize;
					vec2 base = floor( at + 0.5 );
					vec2 st = at + 0.5 - base;
					base = ( base - 0.5 ) * texelSize;
					vec2 w0 = 4.0 - 3.0 * st, w2 = 1.0 + 3.0 * st;
					vec2 o0 = ( ( 3.0 - 2.0 * st ) / w0 - 2.0 ) * texelSize + base;
					vec2 o1 = ( 3.0 + st ) / 7.0 * texelSize + base;
					vec2 o2 = ( st / w2 + 2.0 ) * texelSize + base;
					float z = shadowCoord.z;
					shadow = (
						w0.x * w0.y * texture( shadowMap, vec3( o0.x, o0.y, z ) ) +
						7.0 * w0.y * texture( shadowMap, vec3( o1.x, o0.y, z ) ) +
						w2.x * w0.y * texture( shadowMap, vec3( o2.x, o0.y, z ) ) +
						w0.x * 7.0 * texture( shadowMap, vec3( o0.x, o1.y, z ) ) +
						49.0 * texture( shadowMap, vec3( o1.x, o1.y, z ) ) +
						w2.x * 7.0 * texture( shadowMap, vec3( o2.x, o1.y, z ) ) +
						w0.x * w2.y * texture( shadowMap, vec3( o0.x, o2.y, z ) ) +
						7.0 * w2.y * texture( shadowMap, vec3( o1.x, o2.y, z ) ) +
						w2.x * w2.y * texture( shadowMap, vec3( o2.x, o2.y, z ) )
					) / 144.0;
				} else {
				${GRAIN}
				}`
