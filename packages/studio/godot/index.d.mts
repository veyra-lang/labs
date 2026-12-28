import type { BoardInput } from '../desktop/index.mjs'

export interface GodotOptions {
  godot?: string
  className?: string
  size?: boolean
}

export interface GodotProject {
  platform: string
  binary: string
  editor: string
  className: string
  path: string
  files: string[]
}

export function target(className?: string): { key: string; file: string }
export function buildGodot(
  input: BoardInput,
  output: string,
  options?: GodotOptions & { kernel?: false },
): GodotProject
export function buildGodot(
  source: string,
  output: string,
  options: GodotOptions & { kernel: true; budget?: number },
): GodotProject
