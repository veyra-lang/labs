import type { Scene, SceneNode, Position, Kind, EventRule } from '../scene.mjs'
import type { SceneAsset } from '../assets/index.mjs'

export const projectFormat: 'veyra.scene-project.1'
export const prefabFormat: 'veyra.prefab.1'
export const prefabLimits: Readonly<{
  templates: 48
  parts: 2048
  links: 4096
  copies: 64
  channels: 16
  metadataBytes: number
  fileBytes: number
  projectBytes: number
}>
export class PrefabError extends Error {
  code: string
  ru: string
  constructor(code: string, message: string, ru: string)
}
export interface Port {
  key: string
  kind: Kind
  name: string
}
export interface Template {
  id: string
  name: string
  version: number
  nodes: SceneNode[]
  actions: EventRule[]
  ports: Port[]
}
export interface Instance {
  root: string
  template: string
  parts: [string, string | null][]
  channels: [number, number][]
  targets: [string, string][]
}
export interface PrefabFile {
  format: typeof prefabFormat
  template: Template
  assets?: SceneAsset[]
}
export interface PrefabProject {
  format: typeof projectFormat
  level: Scene
  templates: Template[]
  instances: Instance[]
}
export type ProjectInput = PrefabProject | Scene | string
export interface Change {
  id: string
  name: string
  field:
    | 'name'
    | 'color'
    | 'parent'
    | 'x'
    | 'y'
    | 'z'
    | 'width'
    | 'height'
    | 'depth'
    | 'force'
    | 'channel'
    | 'motion'
    | 'artwork'
    | 'actions'
    | 'added'
    | 'removed'
  before: unknown
  after: unknown
}
export interface CopySummary {
  root: string
  name: string
  changes: Change[]
  kept: Change[]
  bindingsChanged?: boolean
  channels: Instance['channels']
  targets: Instance['targets']
}
export interface Variations {
  template: Template
  instance: Instance
  overrides: Change[]
}
export interface Bindings {
  channels?: 'shared' | 'private' | ReadonlyArray<readonly [number, number]>
  targets?: ReadonlyArray<readonly [string, string]>
}
export interface Placement extends Bindings {
  at?: Partial<Position>
  step?: Partial<Position>
  count?: number
  parent?: string | null
}
export interface Publication {
  shareNewTargets?: boolean
}
export type Command =
  | ({ kind: 'place'; template: string } & Placement)
  | ({ kind: 'bind'; root: string } & Bindings)
  | ({ kind: 'publish'; root: string } & Publication)
  | { kind: 'revert'; root: string }
export interface Preview {
  kind: Command['kind']
  template: string
  version: number
  selection: string
  copies: CopySummary[]
  templateChanges: Change[]
  changed: number
  kept: number
  changedOrder: boolean
  level: Scene
}
export function readProject(input: unknown): PrefabProject
export function readPrefab(input: unknown): PrefabFile
export function bakeLevel(input: ProjectInput): Scene
export function exportPrefab(input: ProjectInput, id: string): PrefabFile
export function importPrefab(
  input: ProjectInput,
  file: PrefabFile | string,
  name?: string,
): PrefabProject
export function capture(input: ProjectInput, nodeId: string, name?: string): PrefabProject
export function reconcile(input: ProjectInput, edited: Scene): PrefabProject
export function fork(input: ProjectInput, nodeId: string, name: string): PrefabProject
export function detach(input: ProjectInput, nodeId: string): PrefabProject
export function forget(input: ProjectInput, id: string): PrefabProject
export function inspect(input: ProjectInput, id: string): Variations | null
/** Apply only the original report returned by preview, against the same project revision. */
export function apply(input: ProjectInput, report: Preview): PrefabProject
export function preview(input: ProjectInput, command: Command): Preview
export function place(input: ProjectInput, template: string, options?: Placement): PrefabProject
export function publish(input: ProjectInput, root: string, options?: Publication): PrefabProject
export function revert(input: ProjectInput, root: string): PrefabProject
export function bind(input: ProjectInput, root: string, options: Bindings): PrefabProject
