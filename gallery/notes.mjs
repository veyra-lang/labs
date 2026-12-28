import { gameNotes } from './games-meta.mjs'
import { toolNotes } from './tools-meta.mjs'
import { scienceNotes } from './science-meta.mjs'
export const notes = { ...gameNotes, ...toolNotes, ...scienceNotes }
