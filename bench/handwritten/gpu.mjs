const N = 131072
const shader = `
struct Args { mx: f32, my: f32, gust: f32, pad: f32 }
@group(0) @binding(0) var<uniform> args: Args;
@group(0) @binding(1) var<storage, read_write> x: array<f32>;
@group(0) @binding(2) var<storage, read_write> y: array<f32>;
@group(0) @binding(3) var<storage, read_write> vx: array<f32>;
@group(0) @binding(4) var<storage, read_write> vy: array<f32>;
@group(0) @binding(5) var<storage, read> hx: array<f32>;
@group(0) @binding(6) var<storage, read> hy: array<f32>;

@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
  let dx = x[i] - args.mx;
  let dy = y[i] - args.my;
  let blow = args.gust / (dx * dx + dy * dy + 0.004);
  vx[i] = (vx[i] + (hx[i] - x[i]) * 0.05 + (dx - dy * 0.9) * blow) * 0.88;
  vy[i] = (vy[i] + (hy[i] - y[i]) * 0.05 + (dy + dx * 0.9) * blow) * 0.88;
  x[i] += vx[i];
  y[i] += vy[i];
}`

export async function create(columns) {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('No WebGPU')
  const device = await adapter.requestDevice()
  const { STORAGE, UNIFORM, COPY_SRC, COPY_DST, MAP_READ } = GPUBufferUsage
  const module = device.createShaderModule({ code: shader })
  const pipeline = await device.createComputePipelineAsync({
    layout: 'auto',
    compute: { module, entryPoint: 'main' },
  })
  const args = device.createBuffer({ size: 16, usage: UNIFORM | COPY_DST })
  const names = ['x', 'y', 'vx', 'vy', 'hx', 'hy']
  const buffers = names.map(name => {
    const buffer = device.createBuffer({ size: N * 4, usage: STORAGE | COPY_SRC | COPY_DST })
    device.queue.writeBuffer(buffer, 0, columns[name])
    return buffer
  })
  const back = device.createBuffer({ size: N * 8, usage: MAP_READ | COPY_DST })
  const group = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [args, ...buffers].map((buffer, binding) => ({ binding, resource: { buffer } })),
  })
  return async function step(mx, my, gust) {
    device.queue.writeBuffer(args, 0, new Float32Array([mx, my, gust, 0]))
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginComputePass()
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, group)
    pass.dispatchWorkgroups(N / 128)
    pass.end()
    encoder.copyBufferToBuffer(buffers[0], 0, back, 0, N * 4)
    encoder.copyBufferToBuffer(buffers[1], 0, back, N * 4, N * 4)
    device.queue.submit([encoder.finish()])
    await back.mapAsync(GPUMapMode.READ)
    const result = new Float32Array(back.getMappedRange().slice(0))
    back.unmap()
    columns.x.set(result.subarray(0, N))
    columns.y.set(result.subarray(N))
  }
}
