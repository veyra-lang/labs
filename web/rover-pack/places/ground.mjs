// Places in the game for surfaces, tracks of wheels, spray, confetti: [name, before, after].
export const places = [
  ['tracks: the maps', 'n.maps.roadAtlas=h,vb(n),', 'n.maps.roadAtlas=h,RP.prints(n),'],
  [
    'road shader: its parts',
    't.onBeforeCompile=i=>{i.uniforms.rallyBase=',
    't.onBeforeCompile=i=>{let RD=RP.shader(n,i,e);i.uniforms.rallyBase=',
  ],
  [
    'road shader: name',
    '()=>e?"rally-paving":"rally-built"',
    '()=>(e?"rally-paving":"rally-built")+RP.shaderKind(n,e)',
  ],
  ['road shader: inputs', 'tb+(e?ib:"")', 'tb+RD.pars'],
  ['road shader: ground', 'e?sb:nb', 'RD.map??nb+RD.more'],
  [
    'road shader: light',
    ',rb).replace("#include <opaque_fragment>",(e?ob:"")',
    ',RD.normal??rb).replace("#include <opaque_fragment>",RD.light',
  ],
  [
    'no drawn furrows',
    'm=e.sample(x,g);r.vertex(m,n.covered(x)',
    'm=RP.lay(e,x,g);r.vertex(m,n.covered(x)',
  ],
  [
    'snow banks beside the road',
    'let R=new Vi;R.grid(4,e.nodes.length,',
    'let R=new Vi;if(!RP.bank(n,R,T,p,ze))R.grid(4,e.nodes.length,',
  ],
  // ---- snow on the rover: a white crust, not grey balls ----
  [
    'snow on the rover: colour',
    'vec3 powder = vec3(0.49,0.56,0.61)*(0.8+lumps*0.44+flakes.r*0.09);',
    'vec3 powder = vec3(0.80,0.815,0.82)*(0.84+lumps*0.2+flakes.r*0.06);',
  ],
  [
    'snow on the rover: how high it flies',
    'float edge = exp(-squared(max(0.0,p.y-0.236)/0.052));',
    `float edge = max(exp(-squared(max(0.0,p.y-0.236)/0.052)),
        (0.55+0.35*smoothstep(0.3,0.38,p.z))*exp(-h*4.6));`,
  ],
  ['snow on the rover: smaller lumps', '(ae?e?.013:.021:.008)*', '(ae?e?.0068:.012:.008)*'],
  ['snow on the rover: white lumps', 'new Ie(12175056)', 'new Ie(15395053)'],
  [
    'snow on the rover: arches',
    'diffuseColor.rgb *= 0.66 + 0.53*grain.a+tooth*0.4;',
    'diffuseColor.rgb *= 1.05 + 0.4*grain.a+tooth*0.3;',
  ],
  ['spray from the wheels', 'p=Ym(r,C,i),', 'p=RP.spray(r,C,i),'],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = 'Data:zn,Loader:oa,'
