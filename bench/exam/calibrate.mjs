import assert from 'node:assert/strict'
import { ids, calibrate, prompt, compilerHash, limits } from './cases.mjs'
const tasks = []
for (const id of ids) {
  try {
    const item = await calibrate(id)
    assert.equal(await prompt(id, 'feedback'), await prompt(id, 'examples'))
    tasks.push(item)
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
if (!process.exitCode)
  console.log(
    JSON.stringify({ format: 'veyra.exam.calibration.1', compilerHash, limits, tasks }, null, 2),
  )
