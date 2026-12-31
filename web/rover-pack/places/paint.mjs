// Places in the game for paint, pictures and stickers: [name, before, after].
export const places = [
  [
    'paint: one sheet for the whole shell',
    'let a=qp(s.skin,t?e>0?1024:512:256,i,s.plate),c=rm(a,r);',
    'let a=RP.sheet({skin:s.skin,plate:s.plate,kind:s.kind,build:s.build,hero:t,quality:e,art:i}),c=rm(a,r);',
  ],
  [
    'paint: the sheet as a uniform',
    '{...n.uniform,paintSheet:{value:n.map},roadGrain:',
    '{...n.uniform,roadGrain:',
  ],
  [
    'paint: no separate decal in the shader',
    `  uniform sampler2D decalMap;
  uniform vec4 decalBounds;
  uniform vec4 decalTurn;
`,
    '',
  ],
  [
    'paint: no panels in the shader, 1',
    `  vec3 enamel(vec2 cell) {
    vec2 p = (cell+clamp(vPrint,vec2(0.0035),vec2(0.9965)))*0.5;
    return texture2D(paintSheet,vec2(p.x,1.0-p.y)).rgb;
  }
  vec3 panelPrint(int side) {
    int placement=int(decalTurn.w);
    if(placement==0) {
      if(side==3) return vec3(1.0);
      vec2 uv = (vPrint+vec2(side==1?0.007:0.034,0.008))/vec2(1.042,1.093);
      return texture2D(paintSheet,vec2(uv.x*0.5,1.0-uv.y*0.5)).rgb;
    }
    if(placement!=side && !(placement==4 && side!=3)) return vec3(1.0);
    vec2 p = (vPrint-decalBounds.xy)/decalBounds.z;
    p.y /= decalTurn.z;
    p = mat2(decalTurn.x,-decalTurn.y,decalTurn.y,decalTurn.x)*p;
    p = p*vec2(1.0,decalBounds.w) + 0.5;
    vec4 sticker=texture2D(decalMap,vec2(p.x,1.0-p.y));
    vec4 bounds=vec4(p,vPrint);
    if(any(lessThan(bounds,vec4(0.0))) || any(greaterThan(bounds,vec4(1.0)))) return vec3(1.0);
    return mix(vec3(1.0),sticker.rgb,sticker.a);
  }
`,
    '',
  ],
  [
    'paint: colour of the shell',
    `  if(region == 1 && abs(p.x)>0.208 && p.z<0.351) {
    diffuseColor.rgb *= panelPrint(p.x<0.0 ? 1 : 2);
  } else if(cover && p.y>0.597) {
    diffuseColor.rgb *= panelPrint(3);
  } else if(region == 3 && p.z>0.026) {
    diffuseColor.rgb *= enamel(vec2(decalTurn.w==0.0 ? 1.0 : 0.0,1.0));
  }
`,
    `  bool printed = region<4 && vPrint.x>-0.5;
  if(printed) diffuseColor.rgb *= texture2D(paintSheet,vPrint).rgb;
`,
  ],
  [
    'paint: the shade under the plate is on the sheet',
    `  if(cover && decalTurn.w!=3.0) {
    float base = length(max(abs(p.xz-vec2(0.0,0.031))-vec2(0.061,0.015),0.0));
    diffuseColor.rgb *= 1.0 - 0.45*exp(-base*86.0);
  }
`,
    '',
  ],
  [
    'paint: bright yellow on every panel',
    'if(region==1 && diffuseColor.g>0.45',
    'if(printed && diffuseColor.g>0.45',
  ],
  ['paint: hide the plate', 'let R=T?.side==="lid";', 'let R=RP.bare(T);'],
  [
    'paint: pictures of the liveries',
    'function xf(n=0,e=750){',
    'function xf(n=0,e=750){if(RP)return RP.paint3d.thumb(n,e);',
  ],
  [
    'paint: a saved wrap',
    'async function Ka(n){if(!n)return null;',
    'async function Ka(n){if(RP)return RP.paint3d.load(n);if(!n)return null;',
  ],
  [
    'paint: the new editor',
    'async function v1(n){let e=n?await Ka(zs):null;',
    'async function v1(n){return RP.paint3d.open({id:n?zs:""});let e=null;',
  ],
  [
    'paint: the camera of the editor',
    'function Y(){let Te=E/L,',
    'function Y(){if(RP.paint3d.camera?.(i,E,L,b)){q=!1;return}let Te=E/L,',
  ],
  ['paint: what others get to see', 'i=t?await u1(qi):null', 'i=await RP.outfit(qi,!!t)'],
  [
    'paint: what others wear',
    'art:_?{...m.decal,image:_}:M?qi:null',
    'paint:void 0,art:M?qi:m.paint?await RP.paint3d.receive(await m.paint).catch(()=>null):_?RP.paint3d.fromRoom(m.decal,_):null',
  ],
]

// More parts of the game for the pack, as text of an object: 'name:part,'.
export const host =
  'paint3d:{Canvas:Qo,Texture:_n,space:tn,digits:uM,store:Ha,load:Rf,cache:Fh,lossless:Y3,still:ld,' +
  'worn:()=>qi,wear:a=>{qi=a},hold:a=>{dd=a},save:()=>Xi(),show:(n,h)=>Ci(n,h),shelf:()=>yd(()=>Ro()),cue:n=>At.cue(n)},'
