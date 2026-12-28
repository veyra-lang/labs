// One QuickJS runtime per Run. Guest code gets no browser objects, host
// functions, module loader, files or sockets. Only a bounded text report
// crosses the boundary. The owner terminates the worker after each job.
import {
  newQuickJSWASMModuleFromVariant,
  shouldInterruptAfterDeadline,
} from 'quickjs-emscripten-core'
import variant from '@jitl/quickjs-singlefile-browser-release-sync'
import { runData } from '../runs/data.mjs'

// This closure and the console live entirely inside QuickJS. Capture the
// intrinsics before a program is allowed to change its own globals.
const reporter = `(function(){
  const logs = []
  const string = String, encode = JSON.stringify, keys = Object.keys
  const slice = Function.prototype.call.bind(String.prototype.slice)
  const isList = Array.isArray, isView = ArrayBuffer.isView
  const finite = Number.isFinite
  function repr(x,depth=0){
    if(depth>2)return '…'
    if(typeof x==='string')return encode(slice(x,0,512))
    if(typeof x==='bigint')return string(x)+'n'
    if(typeof x==='function')return '[function]'
    if(!x||typeof x!=='object')return string(x)
    const list=isList(x)||isView(x)
    const n=list?x.length:0
    const names=list?null:keys(x)
    const count=list?n:names.length
    let s=list?'[':'{'
    for(let i=0;i<12&&i<count;i++){
      if(i)s+=', '
      const k=list?i:names[i]
      if(!list)s+=slice(k,0,72)+': '
      s+=repr(x[k],depth+1)
      if(s.length>900)return slice(s,0,900)+'…'
    }
    return s+(count>12?', …':'')+(list?']':'}')
  }
  function log(...args){
    if(logs.length>=24)return
    let s=''
    for(let i=0;i<args.length&&i<12;i++){
      if(i)s+=' '
      s+=typeof args[i]==='string'?slice(args[i],0,512):repr(args[i])
    }
    logs[logs.length]=slice(s,0,768)
  }
  globalThis.console={log,warn:log,error:log}
  return function(mod,example){
    let output=''
    for(const k of keys(mod)){
      if(output.length>=3900)break
      if(typeof mod[k]!=='function')output+=slice(k,0,64)+' = '+repr(mod[k])+'\\n'
    }
    if(logs.length){
      if(output)output+='\\n'
      output+='Console\\n'
      for(const row of logs)output+=row+'\\n'
    }
    const a=Object.create(null)
    function grab(name,size,channel){
      const x=mod[name]
      if(!(isList(x)||isView(x))||x.length!==size)return
      const values=[]
      for(let i=0;i<size;i++){
        const n=channel==null?x[i]:x[i]?.[channel]
        if(!finite(n))return
        values[i]=n
      }
      a[channel==null?name:name+channel]=values
    }
    if(example==='switches')grab('odds',404)
    if(example==='flags'){
      for(const field of ['evens','exclusions','allowed']){
        const values=mod[field]
        if(isList(values)&&values.length<=1024)grab(field,values.length)
      }
    }
    if(example==='motion')a.stats=[mod.speed,mod.count]
    if(example==='julia')grab('image',36864)
    if(example==='quarry')grab('blocks',1650)
    if(example==='gravity'){grab('path',481,0);grab('path',481,1)}
    if(example==='basin'){grab('level',16);grab('height',16)}
    if(example==='route-run'){grab('walls',96);grab('path',96);grab('distance',96)}
    if(example==='packet-run')grab('bytes',20)
    return encode({output:slice(output,0,4096),a,result:finite(mod.result)?mod.result:null})
  }
})()`
function visual(report, id) {
  const values = report.a
  const arrays = Object.create(null)
  const manifest = {}
  const take = (key, size, store = key, integer = false) => {
    const a = values?.[key]
    if (
      !Array.isArray(a) ||
      a.length !== size ||
      !a.every(integer ? Number.isSafeInteger : Number.isFinite)
    )
      return
    arrays[store] = Float64Array.from(a)
  }
  if (id === 'score' && Number.isFinite(report.result)) return { kind: 'score', hit: report.result }
  if (
    id === 'motion' &&
    Number.isFinite(report.result) &&
    values?.stats?.[1] === 65536 &&
    Number.isFinite(values.stats[0])
  )
    return { kind: 'motion', x: report.result, vx: values.stats[0], count: 65536 }
  if (id === 'flags') {
    for (const [field, name] of [
      ['evens', 'even'],
      ['exclusions', 'blocked'],
      ['allowed', 'allowed'],
    ]) {
      const list = values?.[field]
      if (
        !Array.isArray(list) ||
        list.length > 1024 ||
        !list.every(i => Number.isSafeInteger(i) && i >= 0 && i < 1024)
      )
        return null
      arrays[name] = new Uint32Array(32)
      for (const i of list) arrays[name][i >>> 5] |= 1 << (i & 31)
    }
  }
  if (id === 'switches') take('odds', 404)
  if (id === 'julia') take('image', 36864, 'escape', true)
  if (id === 'gravity') {
    take('path0', 481, 'path.x')
    take('path1', 481, 'path.y')
  }
  if (id === 'quarry') {
    take('blocks', 1650, 'Cove_cells', true)
    manifest.worlds = [
      { name: 'Cove', width: 15, height: 10, depth: 11, palette: ['air', 'shale', 'turf', 'ore'] },
    ]
  }
  if (id === 'basin') {
    take('level', 16, 'level', true)
    take('height', 16, 'height', true)
  }
  if (id === 'route-run') {
    for (const key of ['distance', 'path', 'walls']) take(key, 96, key, true)
  }
  if (id === 'packet-run') {
    take('bytes', 20, 'Command_bytes', true)
    manifest.packets = [
      {
        name: 'Command',
        fields: [
          { name: 'seq', ty: 'int', offset: 6, size: 4 },
          { name: 'dx', ty: 'int', offset: 10, size: 4 },
          { name: 'dy', ty: 'int', offset: 14, size: 4 },
          { name: 'jump', ty: 'bool', offset: 18, size: 1 },
          { name: 'tool', ty: 'byte', offset: 19, size: 1 },
        ],
      },
    ]
  }
  return runData({ arrays, manifest }, id, report.result)
}
function run(engine, code, example) {
  const ctx = engine.newContext()
  ctx.runtime.setMemoryLimit(12 * 1024 * 1024)
  ctx.runtime.setMaxStackSize(512 * 1024)
  ctx.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + 850))
  const live = []
  function keep(res) {
    if (res.error) {
      const err = res.error
      try {
        const message = ctx.typeof(err) === 'object' ? ctx.getProp(err, 'message') : err
        const msg =
          ctx.typeof(message) === 'string'
            ? ctx.getString(message).slice(0, 512)
            : 'The module threw a value.'
        if (message !== err) message.dispose()
        throw Error(
          msg === 'interrupted' ? 'Execution time limit reached. Check the loop conditions.' : msg,
        )
      } finally {
        err.dispose()
      }
    }
    live.push(res.value)
    return res.value
  }
  try {
    const reader = keep(ctx.evalCode(reporter, 'output.js', { type: 'global' }))
    const result = keep(ctx.evalCode(code, 'module.mjs', { type: 'module' }))
    const jobs = ctx.runtime.executePendingJobs(64)
    if (jobs.error) keep(jobs)
    if (jobs.value === 64) throw Error('The task queue reached its 64-job limit.')
    const state = ctx.getPromiseState(result)
    if (state.type === 'pending') throw Error('The module is waiting for an unresolved promise.')
    if (state.type === 'rejected') keep(state)
    if (state.value !== result) live.push(state.value)
    const label = ctx.newString(example || '')
    live.push(label)
    const value = keep(ctx.callFunction(reader, ctx.undefined, state.value, label))
    if (ctx.typeof(value) !== 'string') throw Error('Expected an output report.')
    const raw = ctx.getString(value)
    if (raw.length > 524288) throw Error('Output exceeds the report limit.')
    const report = JSON.parse(raw)
    if (typeof report?.output !== 'string') throw Error('The program produced no readable output.')
    return { output: report.output.slice(0, 4096).trimEnd(), picture: visual(report, example) }
  } finally {
    for (const h of live.reverse()) if (h.alive) h.dispose()
    ctx.dispose()
  }
}
onmessage = async ({ data }) => {
  try {
    if (typeof data.code !== 'string' || data.code.length > 262144)
      throw RangeError('The module is too large to run here.')
    const engine = await newQuickJSWASMModuleFromVariant(variant)
    const start = performance.now()
    const result = run(engine, data.code, data.example)
    postMessage({ type: 'ran', ...result, elapsed: performance.now() - start })
  } catch (e) {
    postMessage({ type: 'runtime-error', error: String(e.message || e).slice(0, 650) })
  }
}
