// Historical compiler reference for differential tests only.
// Same lane order as Wasm. Calls from the scalar epilogue are
// disallowed. Fallback for non-vector C starts at the original index.
export function emitNativeLags(s, plan, start, ctx) {
  const { ln, open, close, field, array, expr, statements } = ctx
  const {
    acc,
    initial,
    offset,
    fixed,
    limit,
    width,
    lanes,
    swap,
    commit,
    cutoff,
    triangle,
    stride,
  } = plan
  const cursor = field(s.idx),
    sum = field(acc),
    ty = lanes === 4 ? 'float' : 'double'
  const a = array(fixed),
    b = array(offset),
    seed = expr(initial)
  const product = (a, b) => (swap ? b + '*' + a : a + '*' + b)
  const packed = stride === 1
  const blocks = packed ? width / lanes : width
  ln('#if defined(__clang__) || defined(__GNUC__)')
  open(`for(;${start}<${limit};${start}+=${width})`)
  ln(`int32_t ${cursor}=${start};`)
  if (s.body[0].kind === 'init') ln(`${ty} ${sum};`)
  if (packed) ln(`typedef ${ty} series_t __attribute__((vector_size(16)));`)
  for (let block = 0; block < blocks; block++) {
    if (packed) ln(`series_t row${block}={${Array(lanes).fill(seed).join(',')}};`)
    else ln(`${ty} row${block}=${seed};`)
    if (triangle)
      for (let n = 0; n < lanes; n++) {
        const count = block * lanes + n
        for (let j = 0; j < count; j++) {
          const l = `${a}[${cursor}+${width - 1 - count + j}]`,
            r = `${b}[${j}]`
          ln(`row${block}[${n}]+=${product(l, r)};`)
        }
      }
  }
  const extent = triangle ? `${cutoff - width + 1}-${cursor}` : cutoff
  const basis = triangle ? `${cursor}+${width - 1}+col` : 'col'
  const data = triangle ? 'col' : `${cursor}*${stride}+col`
  open(`for(int32_t col=0;col<${extent};++col)`)
  ln(`${ty} x0=${a}[${basis}];`)
  if (packed) ln(`series_t repeated={${Array(lanes).fill('x0').join(',')}};`)
  for (let i = 0; i < blocks; i++) {
    if (packed) {
      ln(`series_t input${i}; memcpy(&input${i},${b}+${data}+${i * lanes},16);`)
      ln(`row${i}+=${product('repeated', 'input' + i)};`)
    } else {
      const input = `${b}[${data}+${i * stride}]`
      ln(`row${i}+=${product('x0', input)};`)
    }
  }
  close()
  for (let row = 0; row < width; row++) {
    const k = triangle ? width - 1 - row : row
    const value = packed ? `row${Math.floor(k / lanes)}[${k % lanes}]` : `row${k}`
    ln(`${sum}=${value};`)
    statements(commit)
    ln(`++${cursor};`)
  }
  close()
  ln('#endif')
}
