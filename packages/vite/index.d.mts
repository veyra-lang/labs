import type { Plugin } from 'vite'
import type { PluginOptions } from '@veyra-lang/typescript'

export type VeyraPluginOptions = Pick<PluginOptions, 'onKernel' | 'onSkip' | 'strictKernels'> & {
  declarations?: boolean | 'node'
}
export default function veyra(options?: VeyraPluginOptions): Plugin
