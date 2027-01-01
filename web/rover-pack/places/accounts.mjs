// Read and write the base game's save and collection in the same pinned
// slot as the rest of the pack. No changes to Storage or IndexedDB globals.
export const places = [
  [
    'accounts: committed change to a collection item',
    'r.oncomplete=()=>i(e===void 0?a.result:!0),r.onabort=()=>s(r.error)',
    'r.oncomplete=()=>{if(e!==void 0)RP?.sync?.file(n);i(e===void 0?a.result:!0)},r.onabort=()=>s(r.error)',
  ],
  [
    'accounts: load driver',
    'localStorage.getItem(Sg)',
    'RoverPack.readProgress(localStorage,RoverPack.LEGACY)',
  ],
  [
    'accounts: save driver',
    'localStorage.setItem(Sg,JSON.stringify(n)),!0',
    'RP?.garage?RP.garage.persist():(localStorage.setItem(RoverPack.slotName(RoverPack.LEGACY),JSON.stringify(n)),!0)',
  ],
  [
    'accounts: driver collection',
    'indexedDB.open("rover-rally-v1",1)',
    'indexedDB.open(RoverPack.slotName("rover-rally-v1"),1)',
  ],
]
