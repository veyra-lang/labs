// The kinds of rovers one can choose.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import * as kinds from './kinds.mjs'
export * from './kinds.mjs'

export function types(host, pack) {
  void host
  pack.types = { ...kinds }
}
