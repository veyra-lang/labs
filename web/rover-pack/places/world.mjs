// Places in the game for the winter circuit and the things to pick up: [name, before, after].
export const places = [
  [
    'extra circuits in the list',
    'par:S3[e]}})',
    'par:S3[e]}}).concat(RoverPack.WINTER,RoverPack.extraCourses)',
  ],
  [
    'the road of circuit 51',
    'function So(n){',
    'function So(n){if(n===RoverPack.WINTER.id)return RoverPack.winter();',
  ],
  ['records through the last circuit', 'us(+s,49)&&', 'us(+s,hi.length-1)&&'],
  ['the selected circuit belongs to this catalog', 'us(e.track,49)&&', 'us(e.track,hi.length-1)&&'],
  ['the selected island belongs to this catalog', 'us(e.island,4)&&', 'us(e.island,Hf.length-1)&&'],
  [
    'the extra islands',
    '"Port Ember"],Gf=',
    '"Port Ember",RoverPack.WINTER.island,"Grand Prix","High Pass"],Gf=',
  ],
  ['extra islands on the map', '[46,79]]', '[46,79],[89,80],[47,43],[15,80]]'],
  [
    'the picture of circuit 51',
    'function Co(n){',
    'function Co(n){if(n===RoverPack.WINTER.id)return RoverPack.SCOUT;',
  ],
  [
    'number of circuit 51',
    '<div class="subhead">${wn(t.id+1)} / 50 ',
    '<div class="subhead">${wn(t.id+1)} / ${hi.length} ',
  ],
  [
    'no list for an island with one circuit',
    '<div class="roll-nav">${hi.slice(n.island*10,n.island*10+10)',
    '<div class="roll-nav"${n.island===5?" hidden":""}>${hi.filter(a=>a.region===n.island)',
  ],
  ['studs for rivals on snow', 'd=sn.region===3?2:', 'd=sn.region===3||sn.region===5?2:'],
  // The mountain pass has its own alpine treeline, without seaside planters.
  ['no sea gardens at altitude', 'e==="cliff"&&Rb(n)', 'e==="cliff"&&t!==7&&Rb(n)'],
  // The scenery of the game, told what the winter island is.
  ['snow on the winter island', 'l=o===3,h={sails', 'l=o===3||o===5,h={sails'],
  ['wet shine on the winter island', 'tunnel:.95}[a]', 'tunnel:.95,fair:.24}[a]'],
  ['its own verge', 'let R=(A%t+t)%t/t;', 'if(e.verge)return e.verge(A,T);let R=(A%t+t)%t/t;'],
  ['a low bank of ploughed snow', 'J=B==="snow"?.26:', 'J=B==="snow"?.26:B==="ploughed"?.1:'],
  [
    'its own hills and lake',
    'C>9&&(G=Ln(G,s-1.5,Si(f*.87,f+14,Math.hypot(T-i.x,R-i.z)))),G}',
    'C>9&&(G=Ln(G,s-1.5,Si(f*.87,f+14,Math.hypot(T-i.x,R-i.z)))),e.land?e.land(T,R,G,C,s):G}',
  ],
  ['no street trees at the fair', '"snow"&&c!=="ice"&&La(', '"snow"&&c!=="ice"&&c!=="fair"&&La('],
  ['no random woods at the fair', 'let g=(t.forest?306:', 'let g=c==="fair"?0:(t.forest?306:'],
  [
    'no brick quarter at the fair',
    'n.style.snow&&Wb(n)',
    'n.style.snow&&n.track.theme!=="fair"&&Wb(n)',
  ],
  ['the fair', 'Gm(l),qm(l)', 'Gm(l),RP.world.decorate(l),qm(l)'],
  // The spots of rain on glass were pieces of a cloud picture with hard edges.
  // Now they are few small round drops that fade out far away.
  [
    'rain on glass: small round drops',
    'float seed=texture2D(rallyNoise,vMeters*vec2(.83,.61)).b;',
    'vec2 cell=vMeters*vec2(17.,13.);vec2 dice=fract(sin(vec2(dot(floor(cell),vec2(12.99,78.23)),dot(floor(cell),vec2(39.35,11.14))))*43758.5);float drop=.07+.1*dice.y*dice.y;',
  ],
  [
    'rain on glass: soft and rare',
    'float beads=smoothstep(.842,.97,seed)*rain;',
    'float beads=.32*rain*step(.66,dice.x)*smoothstep(drop,drop*.3,length((fract(cell)-.25-.5*dice)*vec2(1.,.8)))*smoothstep(.4,.12,fwidth(cell.y));',
  ],
  [
    'the back of the brick house',
    'wi(n,o(-3.42,3.28,-.533),o(3.42,3.28,-.533),.17)}',
    'wi(n,o(-3.42,3.28,-.533),o(3.42,3.28,-.533),.17),RP.world.backs(i,h)}',
  ],
  // Real flowers, rocks and banks of layers, no house in a rock or in a house.
  ['flowers', 'function Dm(n,e,t,i){', 'function Dm(n,e,t,i){return RP.world.bloom(n,e,t);'],
  [
    'big rocks have layers',
    'function hr(n,e,t,i,s=14800582,r=!1,o="structure"){let{rand:a}=n,',
    'function hr(n,e,t,i,s=14800582,r=!1,o="structure"){if(t>.9&&RP.world.rock(n,e,t,i,r))return;let{rand:a}=n,',
  ],
  [
    'houses keep apart',
    'return{at:c,box:(g,m,y,_,M,b,S,v=16,w=h)=>',
    'let k0=c(0,0,r*.5);k0.yaw=a.yaw;if(!RP.world.built(k0,s,r))return;return{at:c,box:(g,m,y,_,M,b,S,v=16,w=h)=>',
  ],
  [
    'wet sand at the edge of the sea',
    'x.vertex(It(C,V,N),ze(16777215,k),l,C*.22,N*.22)',
    'x.vertex(It(C,V,N),ze(16777215,k*RP.world.wet(V-s,c)),l,C*.22,N*.22)',
  ],
  [
    'the sea breathes',
    'varying vec3 vSite;\n  void main(){\n    vSite=position;\n    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);',
    'varying vec3 vSite;\n  uniform float seconds;\n  void main(){\n    vSite=position;\n    gl_Position=projectionMatrix*modelViewMatrix*vec4(position+vec3(0.,.04*sin(seconds*.62),0.),1.);',
  ],
  [
    'lines of foam roll to the shore',
    'float foam=smoothstep(.389,.499,depth+pulse+.091*chop.r+.082*b.g);',
    'float roll=fract(depth*5.5-seconds*.12+a.r*.8);float net=texture2D(swell,p*1.27+chop.rg*.22).g;float surf=smoothstep(.62,.95,roll)*smoothstep(1.,.97,roll)*smoothstep(.12,.34,depth);float foam=clamp(smoothstep(.43,.5,depth+pulse+.09*chop.r)+surf*smoothstep(.34,.62,net+.3*depth),0.,1.);',
  ],
  [
    'white foam',
    'sea=mix(sea,vec3(.69,.78,.8),foam*(.58+.36*chop.b));',
    'sea=mix(sea,vec3(.8,.86,.86),foam*(.78+.36*chop.b));',
  ],
  // Every island: free places first, then its own gate and boards, then all that moves.
  ['places that stay free', 'Tm(l),bm(l)', 'Tm(l),bm(l),RP.world.begin(l)'],
  ['the gate and the boards', 'function bb(n){', 'function bb(n){return RP.world.signs(n);'],
  ['no sail over the gate', 'r<5;r++)Rm(n,-7.2', 'r<5;r++)r>1&&Rm(n,-7.2'],
  ['no glass over the gate', 'If(n,-9,24,!0)', 'If(n,2.6,12.4,!0)'],
  [
    'lamps on wires swing',
    'function wi(n,e,t,i=.47,s=[16756040],r=.29){',
    'function wi(n,e,t,i=.47,s=[16756040],r=.29){return RP.world.wire(e,t,i,s,r);',
  ],
  // The foot of a lamp looked out of the bank of snow as a dark dash.
  [
    'lamps behind the bank of snow',
    '{let s=n.edge(e,t,.51),r=n.batch("structure",s),o=n.batch("light",s),a=3420984',
    '{let s=n.edge(e,t,n.style.snow?.68:.51),r=n.batch("structure",s),o=n.batch("light",s),a=3420984',
  ],
  ['flags wave', 'function xh(n,e,t,i){', 'function xh(n,e,t,i){return RP.world.flag(e,t,i);'],
  [
    'boats on the waves',
    'function Nf(n,e,t,i,s=0){',
    'function Nf(n,e,t,i,s=0){n=RP.world.boat(e,t);',
  ],
  [
    'cable cars travel',
    'for(let f of[-2.32,2.32]){let d=f>0?.76:-.76;',
    'for(let f of[-2.32,2.32]){let d=f>0?.76:-.76;s=RP.world.gondola(i,f);',
  ],
  [
    'the crane carries its load',
    'let d=c(-.54,4.11,0);d.yaw',
    'let z=RP.world.crane(s);n=z.stage;r=o=z.out;let d=c(-.54,4.11,0);d.yaw',
  ],
  // More kinds of buildings, and a second row.
  [
    'houses of the snow town',
    'function Hb(n,e,t){',
    'function Hb(n,e,t){if(RP.world.house(e,t))return;',
  ],
  [
    'buildings of the quays',
    'function Sb(n,e,t,i,s=!1){',
    'function Sb(n,e,t,i,s=!1){if(RP.world.pavilion(e,t))return;',
  ],
  [
    'stalls and bars of the market',
    'Nb(n,r,s[(e.id+o)%s.length])',
    'RP.world.stall(r,o,s[(e.id+o)%s.length])||Nb(n,r,s[(e.id+o)%s.length])',
  ],
  [
    'no maples on the coast and in the port',
    'if(c==="market")continue;',
    'if(c==="market"||RP.world.tree(b))continue;',
  ],
  [
    'islets have the trees of their island',
    'E=c?4:t.forest?3:o()<.72?0:1;',
    'E=c?4:t.forest?3:e.region===4?o()<.5?3:0:e.region===1||o()<.72?0:1;',
  ],
  ['a second row', 'l.finishLights(),l.commit()', 'RP.world.behind(l),l.finishLights(),l.commit()'],
  [
    'all that moves',
    'l.commit(),l.finishLayout()',
    'l.commit(),RP.world.finish(l),l.finishLayout()',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host =
  'W:{Standard:Zn,Lambert:_i,Basic:Ni,Data:zn,ls,wi,lamp:_o,chalet:Vb,rock:hr,tree:Pf,ring:ur,vec:It,off:Et,up:Ee,turn:tt,tone:ze,dice:Wt,box:km,bush:On,cliff:Eb},'
