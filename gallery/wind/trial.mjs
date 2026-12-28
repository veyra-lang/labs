// No live population is shared. Each worker starts with the same inlet,
// viscosity, obstacle, initial gust and protected region. Only walls vary.
export function configuration(vm) {
  const e = vm.exports
  const offsets = {}
  for (const name of [
    'designs',
    'flow.x',
    'flow.y',
    'flow.wall',
    'flow.curl',
    'flow.rho',
    'stream.x',
    'stream.y',
    'stream.speed',
  ]) {
    const array = vm.arrays[name]
    offsets[name] = [array.byteOffset, array.length]
  }
  return {
    module: vm.module,
    offsets,
    kind: e.bodyKind.value,
    speed: e.inlet.value,
    nu: e.viscosity.value,
    zone: [e.zoneX.value, e.zoneY.value, e.zoneW.value, e.zoneH.value],
    designs: vm.arrays.designs.slice(),
  }
}

export async function runTrial(config, which, progress, signal, onMainThread) {
  const e = new WebAssembly.Instance(config.module, { math: Math }).exports
  const arrays = {}
  for (const [name, [start, length]] of Object.entries(config.offsets)) {
    const View = name === 'designs' ? Uint8Array : name === 'flow.wall' ? Int32Array : Float32Array
    arrays[name] = new View(e.memory.buffer, start, length)
  }
  e.fluid(config.speed, config.nu)
  e.shelter(config.kind)
  if (!e.protect(...config.zone)) throw Error('Bad target')
  arrays.designs.set(config.designs)
  e.use(which)
  const samples = []
  for (let i = 0; i < 36; i++) {
    if (signal?.aborted) throw Error('Cancelled')
    e.advance(30)
    if (i >= 24) {
      const mean = e.measure()
      samples.push({ step: e.frame.value, mean, peak: e.peakSpeed.value, repairs: e.repairs.value })
    }
    progress?.((i + 1) / 36)
    if (onMainThread) await new Promise(resolve => setTimeout(resolve, 0))
  }
  e.trace()
  const fields = {}
  for (const [name, view] of Object.entries(arrays))
    if (name !== 'designs') fields[name] = view.slice()
  const mean = samples.reduce((sum, sample) => sum + sample.mean, 0) / samples.length
  const peak = Math.max(...samples.map(sample => sample.peak))
  return { samples, mean, peak, repairs: e.repairs.value, fields }
}

export async function compare(config, signal, notify) {
  const workers = [],
    progress = [0, 0]
  function update(i, value) {
    progress[i] = value
    notify((progress[0] + progress[1]) / 2)
  }
  if (globalThis.Worker) {
    const text =
      'const run=' +
      runTrial.toString() +
      ';self.onmessage=({data})=>run(data.config,data.which,p=>self.postMessage({p})).then(result=>self.postMessage({result},Object.values(result.fields).map(a=>a.buffer))).catch(()=>self.postMessage({failed:true}))'
    const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }))
    try {
      return await Promise.all(
        [0, 1].map(
          which =>
            new Promise((resolve, reject) => {
              const worker = new Worker(url, { name: 'Wind ' + which })
              workers.push(worker)
              const abort = () => reject(Error('Cancelled'))
              signal.addEventListener('abort', abort, { once: true })
              worker.onerror = event => {
                event.preventDefault()
                reject(Error('Worker unavailable'))
              }
              worker.onmessage = ({ data }) => {
                if (data.failed) reject(Error('Trial failed'))
                else if (data.result) {
                  signal.removeEventListener('abort', abort)
                  resolve(data.result)
                } else update(which, data.p)
              }
              worker.postMessage({ config, which })
            }),
        ),
      )
    } catch (error) {
      if (signal.aborted) throw error
    } finally {
      workers.forEach(worker => worker.terminate())
      URL.revokeObjectURL(url)
    }
  }
  const tests = []
  for (const i of [0, 1])
    tests.push(await runTrial(config, i, value => update(i, value), signal, true))
  return tests
}

export function records(config, pair) {
  const rows = [
    'plan,added_cells,inlet,viscosity,body,x,y,width,height,step,mean_speed,peak_speed,cell_resets',
  ]
  for (const [i, result] of pair.entries()) {
    const n = config.designs.length / 2
    const count = config.designs.subarray(i * n, (i + 1) * n).reduce((a, b) => a + b, 0)
    for (const sample of result.samples)
      rows.push(
        [
          i ? 'B' : 'A',
          count,
          config.speed,
          config.nu,
          config.kind,
          ...config.zone,
          sample.step,
          sample.mean,
          sample.peak,
          sample.repairs,
        ].join(','),
      )
  }
  return rows.join('\n') + '\n'
}
export function relative(pair, key) {
  const first = pair[0][key],
    second = pair[1][key]
  if (first === 0) return second === 0 ? 0 : null
  return (100 * (second - first)) / first
}

export function changeLabel(pair, key) {
  const value = relative(pair, key)
  if (value === null) return '—'
  const rounded = Math.round(value * 10) / 10
  return (rounded > 0 ? '+' : '') + rounded.toFixed(1) + '%'
}
