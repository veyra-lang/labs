// Recognise a nearest-item scan. The index is meaningful even on ties:
// strict comparison preserves the first match and leaves both original
// locals alone if no item improves on the incoming value.
export function bestRow(loop) {
  if (
    loop.pointwise ||
    loop.tile ||
    loop.inclusive ||
    loop.body.length !== 1 ||
    loop.start.kind !== 'num' ||
    loop.start.value < 0 ||
    loop.end.kind !== 'num' ||
    loop.end.value - loop.start.value < 32
  )
    return
  const branch = loop.body[0]
  if (
    branch.kind !== 'branch' ||
    branch.negate ||
    branch.no.length ||
    branch.yes.length !== 2 ||
    !branch.test.pure ||
    !branch.yes.every(
      s =>
        s.kind === 'set' &&
        s.a.kind === 'read' &&
        s.a.sym.kind === 'local' &&
        s.a.ty === 'int' &&
        !s.compound &&
        !s.transfer,
    )
  )
    return
  const load = x =>
    x.kind === 'load' &&
    x.proved &&
    x.ty === 'int' &&
    !x.arr.flex &&
    x.arr.kind === 'buffer' &&
    x.arr.storage !== 'byte' &&
    x.index.kind === 'read' &&
    x.index.sym === loop.idx
  const index = branch.yes.find(s => s.x.kind === 'read' && s.x.sym === loop.idx)
  const best = branch.yes.find(s => load(s.x))
  if (!index || !best || index.a.sym === best.a.sym) return
  const parts =
    branch.test.kind === 'binary' && branch.test.op === '&'
      ? [branch.test.a, branch.test.b]
      : [branch.test]
  const compare = parts.find(
    x =>
      x.kind === 'binary' &&
      ['<', '>'].includes(x.op) &&
      load(x.a) &&
      x.a.arr === best.x.arr &&
      x.b.kind === 'read' &&
      x.b.sym === best.a.sym,
  )
  if (!compare) return
  const other = parts.find(v => v !== compare)
  if (
    other &&
    (other.kind !== 'binary' ||
      !['==', '!='].includes(other.op) ||
      !load(other.a) ||
      other.b.kind !== 'num')
  )
    return
  return {
    best: best.a.sym,
    at: index.a.sym,
    values: best.x.arr,
    min: compare.op === '<',
    filter: other && { arr: other.a.arr, eq: other.op === '==', value: other.b.value },
    limit: loop.end.value - ((loop.end.value - loop.start.value) % 4),
  }
}
