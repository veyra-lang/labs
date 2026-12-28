export type ToolName =
  | 'veyra_focus'
  | 'veyra_patch'
  | 'veyra_guide'
  | 'veyra_examples'
  | 'veyra_format'
  | 'veyra_check'
  | 'veyra_review'
  | 'veyra_trace'
  | 'veyra_compare'
export interface Tool {
  name: ToolName
  description: string
  inputSchema: {
    type: 'object'
    properties: Record<string, object>
    required: string[]
    additionalProperties: false
  }
  annotations: {
    readOnlyHint: true
    destructiveHint: false
    idempotentHint: true
    openWorldHint: false
  }
}
export const definitions: readonly Tool[]
export const deadlineMs: 5000
export interface Inspection {
  ok: boolean
  diagnostic?: { code: string; message: string; line?: number; column?: number }
  [key: string]: unknown
}
export interface AttachedProject {
  source: string
  file?: string
  dependencies?: ReadonlyArray<{ readonly name: string; readonly source: string }>
}
export function inspect(
  name: ToolName,
  input?: Record<string, unknown>,
  options?: {
    signal?: AbortSignal
    timeout?: number
    project?: AttachedProject | (() => AttachedProject)
  },
): Promise<Inspection>
