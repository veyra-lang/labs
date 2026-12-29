import { readFile } from 'node:fs/promises'
import { openPool, slots } from './pool.mjs'

const bytes = await readFile(new URL('./snapshot.wasm', import.meta.url))
const pool = await openPool(await WebAssembly.compile(bytes), { frames: slots(2), workers: 2 })
try {
  const write = pool.reserve(1, 9007199254740993n)
  if (!write) throw Error('Both snapshots are busy')
  const { x, z, flags } = write.input
  x[0] = -20
  z[0] = 513
  flags[0] = 165
  const result = await write.commit()
  try {
    console.log(result.revision, [...result.bytes]) // 9007199254740993n [236, 255, 1, 2, 165]
  } finally {
    result.release()
  }
} finally {
  await pool.close()
}
