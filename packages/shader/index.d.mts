import type { Source, Scalar } from '@veyra-lang/veyra'
export interface ShaderOptions {
  entry?: string
  file?: string
  allowNarrowing?: boolean
}
export type GLSLScalar = 'float' | 'int' | 'bool'
export interface ShaderProgram {
  source: string
  entry: 'vyEntry'
  parameters: Array<{ name: string; type: Scalar; glsl: GLSLScalar; default?: number | boolean }>
  result: Scalar
  glslResult: GLSLScalar
  precision: 'highp'
  narrowed: boolean
  functions: number
}
export class ShaderError extends SyntaxError {
  readonly code: 'VSHADER'
  readonly file: string
  readonly line: number
  readonly column: number
  readonly functionName: string
  constructor(
    message: string,
    token?: { file?: string; line?: number; column?: number },
    fn?: string,
  )
}
export function compileShader(source: Source, options?: ShaderOptions): ShaderProgram
