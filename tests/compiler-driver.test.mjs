import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile, execFileSync, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  mkdtempSync,
  mkdirSync,
  readFileSync as read,
  writeFileSync as write,
  rmSync,
  readdirSync as ls,
  statSync,
  symlinkSync,
  linkSync,
  existsSync,
} from 'node:fs'
import { buildCompiler } from '../compiler/build.mjs'

const supported = process.platform !== 'win32' && spawnSync('cc', ['--version']).status === 0
const run = promisify(execFile)
const quote = text => "'" + text.replaceAll("'", "'\\''") + "'"

test(
  'POSIX veyrac isolates concurrent linkers and preserves the previous executable on failure',
  { skip: !supported },
  async t => {
    const root = mkdtempSync(join(tmpdir(), 'veyra-native-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const dir = '.target builds ◇○'
    const filename = '-αβγδ ①②'
    const at = (...items) => join(root, ...items)
    mkdirSync(at(dir))
    const compiler = at('tools', 'veyrac')
    buildCompiler(at('tools'), { prebuilt: true })
    const source = 'main ικλμ.vey'
    const save = x => write(at(source), 'pub fn main(units:int=2)->int = ' + x + ' * units')
    save(21)
    const command = (name, cache, program = source) => [
      'build',
      program,
      '--native',
      ...(cache ? ['--incremental', cache] : []),
      '-o',
      name,
    ]
    const build = (name, cache, options = {}) =>
      spawnSync(compiler, command(name, cache), {
        cwd: root,
        timeout: 30000,
        encoding: 'utf8',
        ...options,
      })
    const call = name => Number(execFileSync(at(name), [], { encoding: 'utf8', timeout: 30000 }))
    const output = join(dir, filename)
    const old = '.veyrac.XXXXXX'
    mkdirSync(at(dir, old))
    const sentinels = ['unit.c', 'program', 'program.i', 'program.o', join(old, 'unit.c')]
    for (const name of sentinels) write(at(dir, name), 'unrelated')
    function clean() {
      for (const name of sentinels) assert.equal(read(at(dir, name), 'utf8'), 'unrelated')
      assert.deepEqual(
        ls(at(dir)).filter(n => n.startsWith('.veyrac.')),
        [old],
      )
      assert(!ls(root).some(n => n.startsWith('.veyrac.')))
    }
    const checked = (...args) => {
      const result = build(...args)
      assert.equal(result.status, 0, result.stderr)
      clean()
      return result
    }
    await t.test(
      'stable file names inside an isolated directory also work with Unicode and leading dashes',
      () => {
        checked(output)
        assert.equal(call(output), 42)
        const first = read(at(output))
        assert.equal(statSync(at(output)).mode & 0o777, 0o700)
        checked(output)
        assert(read(at(output)).equals(first), 'rebuilding changed an executable')
        checked('-name with spaces')
        assert.equal(call('-name with spaces'), 42)
        assert(read(at('-name with spaces')).equals(first))
        const long = 'q'.repeat(249)
        checked(long)
        assert.equal(call(long), 42)
        const cache = 'πμσ ＡＢ'
        assert.match(checked(output, cache).stderr, /rebuilt object/)
        const cached = read(at(output))
        assert.match(checked(output, cache).stderr, /reused object/)
        assert(read(at(output)).equals(cached), 'an object hit changed the linked file')
        assert.equal(call(output), 42)
        save(23)
        assert.match(checked(output, cache).stderr, /rebuilt object/)
        assert(!read(at(output)).equals(cached))
        assert.equal(call(output), 46)
      },
    )
    await t.test(
      'conflicting source, cache and directory paths cannot consume the destination',
      () => {
        const cache = 'πμσ ＡＢ'
        const object = join(cache, 'veyrac-object.cache')
        const saved = read(at(object))
        const text = read(at(source))
        linkSync(at(source), at('hard input'))
        symlinkSync(source, at('soft input'))
        for (const name of [
          source,
          'hard input',
          'soft input',
          object,
          './' + object,
          cache,
          dir,
        ]) {
          const result = build(name, cache)
          assert.notEqual(result.status, 0, name)
          assert(read(at(object)).equals(saved))
          assert(read(at(source)).equals(text))
          clean()
        }
        for (const [name, folder] of [
          ['new', './new'],
          [join(dir, 'x'), dir + '/./x/'],
        ]) {
          assert.match(build(name, folder).stderr, /separate from the incremental cache/)
          assert(!existsSync(at(name)))
          clean()
        }
        assert.equal(call(output), 46)
      },
    )
    await t.test('a failed tool or a missing output never replaces an existing program', () => {
      const path = at('broken tools')
      mkdirSync(path)
      const mock = join(path, 'compiler.mjs')
      write(
        join(path, 'cc'),
        '#!/bin/sh\nexec ' + quote(process.execPath) + ' ' + quote(mock) + ' "$@"\n',
        { mode: 0o700 },
      )
      write(
        mock,
        `import {readFileSync as read,writeFileSync as write,statSync} from'node:fs'
     import {basename,dirname}from'node:path'
     const args=process.argv.slice(2)
     const file=args[args.indexOf('-o')+1]
     const dir=dirname(file)
     const source=args.find(a=>a.endsWith('unit.c'))
     write('paths.json',JSON.stringify({name:basename(file),stage:basename(dir),source:basename(source),mode:statSync(dir).mode&0o777}))
     if(read('fault','utf8')==='partial'){
       write(file,'not a program')
       process.exitCode=1
     }`,
      )
      const before = read(at(output))
      for (const mode of ['partial', 'missing']) {
        write(at('fault'), mode)
        const result = build(output, null, { env: { PATH: path } })
        assert.notEqual(result.status, 0)
        if (mode === 'missing') assert.match(result.stderr, /regular executable/)
        const meta = JSON.parse(read(at('paths.json')))
        assert.equal(meta.name, 'program')
        assert.equal(meta.source, 'unit.c')
        assert.match(meta.stage, /^\.veyrac\.[a-zA-Z0-9]{6}$/)
        assert.equal(meta.mode & 0o077, 0)
        assert(read(at(output)).equals(before))
        assert.equal(call(output), 46)
        clean()
      }
    })
    await t.test(
      'simultaneous cold builds and cache refreshes cannot mix translation units',
      async () => {
        write(at('bonus.vey'), 'pub fn main()->int=91')
        const jobs = []
        for (const cache of [null, 'shared cache'])
          for (const name of [source, 'bonus.vey']) {
            const dest = join(dir, name + (cache ? '.cache' : '.direct'))
            jobs.push(
              run(compiler, command(dest, cache, name), { cwd: root, timeout: 30000 }).then(() =>
                assert.equal(call(dest), name === source ? 46 : 91),
              ),
            )
          }
        await Promise.all(jobs)
        await Promise.all(
          [source, 'bonus.vey'].map(name =>
            run(compiler, command(output, 'shared cache', name), { cwd: root, timeout: 30000 }),
          ),
        )
        assert([46, 91].includes(call(output)))
        checked(output, 'shared cache')
        assert.equal(call(output), 46)
        clean()
      },
    )
  },
)
