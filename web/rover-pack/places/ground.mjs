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
  // The crust over the wheels is packed snow: flat, with a smooth outer side.
  [
    'snow on the rover: a smooth crust',
    'M=.85+.07*Math.sin(d*.52+o)+.13*l()',
    'M=.84+.13*Math.sin(d*.37+o)+.03*l()',
  ],
  [
    'snow on the rover: no lumps in the crust',
    'T=(M+.23*l()+A)*_,R=(.045+.008*g)*T,E=a*(m+R*v),L=w*(.03+.01*g)*(T+l()*.13),C=(l()-.5)*.009;',
    'T=(M+.04*l()+A*.45)*_,R=(.031+.008*g)*T,E=a*(m+R*Math.pow(v,.6)),L=w*(.027+.01*g)*(T+l()*.02),C=(l()-.5)*.003;',
  ],
  ['snow on the rover: even crust', '(.73+.27*w)*(.82+l()*.27)', '(.76+.24*w)*(.93+l()*.09)'],
  [
    'snow on the rover: flat lumps',
    'M(N*ot,Ue,De,Ne*(.78+ce.lateral*.58),Ne*(.63+ce.lift*1.23),Ne*1.32,ce.phase,uh)',
    'M(N*(ot-(ae&&e?.016*W:0)),Ue,De,Ne*(ae?.42+ce.lateral*.3:.78+ce.lateral*.58),Ne*(ae?.8+ce.lift*.7:.63+ce.lift*1.23),Ne*(ae?2.1:1.32),ae?ce.phase*.06:ce.phase,uh)',
  ],
  [
    'snow on the rover: pressed into the tread',
    'z*1.36,z*Le,z*1.44*Le,Y,uh',
    'z*1.7,z*(re?.6:1)*Le,z*1.75*Le,Y,uh',
  ],
  [
    'snow on the rover: round lumps',
    'u=1+.21*h;t.setXYZ(o,a*u,c*u,l*u),Qn.fromBufferAttribute(i,o).multiplyScalar(.61).addScaledVector(Tf.set(a,c,l),.39)',
    'u=1+.21*h;t.setXYZ(o,a*u,c*u,l*u),Qn.fromBufferAttribute(i,o).multiplyScalar(.15).addScaledVector(Tf.set(a,c,l),.85)',
  ],
  // Tunnels with a lining, lamps and portals instead of a flat roof.
  [
    'tunnels',
    'for(let r of n.tunnels)If(n,r.s-r.length*.5,r.length,t==="glass");',
    'for(let r of n.tunnels)RP.pipe(n,r,On)||If(n,r.s-r.length*.5,r.length,t==="glass");',
  ],
  [
    'tunnels: pipes hang on the lining',
    'e===46&&jb(n)',
    'e===46&&!RP.pipes(n.track).length&&jb(n)',
  ],
  [
    'glass roofs: over the climbing side of the road',
    'g=i?a+Math.cos(f*Math.PI*.5)*1.414:a;return tt(d,x,g,0)',
    'g=i?a+Math.cos(f*Math.PI*.5)*1.414+RP.roofLift(r,u,f):a;return tt(d,x,g,0)',
  ],
  // In a ford the mirror lies on the water, not on the road under it.
  [
    'mirror: on the water of a ford',
    'V=Math.cos(L.yaw),k=Math.sin(L.yaw);g.set(-V*N-k*C,1,-k*N+V*C).normalize(),L.y=.5*(R.y+E.y)-.016,',
    'V=Math.cos(L.yaw),k=Math.sin(L.yaw),still=RP.stillWater(v.s);still===void 0?(g.set(-V*N-k*C,1,-k*N+V*C).normalize(),L.y=.5*(R.y+E.y)-.016):(g.set(0,1,0),L.y=still),',
  ],
  ['spray from the wheels', 'p=Ym(r,C,i),', 'p=RP.spray(r,C,i),'],
  [
    'history of wheel contacts for replay and video',
    'it>0&&!U&&p.update(Te,de,it)',
    '!U&&(RP.reviewSpray(p)||it>0&&p.update(Te,de,it))',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = 'Data:zn,Loader:oa,'
