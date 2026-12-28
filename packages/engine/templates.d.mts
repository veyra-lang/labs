import type { Scene } from './scene.mjs'
export const templates: Readonly<Record<'orchard' | 'crossing' | 'midnight' | 'empty', string>>
export function sampleScene(id?: keyof typeof templates): Scene
