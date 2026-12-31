// Places in the game for speed: frame time, draw calls, memory, loading: [name, before, after].
export const places = [
  // ---- the loop ----
  [
    'speed: draw in a steady rhythm',
    'function L1(n){let e=Sr?',
    'function L1(n){if(RP.perf.wait(n)){requestAnimationFrame(L1);return}let PT=performance.now(),e=Sr?',
  ],
  [
    'speed: how long the script of a frame took',
    'Zt.idle(n*.001,e)}}requestAnimationFrame(L1)}',
    'Zt.idle(n*.001,e)}}RP.perf.worked(PT),requestAnimationFrame(L1)}',
  ],
  [
    'speed: the automatic quality listens to the pacer',
    'else if(e.quality<0&&it>0&&it<.12){let Ce=performance.now(),Ve=Ce-R;if(R=Ce,Ve>22&&A++,Ve<18&&T++,++w===60){let Ke=A>=10?Math.max(.63,v-.1):T>=56&&A<2?Math.min(1,v+.035):v;Ke!==v&&(v=Ke,J=!0),A=T=w=0}}',
    'else if(e.quality<0&&it>0){let Ke=RP.perf.sharp;Ke!==v&&(v=Ke,J=!0)}',
  ],
  [
    'speed: a race starts as sharp as the last one ended',
    'K.dataset.scene=Te,v=1,',
    'K.dataset.scene=Te,v=RP.perf.sharp,',
  ],
  [
    'speed: a machine that is too slow takes the level below',
    'C=e.quality<0?Math.min(E,L)<510?0:1:e.quality',
    'C=e.quality<0?RP.perf.auto(Math.min(E,L)<510?0:1,_):e.quality',
  ],
  [
    // Behind the finishing pass a second set of all shaders was built and never used.
    'speed: only the shaders that this level draws with',
    'let it=[t.compileAsync(r,i)],gt;',
    'let it=RP.perf.direct(C)?[t.compileAsync(r,i)]:[],gt;',
  ],
  [
    'speed: everything is on the graphics card before the race',
    'u===at&&(G=!0)}',
    'u===at&&(G=!0,RP.perf.prepare(t,r,i,C,d,de,$e,j=>{let pe={...JM,...j},U={body:RP.types.tub(0,pe)??Jp(0,pe),lid:RP.types.lid(0)??jp(0,pe),tire:RP.tire(0,pe),leg:RP.leg(0,pe)??IM(0,pe)};return RP.types.tub(0,{}),U}))}',
  ],
  [
    'speed: plants and lamps in fewer, bigger meshes',
    'c=(r[o]?.[1]??100)<44?13:25',
    'c=RP.perf.cell(o,i)??((r[o]?.[1]??100)<44?13:25)',
  ],
  ['speed: fewer triangles far away', 'l.cull(t),', 'l.cull(t),RP.perf.near(t),'],
  [
    'speed: the reflection in the road takes rougher shapes',
    'i.render(n.scene,o),',
    'RP.perf.rough.use("mirror"),i.render(n.scene,o),',
  ],
  [
    'speed: the picture takes the fine shapes again',
    'finally{for(let ge of x)',
    'finally{RP.perf.rough.use(null);for(let ge of x)',
  ],

  // ---- the renderer ----
  [
    // Reading the reports of a shader waits for it, one by one. Only the lab needs them.
    'speed: no reports of shaders outside the lab',
    'this.debug={checkShaderErrors:!0,',
    'this.debug={checkShaderErrors:!!globalThis.rally,',
  ],
  [
    'speed: remember the settings of a material for a kind of mesh',
    'be=ne.getParameters(I,Z.state,Se,H,Q,S.state.lightProbeGridArray),Pe=ne.getProgramCacheKey(be),',
    'MV=RP.perf.variant(I,ke,Se.length,H,Q,G,T),be=MV.settings??(MV.settings=ne.getParameters(I,Z.state,Se,H,Q,S.state.lightProbeGridArray)),Pe=MV.key??(MV.key=ne.getProgramCacheKey(be)),',
  ],
  [
    'speed: new program, new list of uniforms',
    '$.uniforms=be.uniforms;let Oe',
    '$.uniforms=be.uniforms,$.lists=void 0;let Oe',
  ],
  [
    'speed: keep the list of uniforms for each program',
    'I.uniformsList=uo.seqWithValue(H.seq,I.uniforms)',
    'I.uniformsList=uo.seqWithValue(H.seq,I.uniforms),(I.lists??=new Map).set(I.currentProgram,I.uniformsList)',
  ],
  [
    'speed: use the kept list',
    '$.currentProgram=xt,$.uniformsList=null,xt}',
    '$.currentProgram=xt,$.uniformsList=$.lists?.get(xt)??null,xt}',
  ],
  [
    'speed: use the kept list after another target',
    'Se.currentProgram=be,Se.uniformsList=null,',
    'Se.currentProgram=be,Se.uniformsList=Se.lists?.get(be)??null,',
  ],

  // ---- sound ----
  [
    // 0.2 % is a fiftieth of a decibel or three hundredths of a semitone.
    'speed: tell the sound card only what one can hear',
    'Math.abs((eg.get(n)??1/0)-e)<1e-5||',
    'Math.abs((eg.get(n)??1/0)-e)<1e-5+Math.abs(e)*.002||',
  ],
  [
    'speed: rivals at a distance sound in turns',
    '(l[A]??=cg(n,s.race,r,c,u[A]||{},A,R,v)).update(T,w,v,bt(S,1/360,.12))',
    '{let PE=RP.perf.ear(A,R,E,S,!!l[A]);PE&&(l[A]??=cg(n,s.race,r,c,u[A]||{},A,R,v)).update(T,w,v,bt(PE,1/360,.12))}',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host = ''
