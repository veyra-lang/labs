// Apply after types and the lighting rig, so the small-field path keeps
// exactly the same per-driver update order and shaders.
export const places = [
  // A ford samples the same planar reflection as the road. Including it
  // inside that pass would read the very texture being written.
  [
    'mirror: hide both the road and its pools',
    'v.name==="Rally course"||v===n.land',
    'v.name==="Rally course"||v.name==="Water in the road"||v===n.land',
  ],
  [
    'grid: build a bounded set of full rover models',
    'd=de.map((j,pe)=>{let U=dh({loadout:j.loadout,hero:pe===$e,quality:C,decal:j.art});',
    'd=RP.perf.roster(r,i,C,de,$e,dh)??de.map((j,pe)=>{let U=dh({loadout:j.loadout,hero:pe===$e,quality:C,decal:j.art});',
  ],
  [
    'grid: update the visible field directly from the race or replay',
    'for(let Ce=0;Ce<d.length;Ce++)d[Ce].root.visible=!U||Ce===de,d[Ce].update(Te[Ce],at,it);',
    'if(RP.perf.crowd)RP.perf.crowd.frame(Te,de,at,it,U,gt);else for(let Ce=0;Ce<d.length;Ce++)d[Ce].root.visible=!U||Ce===de,d[Ce].update(Te[Ce],at,it);',
  ],
  [
    'grid: flexible masts follow articulated models',
    'RP.pit.race(Te,it,gt)',
    'RP.pit.race(Te,it,gt,RP.perf.crowd?.active)',
  ],
]
