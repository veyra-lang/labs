import { run, fixtures } from '../../bench/idioms/measure.mjs'
const decode = source => Uint8Array.from(atob(source), c => c.charCodeAt(0))
onmessage = ({ data }) => {
  try {
    const cases = fixtures(data.inputs)
    if (data.input !== 0) cases.push(cases[data.input - 1])
    postMessage({
      result: run(decode(data.veyra), decode(data.rust), cases, { rounds: 20, ms: 7 }),
    })
  } catch (err) {
    postMessage({ error: err.message })
  }
}
