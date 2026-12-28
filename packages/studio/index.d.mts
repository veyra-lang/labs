import type { GameProject } from '@veyra-lang/engine/play'
import type { Scene } from '@veyra-lang/engine/scene'
export function studioPage(): string
export function startPage(): string
export function rollbackPage(): string
export function gamesPage(): string
export function buildGame(input: Scene | GameProject | string): { html: string; bytes: Uint8Array }
