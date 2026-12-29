import type { GameProject, GameReplay } from '@veyra-lang/engine/play'
import type { Scene } from '@veyra-lang/engine/scene'
import type { GameReplay as StageReplay } from '@veyra-lang/engine/runtime'
export type BoardInput = GameProject | GameReplay | Scene | StageReplay | string
export function desktopSources(
  input: BoardInput,
  out: string,
  options?: { size?: boolean },
): { path: string; files: string[] }
export function buildDesktop(
  input: BoardInput,
  out: string,
  options?: {
    size?: boolean
    drawingCache?: boolean
    /** Compile and seal both Apple silicon and Intel slices, targeting macOS 13. */
    universal?: boolean
    /** Seal resources with an ad hoc signature. Universal builds always do this. */
    signLocal?: boolean
  },
): { path: string; binary: string; bytes: number }
