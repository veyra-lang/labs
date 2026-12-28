// Deterministic loop neighborhoods. Sizes straddle scalar, vector and
// block boundaries. Every probe returns a value and may also retain its
// last local values in globals for an independent observation.
export const loopStorage = `buffer a: int[320]
buffer b: int[320]
buffer pixels: byte[320]
buffer ids: int[256]
state seen = 0
state last = 0
state high = 0
state visits = 0

fn touch(i: int) -> bool {
  visits += 1
  b[i] = visits
  return a[i] > 0
}
`

export const sourceFor = probes =>
  loopStorage +
  probes
    .map(
      ({ body }, i) => `pub fn probe${i}(q: int, delta: int, target: int) -> int {\n${body}\n}\n`,
    )
    .join('\n')

export function loopCases(quick) {
  const cases = []
  const add = (group, body) => cases.push({ group, body })
  const vary = (first, rest) => (quick ? first : first.concat(rest))
  const lengths = vary([127], [32, 33, 62, 64, 65, 66, 129, 130, 131, 255, 256, 257])
  for (const n of lengths) {
    for (const step of vary([1, 31], [2, 3, 7, 8, 15, 16, 17, 29, 30])) {
      const rate = step % 7
      add(
        'rolling mean',
        `
        var total=target
        var sum=q
        for i in 0..${n} {
          sum+=a[i]
          if i>=${step} {sum-=a[i-${step}]}
          total+=sum>>${rate}
        }
        seen=sum
        return total`,
      )
      add(
        'leading correction',
        `
        var total=target
        var sum=q
        for i in 3..${n + 3} {
          sum-=a[i+5]
          if i<=${step + 2} {sum+=pixels[i-1]}
          total=max(total,sum*3)
        }
        seen=sum
        return total`,
      )
    }
    for (const op of vary(['+', 'min'], ['max', '|', '&', '^'])) {
      const term =
        op.length === 1 ? 'total=total' + op + '(sum>>>3)' : 'total=' + op + '(total,sum)'
      add(
        'prefix',
        `
        var total=target
        var sum=q
        for i in 1..${n + 1} {sum+=a[i] sum-=b[i-1] ${term}}
        seen=sum
        return total`,
      )
      const tail = op.length === 1 ? 'total=total' + op + 'final' : 'total=' + op + '(total,final)'
      add(
        'last vector',
        `
        var total=target
        var aux=0
        for i in 1..${n + 1} {
          let u=a[i]
          let v=a[i+1]
          let c=u+delta
          let d=(v^c)+i
          let e=(c-d)%31
          let g=(e<<5)-d
          let r=(g/7)+i
          let final=min(r,c)
          aux=max(c+d,g)
          ${tail}
        }
        seen=aux
        return total`,
      )
    }
    for (const cap of vary([8, 17, 32, 255], [9, 15, 16, 31, 33, 63, 64, 127, 128, 2147483647])) {
      for (const value of vary(['a[i]>>6'], ['pixels[i]', 'a[i+2]&3', 'a[i-2]^(-1)'])) {
        add(
          'capped runs',
          `
          var current=0
          var previous=delta
          var span=q
          var cost=target
          for i in 2..${n + 2}{
            current=${value}
            if previous!=current || span==${cap} {cost+=${cap % 2 ? -3 : 2} span=0}
            span+=1
            previous=current
          }
          seen=span
          last=current
          high=previous
          return cost`,
        )
      }
    }
    for (const op of ['min', 'max']) {
      for (const bound of vary([0], [-13, 4096, -2147483647, 2147483646])) {
        add(
          'clipped prefix',
          `
          var value=q
          var peak=target
          var sample=0
          for i in 1..${n + 1}{
            sample=a[i]&15
            value=${op}(${bound},value+(sample<3?2:sample<8?-3:0))
            peak=${op}(value,peak)
          }
          seen=value
          last=sample
          return peak`,
        )
      }
      add(
        'clipped branch',
        `
        var value=0
        var peak=target
        for i in 1..${n + 1}{
          let sample=pixels[i]
          if sample<77 {value${op === 'max' ? '+' : '-'}=3}
          else if sample<130 {value=${op}(0,value${op === 'max' ? '-' : '+'}2)}
          peak=${op}(peak,value)
        }
        seen=value
        return peak`,
      )
    }
    for (const op of vary(['<', '>'], ['<=', '>='])) {
      for (const order of vary([false], [true])) {
        const test = order ? 'b[at]' + op + 'b[i]' : 'b[i]' + op + 'b[at]'
        add(
          'extremum',
          `
          var at=4
          for i in 5..${n + 5} {if ${test} {at=i}}
          seen=b[at]
          return at`,
        )
      }
    }
    add(
      'vector row numbers',
      `
      var sum=target
      var mix0=0
      for i in 1..${n + 1} {
        mix0=i&255
        sum+=(a[i]*mix0+b[i]*(255-mix0)+127)/255
      }
      seen=mix0
      return sum`,
    )
  }
  // Whether the open suffix contributes depends on which arm updates
  // the peak. Test both outcomes and a changing, possibly negative carry.
  for (const n of vary([129], [97, 127, 128, 160, 191, 255, 256]))
    for (const comparator of vary(['=='], ['!=', '<', '>', '<=', '>=']))
      for (const source of vary(['a[i]&31'], ['pixels[i]', 'b[i+1]>>3']))
        for (const word of ['if', 'unless'])
          for (const reset of [true, false]) {
            const body = reset
              ? 'best=max(length,best) length=0'
              : 'length+=1 best=max(best,length)'
            const other = reset ? 'length+=1' : 'length=0'
            add(
              'open suffix',
              `
              var length=q
              var best=target
              for i in 1..${n + 1}{
                ${word} (${source})${comparator}10 {${body}}else{${other}}
              }
              last=length
              return best`,
            )
          }
  for (const bit of vary(
    [0, 31],
    Array.from({ length: 30 }, (_, i) => i + 1),
  ))
    for (const sign of ['==', '!='])
      for (const [offset, n] of vary(
        [[3, 160]],
        [
          [1, 128],
          [11, 192],
          [17, 256],
        ],
      ))
        add(
          'bit runs',
          `
          var span=5
          var best=7
          for i in ${offset}..${offset + n}{
            if (a[i]&${1 << bit})${sign}0 {span+=1 best=max(best,span)} else {span=0}
          }
          seen=span
          return best`,
        )

  for (const op of vary(['!=', '>='], ['>', '<=', '<', '==']))
    for (const delta of vary(['', '+delta'], ['-delta', '&delta', '|delta', '^delta']))
      for (const test of vary(['<'], ['<=']))
        for (const first of vary([1], [0, 2, 7, 28, 63])) {
          add(
            'first failing lane',
            `
            var i=${first}
            let stop=clamp(q,0,319)
            while i${test}stop && (a[i]${delta})${op}target {i+=1}
            return i`,
          )
        }
  for (const forward of [false, true])
    for (const offset of vary([-1, 1], [-17, -16, -15, -7, -4, -2, 0, 2, 3, 4, 7, 15, 16, 17]))
      for (const array of vary(['a'], ['b']))
        add(
          'overlapping map',
          `
        var i=${forward ? 25 : 229}
        while i${forward ? '<=229' : '>=25'} {
          a[i]=(${array}[i${offset < 0 ? '-' : '+'}${Math.abs(offset)}]^q)+delta-a[i]
          i${forward ? '+' : '-'}=1
        }
        return i`,
        )
  for (const value of vary([1], [-1, 0, 123, 2147483647, -2147483648]))
    add('partial fill', `for i in 0..q {ids[i]=${value}} return ids[0]`)
  for (const op of vary(['+', '^'], ['-', '*', '&', '|']))
    for (const body of vary([''], ['ids[a[i]+b[i]+1]-=1', 'ids[a[i]]+=delta', 'ids[ids[i]]+=3']))
      add('indirect writes', `for i in 0..256 {ids[a[i]]${op}=3 ${body}} return ids[0]`)

  const copies = `for i in 0..256 {ids[i]=i}`
  for (const body of vary(
    ['x=ids[i] y=ids[255-i] ids[i]=a[x]>a[y]?x:y', 'ids[i]=q'],
    [
      'ids[i]=ids[255-i]',
      'ids[i]=ids[ids[i]]',
      'ids[i]=a[i]',
      'x=q ids[i]=x',
      'x=ids[i] if q==i{x=delta} ids[i]=x',
      'x,y=ids[i],delta ids[i]=y',
      'ids[i]+=q',
      'for j in 256..257 {ids[i]=j}',
      'var x=q ids[i]=x',
    ],
  ))
    add(
      'index sets',
      `
    var x=0 var y=255
    ${copies}
    for i in 0..256{${body}}
    return a[ids[0]]`,
    )
  add(
    'index selection',
    `
    var n=256 var x=0 var y=0
    ${copies}
    while n>1 {
      n=n/2
      for i in 0..n {
        x=ids[i*2] y=ids[i*2+1]
        ids[i]=(a[x]*delta+b[x])<(a[y]*delta+b[y])?x:y
      }
    }
    return ids[0]`,
  )
  for (const change of vary(
    ['width/2', 'width>>>3'],
    ['width/3', 'width/7', 'width>>1', 'width>>>-1'],
  ))
    add(
      'decreasing bound',
      `
      var width=clamp(q,0,256)
      var total=0
      while width>1 {
        width=${change}
        seen=width
        for i in 0..width {total+=a[i+width]}
      }
      return total`,
    )
  for (const initial of vary(['0'], ['2', 'clamp(q,0,3)', '2147483645', '-2147483646']))
    for (const change of vary(
      ['used+=1', 'repeat 2 {used+=1}', 'used,other=other,used'],
      [
        'used-=1',
        'used+=2',
        'used+=1 used+=1',
        'used-=1 used+=1',
        'if i==q {used+=1 continue}',
        'if i==q {used+=1 break}',
        'if i==q {used+=1 return used}',
        'used=clamp(q,0,2)',
        'used=pixels[i]',
        'used=q>>>30',
        'used=q&15',
        'used+=delta',
        'used+=2147483647',
        'used-=(-2147483648)',
        'other=delta used,other=other,used',
      ],
    ))
      add(
        'bounded append',
        `
      var used=${initial} var other=3 var sum=0
      for i in 0..256 {
        ${change}
        seen=i
        if (q&3)==1 {continue}
        ids[used]=i
        sum+=ids[used]
      }
      last=used
      return sum+ids[used]`,
      )

  for (const test of vary(
    ['q==0||touch(i)', 'i==q && a[q+300]>0'],
    [
      'q!=0&&touch(i)',
      '(a[i]&1)!=0 && touch(i)',
      '(a[i]&1)==0 || touch(i)',
      'q==0 || a[i]/q>0',
      'touch(i)&&touch(i+1)',
      'i==q && touch(i-1)',
    ],
  ))
    add(
      'guarded reads',
      `
    var sum=0
    for i in 0..256 {if ${test} {sum+=a[i]+a[i+1]}else{sum-=1}}
    return sum`,
    )
  // A pointwise output may feed a later statement in the same row. The
  // last active assignment may be several blocks before the end.
  for (const n of vary([128], [16, 32, 64, 96, 132, 256]))
    for (const k of vary([16], [1, 8, 12, 17, 31, 32, 48, 63, 64])) {
      if (k >= n) continue
      add(
        'published window',
        `
        var sum=q
        var over=0
        for i in 0..${n}{
          sum+=a[i]
          if i>=${k} {sum-=a[i-${k}]}
          b[i]=sum
          ids[i]=max(0,b[i]-target)
          over+=int(sum>target)
        }
        seen=sum
        return over`,
      )
      add(
        'overlapping window',
        `
        var sum=q
        var over=0
        for i in 0..${n}{
          sum+=a[i]
          if i>=${k} {sum-=a[i-${k}]}
          a[i]=sum
          over+=int(sum>target)
        }
        seen=sum
        return over`,
      )
    }
  for (const test of vary(
    ['b[i]>0', 'a[i]<q'],
    ['a[i]==q', 'a[i]!=delta', '(b[i]&1)!=0', 'a[i]>q && b[i]<delta'],
  )) {
    add(
      'last conditional assignment',
      `
      var running=delta var localValue=target var changes=q
      for i in 0..256 {
        running+=a[i]
        if ${test} {
          localValue=running
          if b[i]<target {ids[i]=localValue+1}
        }
        changes+=ids[i]^running
      }
      last=localValue
      seen=running
      return changes`,
    )
    add(
      'nested masks',
      `
      var running=delta var localValue=target var changes=q
      for i in 0..256{
        if ${test} {running+=a[i]} else {running-=b[i]}
        ids[i]=running
        unless a[i]<0 {
          ids[i]+=running>>>4
          if b[i]<target {localValue=ids[i]}
        }
        changes+=ids[i]^running
      }
      last=localValue
      seen=running
      return changes`,
    )
    add(
      'read between changes',
      `
      var running=delta var score=q
      for i in 0..256 {
        running+=a[i]
        ids[i]=running
        if ${test} {running+=b[i]}
        score+=running
      }
      last=running
      return score`,
    )
  }
  for (const modify of ['+', '-'])
    for (const sign of ['+', '-'])
      for (const order of [false, true])
        for (const multiplier of vary(['v*delta'], ['target*v', 'v'])) {
          const step = 'v' + modify + '=q',
            addend = 'total' + sign + '=' + multiplier
          add(
            'integer series',
            `
          let stop=q&255
          var v=target var total=delta
          for i in 0..stop {${order ? step : addend} ${order ? addend : step}}
          last=v
          return total`,
          )
        }
  return cases
}
