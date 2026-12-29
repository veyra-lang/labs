export type DesktopTarget = 'macos' | 'linux-arm64' | 'linux-x64' | 'win32-arm64' | 'win32-x64'
export type PortTarget =
  DesktopTarget | 'web' | 'source' | 'abi' | 'ios' | 'android' | 'unreal' | 'steam'
export interface SteamSettings {
  appId: number
  depots: Partial<Record<DesktopTarget, number>>
  description?: string
}
export interface ExportOptions {
  /** A target, comma separated targets, or an array. Defaults to web. */
  target?: string | readonly (PortTarget | 'desktop' | 'all')[]
  recording?: unknown
  steam?: SteamSettings
  applicationId?: string
  mobileRuntime?: 'webview' | 'native'
  zig?: string
  cc?: string
  size?: boolean
  /** Build a sealed macOS 13 app for Apple silicon and Intel. Requires a macos target. */
  universal?: boolean
}
export interface BuildPlan {
  format: 'veyra.ports.1'
  name: string
  projectSHA256: string
  projectType: 'veyra.game.1' | 'veyra.scene.1'
  recordedTicks: number
  targets: PortTarget[]
  applicationId: string
  /** Present only for an explicitly selected universal macOS export. */
  universal?: true
  mobileRuntime?: 'webview' | 'native'
}
export interface DepotCheck {
  appId: number
  depots: number
  files: number
  bytes: number
  uploaded: false
  mode: 'local-dry-run'
}
export interface OutputFile {
  path: string
  bytes: number
  sha256: string
}
export type Artifact = {
  type: PortTarget
  entry: string
  applicationId?: string
  wasm?: string
  serviceWorker?: string
  bindings?: string
  texture?: 'BGRA8'
  profile?: string
  version?: number
  runtime?: 'webview' | 'native'
  architecture?: string
  signature?: string
} & Partial<DepotCheck>
export interface ExportManifest extends BuildPlan {
  artifacts: Artifact[]
  files: OutputFile[]
}
export const targets: readonly PortTarget[]
export function readProject(
  path: string,
  recording?: unknown,
): { project: unknown; recording?: unknown }
export function plan(project: unknown, options?: ExportOptions): BuildPlan
export function exportGame(
  project: unknown,
  options: ExportOptions & { out: string },
): ExportManifest
export function doctor(options?: Pick<ExportOptions, 'cc' | 'zig'>): {
  host: string
  tools: Record<string, string | null>
  capabilities: Record<PortTarget, string>
}
export function checkExport(folder: string): {
  name: string
  targets: PortTarget[]
  files: number
  bytes: number
  verified: true
  /** Universal apps have a portable header check. Only macOS can run codesign. */
  macSignatureCheck?: 'verified' | 'requires-macos'
}
export function checkSteam(folder: string): DepotCheck
