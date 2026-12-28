// Every normal call uses the tool's one-shot production API. Keep this
// driver small so loading the other five tools is outside every clock.
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { join } from 'node:path'
import { modulePath } from './versions.mjs'

const [name, mode] = process.argv.slice(2)
const root = process.cwd()
const out = join(root, 'dist')
const main = join(root, 'main.js')
const pattern = 'entry-[hash].js'

function emitHtml(filename) {
  if (!filename) throw Error(name + ' did not emit an entry')
  const template = read(join(root, 'index.html'), 'utf8')
  write(join(out, 'index.html'), template.replace('./main.js', './' + filename))
}
async function adapter() {
  if (name === 'veyra') {
    const { build, createBuilder } = await import('../../packages/build/index.mjs')
    const options = { root, minify: false, target: 'es2022' }
    if (mode === 'context') {
      const builder = createBuilder(options)
      return { build: () => builder.rebuild(), close: () => builder.close() }
    }
    return { build: () => build(options) }
  }
  const api = await import(modulePath(name === 'rspack' ? '@rspack/core' : name))
  if (name === 'esbuild') {
    const options = {
      entryPoints: [main],
      outdir: out,
      entryNames: 'entry-[hash]',
      bundle: true,
      format: 'esm',
      target: 'es2022',
      platform: 'browser',
      minify: false,
      sourcemap: false,
      logLevel: 'silent',
      metafile: true,
    }
    const context = mode === 'context' ? await api.context(options) : null
    return {
      async build() {
        const result = await (context ? context.rebuild() : api.build(options))
        const key = Object.keys(result.metafile.outputs).find(
          file => result.metafile.outputs[file].entryPoint,
        )
        emitHtml(key.split(/[\\/]/).at(-1))
      },
      close: () => context?.dispose(),
    }
  }
  if (name === 'vite') {
    return {
      build: () =>
        api.build({
          root,
          base: './',
          configFile: false,
          publicDir: false,
          logLevel: 'silent',
          build: {
            outDir: out,
            target: 'es2022',
            minify: false,
            sourcemap: false,
            modulePreload: false,
            reportCompressedSize: false,
            emptyOutDir: false,
            rolldownOptions: { output: { entryFileNames: pattern } },
          },
        }),
    }
  }
  if (name === 'rolldown') {
    return {
      async build() {
        const result = await api.build({
          input: main,
          platform: 'browser',
          logLevel: 'silent',
          transform: { target: 'es2022' },
          write: true,
          output: {
            dir: out,
            format: 'esm',
            entryFileNames: pattern,
            minify: false,
            sourcemap: false,
          },
        })
        emitHtml(result.output.find(file => file.type === 'chunk' && file.isEntry)?.fileName)
      },
    }
  }
  const factory = name === 'webpack' ? api.default : api.rspack
  return {
    async build() {
      const instance = factory({
        mode: 'production',
        context: root,
        entry: main,
        target: ['web', 'es2022'],
        output: { path: out, filename: 'entry-[contenthash:8].js', module: true, clean: false },
        experiments: { outputModule: true },
        optimization: { minimize: false },
        devtool: false,
        performance: { hints: false },
      })
      try {
        const files = await new Promise((resolve, reject) =>
          instance.run((error, stats) => {
            if (error) return reject(error)
            if (stats.hasErrors())
              return reject(Error(stats.toString({ all: false, errors: true })))
            resolve(stats.compilation.entrypoints.get('main').getFiles())
          }),
        )
        emitHtml(files.find(file => file.endsWith('.js')))
      } finally {
        await new Promise((resolve, reject) =>
          instance.close(error => (error ? reject(error) : resolve())),
        )
      }
    },
  }
}
const tool = await adapter()
if (mode === 'cold') {
  await tool.build()
  await tool.close?.()
} else {
  process.on('message', async event => {
    try {
      if (event === 'close') {
        await tool.close?.()
        process.disconnect()
        return
      }
      const begin = process.hrtime.bigint()
      await tool.build()
      const ms = Number(process.hrtime.bigint() - begin) / 1e6
      process.send({ ms })
    } catch (error) {
      process.send({ error: error.stack || String(error) })
    }
  })
  process.send({ ready: true })
}
