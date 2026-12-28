import { readFileSync } from 'node:fs'
import { emitModule, transformKernels, writeTypes } from '@veyra-lang/typescript'

// Vite owns raw text, worker and asset queries. Do not feed a virtual module
// or a URL import through the host filesystem.
function localFile(id) {
  if (id.startsWith('\0')) return
  const [file, query] = id.split('?', 2)
  if (
    query &&
    [...new URLSearchParams(query).keys()].some(key => !['v', 't', 'import'].includes(key))
  )
    return
  return file
}

export default function veyra({
  declarations = false,
  strictKernels = false,
  onKernel,
  onSkip,
} = {}) {
  return {
    name: 'veyra',
    enforce: 'pre',
    load(id) {
      const file = localFile(id)
      if (!file?.endsWith('.vey')) return null
      const { code } = emitModule(readFileSync(file, 'utf8'), file)
      if (declarations) writeTypes(file, { node: declarations === 'node' })
      return { code, map: null }
    },
    transform(text, id) {
      if (!text.includes('// @veyra')) return null
      const file = localFile(id)
      if (
        !file ||
        !/\.(?:m?ts|tsx)$/.test(file) ||
        /\.d\.m?ts$/.test(file) ||
        file.replaceAll('\\', '/').includes('/node_modules/')
      )
        return null
      const { code, skipped, kernels } = transformKernels(text, { strict: strictKernels })
      for (const skip of skipped) {
        if (onSkip) onSkip({ ...skip, file })
        else this.warn(`${file}:${skip.line} · Original TypeScript kept. ${skip.reason}`)
      }
      for (const kernel of kernels) onKernel?.({ ...kernel, file })
      if (!kernels.length) return null
      return { code, map: null }
    },
  }
}
