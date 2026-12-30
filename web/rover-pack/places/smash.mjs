// Places in the game for things that break, fall and fly: [name, before, after].

// Scratches and bare metal. hurt.x = dent, hurt.y = scrape, hurt.z = crease.
const BARE = `  float unbroken = 1.0;
  if(vHurt.x+vHurt.y+vHurt.z > 0.004) {
    // Streaks run the way the rover drives and on around the corners.
    vec2 way = abs(p.z) > 0.352 ? vec2(p.x*0.8,p.y) : cover || p.y > 0.585 ? vec2(p.z,p.x) : vec2(p.z+p.y*0.12,p.y);
    float broad = texture2D(roadGrain,vec2(way.x*0.55,way.y*7.0)).a;
    float thin = texture2D(roadGrain,vec2(way.x*1.3+0.31,way.y*23.0)).a;
    float chips = texture2D(roadGrain,way*4.3+0.17).a;
    float flakes2 = texture2D(roadGrain,way*13.0).a;
    float streaks = broad*0.6+thin*0.55;
    // Rubbed: dull and dark. Then primer. Then metal.
    float rub = smoothstep(0.03,0.2,vHurt.y)*smoothstep(0.7,0.86,streaks+vHurt.y*0.62);
    float primer = smoothstep(0.92,0.96,streaks+vHurt.y*0.5);
    float metal = smoothstep(1.0,1.04,streaks+vHurt.y*0.5);
    float edge = vHurt.z*1.25+vHurt.x*0.3+(chips-0.5)*0.75+(flakes2-0.5)*0.3;
    primer = max(primer,smoothstep(0.42,0.47,edge));
    metal = max(metal,smoothstep(0.54,0.6,edge));
    if(region>2 || vFinish.z!=0.0) { primer = 0.0; metal *= 0.6; }
    diffuseColor.rgb = mix(diffuseColor.rgb,diffuseColor.rgb*0.22+0.035,rub*0.74);
    diffuseColor.rgb *= 1.0-0.2*vHurt.x*(1.0-0.6*chips);
    layerRoughness = mix(layerRoughness,0.72,rub*0.8);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.36,0.37,0.365)*(0.75+0.5*thin),primer*0.94);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.6,0.61,0.63)*(0.55+0.7*thin),metal);
    layerRoughness = mix(mix(layerRoughness,0.66,primer),0.33+0.25*thin,metal);
    layerMetal = mix(mix(layerMetal,0.0,primer),0.92,metal);
    relief -= (primer*0.00022+metal*0.00025)*(0.6+thin);
    if(vFinish.z > 1.0) {
      float web = abs(texture2D(roadGrain,p.xy*3.7).a-0.5);
      float web2 = abs(texture2D(roadGrain,p.yx*6.1+0.4).r-0.5);
      float lines = max(smoothstep(0.035,0.0,web),smoothstep(0.05,0.0,web2));
      float hit = smoothstep(0.1,0.3,vHurt.x);
      unbroken = mix(1.0,(0.22+0.5*step(0.52,chips))*(1.0-lines)+lines*1.5,hit);
      layerRoughness = mix(layerRoughness,0.5,hit);
    }
  }
`
export const places = [
  [
    'the cones on the ice can be hit',
    'for(let o=0;o<e.length;o+=3.37)for(let a of[-1,1])Lm(n,t(o,a,.123,.064));',
    '',
  ],
  [
    'the rover in the garage shows its damage',
    'd=[gt],r.add(gt.root),V=it',
    'd=[gt],r.add(gt.root),V=it,RP.bench(gt,Te,C)',
  ],
  [
    'the drawn moment between two steps',
    'n.tick=e.tick+i*(t.tick-e.tick),n',
    'RP.drawn=n.tick=e.tick+i*(t.tick-e.tick),n',
  ],
  [
    'damage: a number for every point of a rover',
    '  varying vec4 vTire;\n  uniform vec4 controls;\n',
    '  varying vec4 vTire;\n  varying vec4 vHurt;\n  uniform vec4 controls;\n',
  ],
  [
    'damage: read it',
    'sm+`attribute vec4 finish;',
    'sm+`attribute vec4 hurt;attribute vec4 finish;',
  ],
  ['damage: pass it on', '  vPrint = uv;\n', '  vPrint = uv;\n  vHurt = hurt;\n'],
  [
    'damage: paint that is gone',
    '  float snow = 0.0, dirt = 0.0;\n',
    BARE + '  float snow = 0.0, dirt = 0.0;\n',
  ],
  [
    'damage: crumpled metal has flat faces',
    '    vec3 dpdx = dFdx(pos), dpdy = dFdy(pos);\n',
    '    vec3 dpdx = dFdx(pos), dpdy = dFdy(pos);\n    if(vHurt.x > 0.02) {\n      vec3 facet = normalize(cross(dpdx,dpdy));\n      n = normalize(mix(n,dot(facet,n)<0.0 ? -facet : facet,min(0.6,vHurt.x)));\n    }\n',
  ],
  [
    'damage: a cracked lamp',
    '  if(vFinish.z > 0.0) totalEmissiveRadiance = diffuseColor.rgb * vFinish.z;\n',
    '  if(vFinish.z > 0.0) totalEmissiveRadiance = diffuseColor.rgb * vFinish.z * unbroken;\n',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host =
  'yard3d:{Standard:Zn,Depth:io,Canvas:Qo,Data:zn,space:tn,Double:ln,rgba:bi,float:ri},'
