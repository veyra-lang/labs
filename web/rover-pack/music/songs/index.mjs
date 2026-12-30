// The songs of the islands, in the order of their regions.
import { blue } from './blue.mjs'
import { ember } from './ember.mjs'
import { frost } from './frost.mjs'
import { hollow } from './hollow.mjs'
import { quay } from './quay.mjs'
import { sandbar } from './sandbar.mjs'

const list = [quay, sandbar, hollow, blue, ember, frost]
export const SONGS = Object.fromEntries(list.map(s => [s.id, s]))
/** The song of a region. Regions without their own song borrow the first. */
export const songOf = region => (list[region] ?? list[0]).id
