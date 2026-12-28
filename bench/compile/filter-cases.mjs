// Separate integer-filter workloads to reuse the existing storage,
// deterministic inputs, ABI checks and native transcript runner.
export const filterPaths = [
  'i32x4-pair-sum',
  'i32x4-guard-counts',
  'i32x4-displaced-prefix',
  'i32x4-differences',
  'i32x4-prefix-unroll',
  'paired-indices',
]
export function filterCases(quick) {
  const all = []
  const keep = (group, body) => all.push({ group, body })
  const vary = (first, rest = []) => (quick ? first : first.concat(rest))
  for (const n of vary(
    [32, 63, 131],
    [33, 34, 35, 36, 37, 48, 59, 64, 69, 127, 128, 129, 257, 319, 320],
  )) {
    for (const [array, mask, first, second, output] of vary(
      [
        ['a', '&3', 3, 0, -9],
        ['pixels', '', 0, 1, 7],
      ],
      [
        ['b', '&7', 6, 7, 0],
        ['a', '', -1, 0, 2147483647],
        ['a', '&31', 1, 2, -2147483648],
        ['pixels', '&127', 31, 32, -1],
        ['pixels', '', 255, 0, 0],
        ['b', '&255', 3, 5, 8],
      ],
    )) {
      const at = i => '(' + array + '[' + i + ']' + mask + ')'
      keep(
        'pair',
        `
        var k=q var v=target var sum=delta
        while k<${n} {
          v=${at('k')}
          if v==${first} {
            v=${output}
            if k+1<${n} && ${at('k+1')}==${second} { k+=1 }
          }
          sum += v
          k+=1
        }
        seen=k
        last=v
        return sum`,
      )
    }
  }
  for (const n of vary(
    [64, 123, 259],
    [37, 48, 65, 66, 67, 92, 128, 129, 130, 193, 256, 316, 320],
  )) {
    for (const d of vary([1, 9], [2, 3, 7, 16, 19, 32, 63, 65])) {
      if (2 * d + 32 > n) continue
      for (const [at, test, cmp] of vary(
        [
          ['a', '>=', '<'],
          ['pixels', '!=', '=='],
        ],
        [
          ['b', '>', '<='],
          ['a', '==', '>'],
        ],
      )) {
        keep(
          'guarded counts',
          `
        var total=target
        for i in 0..${n} {
          if ${at}[i]${test}7 {
            if i<${d} || a[i-${d}]${cmp}33 { total+=1 }
            if i>=${n - d} || pixels[i+${d}]${cmp}18 { total+=1 }
            if (i & 31)==31 || b[i+1]${cmp}10 { total+=1 }
            if i>0 && a[i-1] != 3 { total+=1 }
          }
        }
        return total`,
        )
      }
    }
    keep(
      'failing suffix',
      `
    var total=delta
    for i in 3..${n} {
      if a[i] != 0 {
        if i==3 || b[i-1]>1 {total+=1}
        if i>0 && a[i+5]<9 {total+=1}
      }
    }
    last=total
    return total`,
    )
    for (const c of vary([2, 2147483647], [3, 7, 5, 9, 16, 31, 255])) {
      keep(
        'balanced differences',
        `
      var total=q var dx=target var dy=delta
      for i in 3..${Math.min(n, 317)} {
         dx=a[i+1]+${c}*b[i+2]+a[i+3]-a[i-3]-${c}*b[i-2]-a[i-1]
         dy=b[i+2]*${c}+a[i-2]-a[i+2]-b[i-1]*${c}
         total+=abs(dx)+abs(dy)
      }
      seen=dx last=dy
      return total`,
      )
    }
  }
  for (const n of vary([16, 64, 124], [20, 24, 28, 32, 48, 68, 72, 96, 128, 160, 252, 304])) {
    for (const d of vary([4, 7, 33], [5, 11, 16, 23, 29, 127, 256])) {
      for (const [source, dest, previous] of vary(
        [
          ['a', 'b', 'b'],
          ['b', 'b', 'a'],
        ],
        [
          ['a', 'a', 'a'],
          ['b', 'a', 'b'],
          ['a', 'b', 'a'],
        ],
      )) {
        keep(
          'displaced prefix',
          `
       var k=target var sum=delta
       for i in 3..${3 + n} {
         k=q+i
         sum+=${source}[k]
         ${dest}[k]=sum
         if q>0 {${dest}[k]+=${previous}[k-${d}]}
       }
       seen=k last=sum
       return sum+k`,
        )
      }
    }
    keep(
      'temporary displacement',
      `
     var acc=target
     for i in 0..${n}{
       let k=i+delta
       acc+=a[k]
       b[k]=acc
     }
     return acc`,
    )
  }
  for (const n of vary([128, 256], [132, 160, 192, 212, 240, 320])) {
    for (const amount of vary([3, 2147483647], [1, 8, 9, 37, 128, 65536])) {
      keep(
        'guarded prefix',
        `
       var count=q var total=target var step=delta
       for i in 0..${n} {
         if b[i] > 0 {
           step=min(${amount},b[i])
           count+=step
           b[i]-=step
           if b[i]==0 { total+=count }
         }
       }
       seen=step last=count
       return total`,
      )
      for (const [left, right] of vary(
        [
          ['a[i]', 'b[i]'],
          ['a[i]', 'a[i]+b[i]+1'],
        ],
        [
          ['a[i]', 'a[i]'],
          ['b[i]', 'a[i]-b[i]'],
          ['a[i]&511', 'b[i]^q'],
          ['a[i]', 'a[(i+1)&255]'],
        ],
      )) {
        keep(
          'mixed indirect writes',
          `
         for i in 0..${n}{
           ids[${left}]+=${amount}
           ids[${right}]-=${amount - 2}
         }
         return ids[q&255]`,
        )
      }
    }
  }
  const pair = all[0].body
  for (const bad of [
    pair.replace('k+1<32', 'k+1<29'),
    pair.replace('k+1<32', 'k+2<32'),
    pair.replace('a[k+1]', 'b[k+1]'),
    pair.replace('==0', '==3'),
    pair.replace('sum += v', 'sum += v+1'),
    pair.replace('v=-9', 'v=-9 visits+=1'),
    pair.replace('v=-9', 'v=int(touch(k))'),
    pair.replace('v=-9', 'v=-9 if k==1 {break}'),
    pair.replace('k+=1 }', 'k+=2 }'),
    pair.replace('v=-9', 'v=k'),
    pair.replace('v=-9', 'v=-9 if k==3 {k+=1 continue}'),
  ]) {
    if (bad === pair) throw Error('Missing refusal case')
    keep('reject', bad)
  }
  const stripe = all.find(p => p.group === 'displaced prefix').body
  for (const bad of [
    stripe.replace('k-4', 'k-1'),
    stripe.replace('k-4', 'k-3'),
    stripe.replace('k-4', 'k-0'),
    stripe.replace('k-4', 'k-5+q'),
    stripe.replace('q+i', 'sum+i'),
    stripe.replace('q+i', 'i-k'),
    stripe.replace('q+i', 'int(touch(i))+i'),
    stripe.replace('q>0', 'sum>0'),
    stripe.replace('q>0', 'k>3'),
    stripe.replace('sum+=a[k]', 'sum+=a[k] if q==1 {continue}'),
    stripe.replace('sum+=a[k]', 'sum+=a[k] if k==7 {break}'),
    stripe.replace('b[k]=sum', 'b[k]=sum+delta'),
  ]) {
    if (bad === stripe) throw Error('Missing refusal case')
    keep('reject', bad)
  }
  const guards = all.find(p => p.group === 'guarded counts').body
  for (const bad of [
    guards.replace('a[i]>=7', 'touch(i)'),
    guards.replace('a[i-1]<33', 'int(touch(i))<33'),
    guards.replace('a[i-1]<33', 'a[total]<33'),
    guards.replace('a[i-1]<33', 'a[i-1]<total'),
    guards.replace('total+=1', 'total+=2'),
    guards.replace('total+=1', 'a[i]+=1'),
    guards.replace('total+=1', 'total+=1 break'),
    guards.replace('total+=1', 'total+=1 continue'),
  ]) {
    if (bad === guards) throw Error('Missing refusal case')
    keep('reject', bad)
  }
  return all
}

// Pairs across lane boundaries, two streams writing one position,
// repeated endpoints, empty masks and an invalid later lane.
export function filterInput(id, array, i, ordinary) {
  if (id === 0) return i & 3
  if (id === 1) return i & 1
  if (id === 3) return array === 1 ? 254 - (i % 255) : i % 255
  if (id === 4) return 0
  if (id === 5) return i % 10 === 0 ? 0 : 3
  if (id === 6) return i % 10 === 0 ? 1 : 0
  if (id === 7) return i === 125 && array === 1 ? 256 : i % 251
  if (id === 8) return i === 125 && array === 0 ? -1 : i % 251
  if (id === 9) return array === 1 ? 255 : 0
  if (id === 10) return array === 0 ? 0 : i & 255
  if (id === 11) return i % 2 === 0 ? 2147483647 : -2147483648
  return ordinary
}
