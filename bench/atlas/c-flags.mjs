// Both the multi-language run and the compiler comparison use these settings.
export const common = [
  '-O3',
  '-ffp-contract=off',
  '-fno-math-errno',
  '-fPIC',
  process.arch === 'arm64' ? '-mcpu=native' : '-march=native',
]
export const ld = [process.platform === 'darwin' ? '-dynamiclib' : '-shared']
export const suffix = process.platform === 'darwin' ? '.dylib' : '.so'
