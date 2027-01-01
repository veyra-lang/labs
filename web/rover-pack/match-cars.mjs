import { KINDS } from './kinds.mjs'
import { moduleOf } from './modules.mjs'
import { engine } from './upgrades.mjs'
const labels = new Map(KINDS.map(k => [k.id, k.name]))
export const KIND_NAME = id => labels.get(id) ?? 'Rover'
export const carSpec = b =>
  [engine(b?.engine).name + (b?.stage ? ' · stage ' + b.stage : ''), moduleOf(b?.module)?.name]
    .filter(Boolean)
    .join(' · ')
