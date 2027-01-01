import { compilerHash, ids, calibrate, versions, inputs, expression } from './cases.mjs'
import assert from 'node:assert/strict'
for (const invalid of [
  '@import("std")',
  'x } fn main() { y',
  '{x',
  'a + y',
  'x // y',
  'while true {}',
  'x); y',
  'x+i32',
  'x+solve(y,x)',
  '1234567',
  'x\u0000y',
  '(x}',
])
  assert.equal(expression(invalid), null, invalid)
const tools = versions()
const tasks = []
for (const id of ids) tasks.push(await calibrate(id))
console.log(
  JSON.stringify(
    { format: 'veyra.paired.calibration.1', compilerHash, tools, inputs, tasks },
    null,
    2,
  ),
)
