// A single owner allocates a typed Int32 buffer and releases it explicitly.
// This is the packed-storage comparison, not an array of Swift objects.
private let limit = 1_048_600
private var pool: UnsafeMutablePointer<Int32>?
private var used = 0, capacity = 0
private var fixed = false, active = false
private var allocations: Int32 = 0, releases: Int32 = 0, requested: Int32 = 0

private func discard() {
    if let previous = pool {
        previous.deinitialize(count: capacity)
        previous.deallocate()
        releases += 1
        pool = nil
        capacity = 0
    }
}
private func acquire(_ n: Int) {
    if n <= capacity { return }
    let count = min(limit, max(8, n, capacity * 2))
    let next = UnsafeMutablePointer<Int32>.allocate(capacity: count)
    next.initialize(repeating: 0, count: count)
    if let previous = pool { next.update(from: previous, count: used) }
    discard()
    pool = next
    capacity = count
    allocations += 1
    requested += Int32(count * 4)
}
private func emit(_ amount: Int32, _ first: Int32, _ lifetime: Int32) -> Int32 {
    if amount < 0 || Int(amount) > (limit-used)/8 || lifetime < 1 { return 0 }
    acquire(used + 8 * Int(amount))
    for i in 0..<amount {
        let p = pool!, id = first+i
        p[used] = id
        p[used+1] = (id * 197 + 31) & 65535
        p[used+2] = (id * 113 + 8191) & 65535
        p[used+3] = ((id * 43) & 1023) - 512
        p[used+4] = ((id * 61) & 1023) - 512
        p[used+5] = lifetime
        p[used+6] = (id * 17 + 97) & 4095
        p[used+7] = (id * 131 + 171) & 65535
        used += 8
    }
    return 1
}
private func advance(_ wind: Int32, _ gravity: Int32, _ tick: Int32) {
    guard let p = pool else { return }
    var j = 0
    for k in stride(from: 0, to: used, by: 8) {
        let ttl = p[k+5]-1
        if ttl <= 0 { continue }
        let id = p[k]
        let vx = p[k+3] + wind + ((id+tick) & 3) - 1
        var vy = p[k+4] - gravity
        let x = (p[k+1] + vx) & 65535
        var y = p[k+2] + vy
        if y < 0 { y = -y; vy = (-vy * 3) / 4 }
        if y > 65535 { y = 131070-y; vy = -(vy * 3 / 4) }
        let energy = (p[k+6] + (x & 63) + (y & 31)) & 4095
        let colour = (p[k+7] + energy + tick) & 65535
        p[j] = id; p[j+1] = x; p[j+2] = y; p[j+3] = vx
        p[j+4] = vy; p[j+5] = ttl; p[j+6] = energy; p[j+7] = colour
        j += 8
    }
    used = j
}

@_cdecl("pool_op")
public func operation(_ op: Int32, _ a: Int32, _ b: Int32, _ c: Int32) -> Int32 {
    allocations = 0; releases = 0; requested = 0
    switch op {
    case 0,6: break
    case 1:
        fixed = a == 1; active = true
        if fixed { acquire(limit) }
    case 2: return emit(a,b,c)
    case 3: advance(a,b,c)
    case 4: used = 0
    case 5,7:
        used = 0
        if fixed && op == 5 { pool?.update(repeating: 0, count: capacity) }
        else { discard() }
        if op == 7 { active = false }
    default: return -1
    }
    return 1
}
@_cdecl("pool_fingerprint")
public func checksum() -> Int32 {
    var h: Int32 = 16568
    if let p = pool {
        for k in 0..<used { h = ((h &* 33) ^ p[k]) & 2147483647 }
    }
    return h
}
@_cdecl("pool_live") public func live() -> Int32 { Int32(used / 8) }
@_cdecl("pool_capacity") public func room() -> Int32 { Int32(capacity) }
@_cdecl("pool_alloc") public func allocs() -> Int32 { allocations }
@_cdecl("pool_resize") public func resizes() -> Int32 { 0 }
@_cdecl("pool_free") public func frees() -> Int32 { releases }
@_cdecl("pool_requested") public func requestBytes() -> Int32 { requested }
@_cdecl("pool_metadata")
public func metadata() -> Int32 { active ? Int32(MemoryLayout.size(ofValue: pool) + 2 * MemoryLayout<Int>.size) : 0 }
@_cdecl("pool_block")
public func address() -> UnsafeMutableRawPointer? { pool.map(UnsafeMutableRawPointer.init) }
