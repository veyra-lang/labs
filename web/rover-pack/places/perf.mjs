// Places in the game for speed: frame time, draw calls, memory, loading: [name, before, after].
export const places = [
  // ---- the loop ----
  [
    'speed: draw in a steady rhythm',
    'function L1(n){let e=Sr?',
    'function L1(n){if(RP.perf.wait(n)){requestAnimationFrame(L1);return}RP.perf.measure();let PT=performance.now(),e=Sr?',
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
    'speed: a new race measures this screen and stage afresh',
    'K.dataset.scene=Te,v=1,',
    'K.dataset.scene=Te,v=RP.perf.begin(Te,t.capabilities,e.quality),',
  ],
  [
    'speed: choose the detail at the start of a stage',
    'C=e.quality<0?Math.min(E,L)<510?0:1:e.quality',
    'C=RP.perf.base(e.quality,_)',
  ],
  [
    'speed: ultra survives reloading the garage',
    'i==="quality"?rt(Math.round(e.settings[i]),-1,2)',
    'i==="quality"?rt(Math.round(e.settings[i]),-1,3)',
  ],
  [
    'speed: rebuild the garage when switching between high and ultra',
    '(_!=="pit"||N!==C)&&W("pit")',
    '(_!=="pit"||N!==C||RP.perf.ultra!==(e.quality===3))&&W("pit")',
  ],
  [
    'speed: bound render area on ultra and tall screens',
    'Math.min(C===0?1.5:2,devicePixelRatio||1,Te/Math.sqrt(E*L*1.7778))',
    'RP.perf.ratio(_,C,E,L,devicePixelRatio)',
  ],
  [
    'speed: contact shadows have a separate budget',
    'o.shadow.mapSize.setScalar(C===0?1024:2048)',
    'o.shadow.mapSize.setScalar(C===0?1024:RP.perf.budget.shadow)',
  ],
  [
    'speed: clearer surfaces at grazing angles',
    'c.anisotropy=n.quality===0?1:4',
    'c.anisotropy=n.quality===0?2:RP.perf.budget.filter',
  ],
  ['speed: longer sightlines on ultra', '(r[c][i]+d)**2', '(RP.perf.reach(r[c][i])+d)**2'],
  [
    'speed: a finer road mesh for detailed ruts',
    'o=[.266,.215,.178][n.quality]',
    'o=RP.perf.full?.142:[.266,.215,.178][n.quality]',
  ],
  [
    'speed: the skin and light rigs share the stage quality',
    'get current(){return _},suspend()',
    'get quality(){return RP.perf.ultra?3:N},get current(){return _},suspend()',
  ],
  [
    'speed: make the automatic choice visible in settings',
    'xr("quality","Detail",i.quality,$a(["Auto","Low","Medium","High"],-1))',
    'xr("quality","Detail",i.quality,$a([RP.perf.label(),"Low","Medium","High","Ultra"],-1))',
  ],
  [
    'speed: explain the battery cost of maximum detail',
    'ui("Detail and shadows update when you start the next race.")',
    'ui("Auto adapts to your device. Ultra uses more power. Race detail updates at the next start.")',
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

  [
    'speed: update running lights on a distant rover',
    'update:v,dispose:A,setDecal:S',
    'update:v,signal:c.update,dispose:A,setDecal:S',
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
